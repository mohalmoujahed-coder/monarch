<?php
namespace App\Http\Controllers;

use App\Services\Monetization\BillingService;
use App\Services\Monetization\EntitlementService;
use App\Services\Monetization\InvoiceReportService;
use App\Services\Monetization\LoyaltyService;
use App\Services\Monetization\SubscriptionService;
use App\Services\Monetization\UsageService;
use App\Support\Monarch;
use App\Support\Monetization;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class MerchantMonetizationController extends Controller
{
    private function ctx(Request $r): array { return $r->attributes->get('mctx'); }
    private function mid(Request $r): int { return $this->ctx($r)['mid']; }
    private function bad(string $e = 'invalid', int $s = 400) { return response()->json(['error' => $e], $s); }
    private function gate(Request $r, string $perm)
    {
        $e = $this->ctx($r)['employee'];
        if ($e && !in_array($perm, $e['permissions'], true)) return response()->json(['error' => 'no_permission', 'need' => $perm], 403);
        return null;
    }
    private function ownerOnly(Request $r) { return $this->ctx($r)['employee'] ? response()->json(['error' => 'owner_only'], 403) : null; }

    public function current(Request $r)
    {
        $mid = $this->mid($r);
        $s = Monetization::dashboardSubscription($mid);
        if ($s) Monetization::attachBillingState($s);
        $plan = $s ? DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$s->plan_id]) : null;
        $pendingPlan = ($s && $s->pending_plan_id) ? DB::selectOne('SELECT id, name_ar, name_en, slug, price FROM subscription_plans WHERE id=?', [$s->pending_plan_id]) : null;
        $rule = DB::selectOne("SELECT * FROM merchant_commission_rules WHERE merchant_id=? AND enabled=1 ORDER BY id DESC LIMIT 1", [$mid]);
        $loy = DB::selectOne('SELECT id, status, loyalty_rate, currency_per_point, points_rounding_mode FROM loyalty_programs WHERE merchant_id=?', [$mid]);
        $meta = Monetization::periodMeta($s);
        return response()->json([
            'subscription' => $s, 'plan' => $plan, 'pending_plan' => $pendingPlan,
            'grace_period_ends_at' => $s?->grace_period_ends_at,
            'enforced' => Monetization::isEnforced($mid),
            'entitlements' => $s ? EntitlementService::all($mid) : null,
            'usage' => UsageService::snapshot($mid),
            'commission_rule' => $rule,
            'loyalty' => $loy,
            'billing_model' => $s?->billing_model,
            'period_days' => $s?->period_days ?? $meta['period_days'],
            'days_left' => $s?->days_left ?? $meta['days_left'],
            'paid_label' => $s?->paid_label ?? 'na',
        ]);
    }

    public function stats(Request $r)
    {
        $emp = $this->ctx($r)['employee'];
        if ($emp) {
            $perms = $emp['permissions'] ?? [];
            if (!in_array('reports.view', $perms, true) && !in_array('subscription.view', $perms, true)) {
                return response()->json(['error' => 'no_permission', 'need' => 'subscription.view'], 403);
            }
        }
        $mid = $this->mid($r);
        $s = Monetization::currentSubscription($mid);
        if ($s) Monetization::attachBillingState($s);
        $sum = function (?int $from, ?int $to) use ($mid) {
            $w = 'merchant_id=?'; $a = [$mid];
            if ($from) { $w .= ' AND created_at>=?'; $a[] = $from; }
            if ($to) { $w .= ' AND created_at<?'; $a[] = $to; }
            return DB::selectOne("SELECT COUNT(*) redemptions, CAST(COALESCE(SUM(gross),0) AS SIGNED) gross, CAST(COALESCE(SUM(commission),0) AS SIGNED) commission, CAST(COALESCE(SUM(merchant_net),0) AS SIGNED) merchant_net FROM transactions WHERE $w", $a);
        };
        $all = $sum(null, null);
        $period = $s ? $sum((int) $s->current_period_starts_at, (int) $s->current_period_ends_at) : $all;
        $gross = (int) ($all->gross ?? 0); $comm = (int) ($all->commission ?? 0);
        $points = (int) DB::table('loyalty_transactions')->where('merchant_id', $mid)->where('type', 'earn')->sum('points');
        return response()->json([
            'subscription' => $s,
            'period_days' => $s?->period_days,
            'days_left' => $s?->days_left,
            'paid_label' => $s?->paid_label ?? 'na',
            'all' => ['redemptions' => (int) ($all->redemptions ?? 0), 'gross' => $gross, 'commission' => $comm, 'merchant_net' => (int) ($all->merchant_net ?? 0)],
            'period' => ['redemptions' => (int) ($period->redemptions ?? 0), 'gross' => (int) ($period->gross ?? 0), 'commission' => (int) ($period->commission ?? 0), 'merchant_net' => (int) ($period->merchant_net ?? 0)],
            'effective_rate' => $gross > 0 ? round(100 * $comm / $gross, 2) : 0,
            'loyalty_points_earned' => $points,
            'reported_sales' => InvoiceReportService::summary($mid),
        ]);
    }

    public function usage(Request $r) { return response()->json(UsageService::snapshot($this->mid($r))); }

    public function plans()
    {
        return response()->json(DB::select("SELECT id, name_ar, name_en, slug, description_ar, description_en, billing_model, billing_period, price, currency, trial_days, loyalty_eligible FROM subscription_plans WHERE is_active=1 AND is_public=1 ORDER BY sort_order, id"));
    }

    public function subscribe(Request $r)
    {
        if ($g = $this->ownerOnly($r)) return $g;
        try {
            $s = SubscriptionService::request($this->mid($r), (int) $r->input('plan_id'), $r->attributes->get('user')->id);
            return response()->json(['id' => $s->id, 'status' => $s->status]);
        } catch (\RuntimeException $e) { return $this->bad($e->getMessage(), 409); }
    }

    public function upgrade(Request $r)
    {
        if ($g = $this->ownerOnly($r)) return $g;
        $s = Monetization::dashboardSubscription($this->mid($r));
        if (!$s) return $this->bad('not_found', 404);
        if (in_array($s->status, ['pending', 'suspended'], true)) return $this->bad('invalid_status', 409);
        $plan = DB::selectOne('SELECT * FROM subscription_plans WHERE id=? AND is_active=1 AND is_public=1', [$r->input('plan_id')]);
        if (!$plan) return $this->bad('not_found', 404);
        $old = DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$s->plan_id]);
        $vid = SubscriptionService::currentVersionId((int) $plan->id);
        DB::table('merchant_subscriptions')->where('id', $s->id)->update(['pending_plan_id' => $plan->id, 'pending_plan_version_id' => $vid, 'updated_at' => Monarch::now()]);
        if ((int) $plan->price > (int) $old->price) {
            $amt = BillingService::prorateUpgrade($s, $plan);
            $inv = BillingService::issue($this->mid($r), (int) $s->id, $amt, 'upgrade', Monarch::now(), (int) $s->current_period_ends_at, ['to' => $plan->slug]);
            return response()->json(['invoice_id' => $inv, 'amount' => $amt]);
        }
        SubscriptionService::scheduleDowngrade((int) $s->id, (int) $plan->id, $r->attributes->get('user')->id);
        return response()->json(['ok' => true, 'applies' => 'next_cycle']);
    }

    public function cancel(Request $r)
    {
        if ($g = $this->ownerOnly($r)) return $g;
        $s = Monetization::dashboardSubscription($this->mid($r));
        if (!$s) return $this->bad('not_found', 404);
        $immediate = in_array($s->status, ['pending', 'suspended'], true);
        SubscriptionService::cancel((int) $s->id, $r->attributes->get('user')->id, $r->input('reason'), $immediate);
        return response()->json(['ok' => true, 'immediate' => $immediate]);
    }

    public function invoices(Request $r)
    {
        return response()->json(DB::select('SELECT * FROM subscription_invoices WHERE merchant_id=? ORDER BY id DESC LIMIT 100', [$this->mid($r)]));
    }

    public function submitPayment(Request $r, $id)
    {
        if ($g = $this->ownerOnly($r)) return $g;
        try {
            $pid = BillingService::submitPayment((int) $id, $this->mid($r), (int) $r->input('amount'), $r->input('payment_method'), $r->input('payment_reference'), $r->input('proof_file'));
            return response()->json(['id' => $pid]);
        } catch (\RuntimeException $e) { return $this->bad($e->getMessage(), 409); }
    }

    public function commissions(Request $r)
    {
        if ($g = $this->gate($r, 'reports.view')) return $g;
        $mid = $this->mid($r);
        return response()->json([
            'rule' => DB::selectOne("SELECT calculation_type, commission_rate, fixed_amount, enabled FROM merchant_commission_rules WHERE merchant_id=? AND enabled=1 ORDER BY id DESC LIMIT 1", [$mid]),
            'recent' => DB::select('SELECT id, gross, commission_rate, commission_model, commission, merchant_net, created_at FROM transactions WHERE merchant_id=? ORDER BY id DESC LIMIT 50', [$mid]),
        ]);
    }

    public function loyaltyProgram(Request $r)
    {
        $p = DB::selectOne('SELECT id, name_ar, name_en, status, loyalty_rate, currency_per_point, points_rounding_mode, points_expiry_days FROM loyalty_programs WHERE merchant_id=?', [$this->mid($r)]);
        return response()->json($p ?: ['status' => 'inactive']);
    }

    public function rewards(Request $r)
    {
        return response()->json(DB::select('SELECT * FROM loyalty_rewards WHERE merchant_id=? ORDER BY id DESC', [$this->mid($r)]));
    }

    public function createReward(Request $r)
    {
        if ($g = $this->gate($r, 'loyalty.manage')) return $g;
        $mid = $this->mid($r);
        if (empty($r->input('name_ar')) || (int) $r->input('points_required') <= 0) return $this->bad();
        try { UsageService::assertActive($mid, 'loyalty.rewards.limit', DB::table('loyalty_rewards')->where('merchant_id', $mid)->where('status', 'active')->count() + 1); }
        catch (\RuntimeException $e) { return response()->json(['error' => 'subscription_limit_exceeded', 'feature' => 'loyalty.rewards.limit'], 409); }
        $id = DB::table('loyalty_rewards')->insertGetId([
            'merchant_id' => $mid, 'name_ar' => $r->input('name_ar'), 'name_en' => $r->input('name_en'),
            'description_ar' => $r->input('description_ar'), 'points_required' => (int) $r->input('points_required'),
            'reward_type' => $r->input('reward_type', 'custom'), 'quantity_limit' => $r->input('quantity_limit'),
            'status' => 'active', 'created_at' => Monarch::now(),
        ]);
        return response()->json(['id' => $id]);
    }

    public function loyaltyTransactions(Request $r)
    {
        if ($g = $this->gate($r, 'reports.view')) return $g;
        return response()->json(DB::select('SELECT * FROM loyalty_transactions WHERE merchant_id=? ORDER BY id DESC LIMIT 200', [$this->mid($r)]));
    }

    public function reportInvoice(Request $r)
    {
        $emp = $this->ctx($r)['employee'];
        if ($emp && !in_array('invoice_reports.enter', $emp['permissions'], true) && !in_array('redeem', $emp['permissions'], true)) {
            return response()->json(['error' => 'no_permission', 'need' => 'invoice_reports.enter'], 403);
        }
        try {
            $id = InvoiceReportService::upsert($this->mid($r), (int) $r->input('claim_id'), (int) $r->input('invoice_amount'), $r->attributes->get('user')->id, $r->input('reason'));
            return response()->json(['id' => $id]);
        } catch (\RuntimeException $e) { return $this->bad($e->getMessage(), 409); }
    }

    public function reportedSales(Request $r)
    {
        if ($g = $this->gate($r, 'reports.view')) return $g;
        return response()->json(InvoiceReportService::summary($this->mid($r)));
    }
}
