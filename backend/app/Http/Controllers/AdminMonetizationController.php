<?php
namespace App\Http\Controllers;

use App\Services\Monetization\BillingService;
use App\Services\Monetization\EntitlementService;
use App\Services\Monetization\InvoiceReportService;
use App\Services\Monetization\OutboxService;
use App\Services\Monetization\RolloutService;
use App\Services\Monetization\SubscriptionService;
use App\Support\Monarch;
use App\Support\Monetization;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class AdminMonetizationController extends Controller
{
    private function me(Request $r) { return $r->attributes->get('user'); }
    private function bad(string $e = 'invalid', int $s = 400) { return response()->json(['error' => $e], $s); }

    public function overview()
    {
        $subs = Monetization::attachBillingStateMany(DB::select('SELECT s.*, m.name_ar, m.name_en, m.slug, p.name_ar plan_ar, p.name_en plan_en, p.commission_rate plan_commission_rate FROM merchant_subscriptions s JOIN merchants m ON m.id=s.merchant_id JOIN subscription_plans p ON p.id=s.plan_id ORDER BY s.id DESC'));
        $byStatus = []; $byModel = []; $byPaid = ['paid' => 0, 'unpaid' => 0, 'pending' => 0, 'na' => 0];
        $latest = [];
        foreach ($subs as $s) {
            $byStatus[$s->status] = ($byStatus[$s->status] ?? 0) + 1;
            $byModel[$s->billing_model] = ($byModel[$s->billing_model] ?? 0) + 1;
            $byPaid[$s->paid_label] = ($byPaid[$s->paid_label] ?? 0) + 1;
            if (!isset($latest[(int) $s->merchant_id])) $latest[(int) $s->merchant_id] = $s;
        }
        $inv = DB::selectOne("SELECT CAST(COALESCE(SUM(CASE WHEN status='paid' THEN total ELSE 0 END),0) AS SIGNED) paid_total, CAST(COALESCE(SUM(CASE WHEN status IN ('issued','overdue','pending_payment') THEN total ELSE 0 END),0) AS SIGNED) unpaid_total FROM subscription_invoices");
        $tx = DB::selectOne("SELECT COUNT(*) n, CAST(COALESCE(SUM(gross),0) AS SIGNED) gross, CAST(COALESCE(SUM(commission),0) AS SIGNED) commission FROM transactions");
        $gross = (int) ($tx->gross ?? 0); $commission = (int) ($tx->commission ?? 0);
        $loy = DB::selectOne("SELECT COUNT(*) n, ROUND(AVG(loyalty_rate), 2) avg_rate FROM loyalty_programs WHERE status='active'");
        $txByM = [];
        foreach (DB::select('SELECT merchant_id, COUNT(*) n, CAST(COALESCE(SUM(gross),0) AS SIGNED) gross, CAST(COALESCE(SUM(commission),0) AS SIGNED) commission FROM transactions GROUP BY merchant_id') as $r) $txByM[(int) $r->merchant_id] = $r;
        $ptsByM = [];
        foreach (DB::select("SELECT merchant_id, CAST(COALESCE(SUM(points),0) AS SIGNED) pts FROM loyalty_transactions WHERE type='earn' GROUP BY merchant_id") as $r) $ptsByM[(int) $r->merchant_id] = (int) $r->pts;
        $rules = [];
        foreach (DB::select('SELECT merchant_id, calculation_type, commission_rate, fixed_amount FROM merchant_commission_rules WHERE enabled=1 ORDER BY id DESC') as $r) {
            if (!isset($rules[(int) $r->merchant_id])) $rules[(int) $r->merchant_id] = $r;
        }
        $loys = [];
        foreach (DB::select('SELECT merchant_id, loyalty_rate, status FROM loyalty_programs') as $r) $loys[(int) $r->merchant_id] = $r;
        $merchants = [];
        foreach ($latest as $mid => $s) {
            $t = $txByM[$mid] ?? null;
            $g = (int) ($t->gross ?? 0); $c = (int) ($t->commission ?? 0);
            $rule = $rules[$mid] ?? null;
            $lp = $loys[$mid] ?? null;
            $merchants[] = [
                'merchant_id' => $mid, 'name_ar' => $s->name_ar, 'name_en' => $s->name_en, 'slug' => $s->slug,
                'plan_ar' => $s->plan_ar, 'status' => $s->status, 'billing_model' => $s->billing_model,
                'paid_label' => $s->paid_label, 'period_days' => $s->period_days, 'days_left' => $s->days_left,
                'starts_at' => $s->starts_at, 'current_period_ends_at' => $s->current_period_ends_at,
                'commission_rate' => $rule->commission_rate ?? $s->plan_commission_rate,
                'commission_model' => $rule->calculation_type ?? null,
                'loyalty_rate' => $lp->loyalty_rate ?? null, 'loyalty_status' => $lp->status ?? null,
                'redemptions' => (int) ($t->n ?? 0), 'gross' => $g, 'commission' => $c,
                'share_of_commission' => $commission > 0 ? round(100 * $c / $commission, 2) : 0,
                'effective_rate' => $g > 0 ? round(100 * $c / $g, 2) : 0,
                'loyalty_points' => $ptsByM[$mid] ?? 0,
            ];
        }
        $countOf = fn ($k) => (int) ($byStatus[$k] ?? 0);
        return response()->json([
            'plans' => DB::table('subscription_plans')->count(),
            'subscriptions' => array_map(fn ($k, $n) => (object) ['status' => $k, 'n' => $n], array_keys($byStatus), $byStatus),
            'pending_payments' => DB::table('subscription_payments')->where('status', 'submitted')->count(),
            'loyalty_programs' => (int) ($loy->n ?? 0),
            'outbox_pending' => DB::table('system_outbox')->whereIn('status', ['pending', 'failed'])->count(),
            'kpis' => [
                'plans' => DB::table('subscription_plans')->count(),
                'subscribed_merchants' => count($latest),
                'active' => $countOf('active'), 'trial' => $countOf('trial'), 'past_due' => $countOf('past_due') + $countOf('grace'),
                'invoices_paid' => (int) ($inv->paid_total ?? 0), 'invoices_outstanding' => (int) ($inv->unpaid_total ?? 0),
                'commission_total' => $commission, 'gross_total' => $gross,
                'effective_commission_rate' => $gross > 0 ? round(100 * $commission / $gross, 2) : 0,
                'avg_loyalty_rate' => $loy->avg_rate !== null ? (float) $loy->avg_rate : 0,
            ],
            'by_status' => array_map(fn ($k, $n) => ['k' => $k, 'n' => $n], array_keys($byStatus), $byStatus),
            'by_billing_model' => array_map(fn ($k, $n) => ['k' => $k, 'n' => $n], array_keys($byModel), $byModel),
            'by_paid' => array_map(fn ($k, $n) => ['k' => $k, 'n' => $n], array_keys($byPaid), $byPaid),
            'by_invoice_status' => DB::select('SELECT status k, COUNT(*) n, CAST(COALESCE(SUM(total),0) AS SIGNED) amount FROM subscription_invoices GROUP BY status'),
            'merchants' => $merchants,
        ]);
    }

    public function features() { return response()->json(DB::select('SELECT * FROM subscription_features ORDER BY sort_order')); }

    public function plans() { return response()->json(DB::select('SELECT * FROM subscription_plans ORDER BY sort_order, id')); }

    public function plan($id)
    {
        $p = DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$id]);
        if (!$p) return $this->bad('not_found', 404);
        $versions = DB::select('SELECT id, version, is_current, published_at FROM subscription_plan_versions WHERE plan_id=? ORDER BY version DESC', [$id]);
        $cur = DB::selectOne('SELECT id FROM subscription_plan_versions WHERE plan_id=? AND is_current=1', [$id]);
        $feats = $cur ? DB::select('SELECT f.feature_key, pf.value_json FROM subscription_plan_features pf JOIN subscription_features f ON f.id=pf.feature_id WHERE pf.plan_version_id=?', [$cur->id]) : [];
        $out = [];
        foreach ($feats as $f) $out[$f->feature_key] = Monetization::modeValue($f->value_json);
        return response()->json(['plan' => $p, 'versions' => $versions, 'features' => $out]);
    }

    public function createPlan(Request $r)
    {
        $b = $r->all();
        if (empty($b['name_ar']) || empty($b['slug']) || empty($b['billing_model'])) return $this->bad();
        if (!in_array($b['billing_model'], Monetization::BILLING, true)) return $this->bad();
        $now = Monarch::now();
        $id = DB::table('subscription_plans')->insertGetId([
            'name_ar' => $b['name_ar'], 'name_en' => $b['name_en'] ?? $b['name_ar'], 'slug' => $b['slug'],
            'description_ar' => $b['description_ar'] ?? null, 'description_en' => $b['description_en'] ?? null,
            'billing_model' => $b['billing_model'], 'billing_period' => $b['billing_period'] ?? 'monthly',
            'period_days' => $b['period_days'] ?? null, 'price' => (int) ($b['price'] ?? 0), 'currency' => 'SYP',
            'trial_days' => (int) ($b['trial_days'] ?? 0), 'grace_days' => (int) ($b['grace_days'] ?? 7),
            'commission_model' => $b['commission_model'] ?? 'percentage',
            'commission_rate' => $b['commission_rate'] ?? null, 'commission_fixed_amount' => $b['commission_fixed_amount'] ?? null,
            'loyalty_eligible' => !empty($b['loyalty_eligible']) ? 1 : 0,
            'is_active' => ($b['is_active'] ?? true) ? 1 : 0, 'is_public' => ($b['is_public'] ?? true) ? 1 : 0,
            'sort_order' => (int) ($b['sort_order'] ?? 0), 'created_at' => $now, 'updated_at' => $now,
        ]);
        SubscriptionService::publishVersion($id, $this->me($r)->id, $b['features'] ?? []);
        Monetization::audit($this->me($r)->id, 'plan', $id, 'create', null, $b);
        return response()->json(['id' => $id]);
    }

    public function updatePlan(Request $r, $id)
    {
        $p = DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$id]);
        if (!$p) return $this->bad('not_found', 404);
        $b = $r->all();
        $set = [];
        foreach (['name_ar', 'name_en', 'description_ar', 'description_en', 'billing_model', 'billing_period', 'period_days', 'price', 'trial_days', 'grace_days', 'commission_model', 'commission_rate', 'commission_fixed_amount', 'sort_order'] as $k) {
            if (array_key_exists($k, $b)) $set[$k] = $b[$k];
        }
        foreach (['loyalty_eligible', 'is_active', 'is_public'] as $k) if (array_key_exists($k, $b)) $set[$k] = $b[$k] ? 1 : 0;
        $set['updated_at'] = Monarch::now();
        DB::table('subscription_plans')->where('id', $id)->update($set);
        if (!empty($b['features']) || !empty($b['publish'])) SubscriptionService::publishVersion((int) $id, $this->me($r)->id, $b['features'] ?? []);
        Monetization::audit($this->me($r)->id, 'plan', $id, 'update', $p, $set);
        return response()->json(['ok' => true]);
    }

    public function archivePlan($id)
    {
        DB::table('subscription_plans')->where('id', $id)->update(['is_active' => 0, 'is_public' => 0, 'updated_at' => Monarch::now()]);
        return response()->json(['ok' => true]);
    }

    public function subscriptions(Request $r)
    {
        $w = ''; $a = [];
        if ($st = $r->query('status')) { $w .= ' AND s.status=?'; $a[] = $st; }
        if ($mid = $r->query('merchant')) { $w .= ' AND s.merchant_id=?'; $a[] = (int) $mid; }
        $rows = DB::select("SELECT s.*, m.name_ar, m.name_en, m.slug, p.name_ar plan_ar, p.name_en plan_en FROM merchant_subscriptions s JOIN merchants m ON m.id=s.merchant_id JOIN subscription_plans p ON p.id=s.plan_id WHERE 1=1 $w ORDER BY s.id DESC LIMIT 200", $a);
        return response()->json(Monetization::attachBillingStateMany($rows));
    }

    public function subscription($id)
    {
        $s = DB::selectOne('SELECT s.*, m.name_ar, m.slug FROM merchant_subscriptions s JOIN merchants m ON m.id=s.merchant_id WHERE s.id=?', [$id]);
        if (!$s) return $this->bad('not_found', 404);
        $plan = DB::selectOne('SELECT id, name_ar, price, billing_model FROM subscription_plans WHERE id=?', [$s->plan_id]);
        return response()->json([
            'subscription' => $s,
            'plan' => $plan,
            'entitlements' => EntitlementService::all((int) $s->merchant_id),
            'invoices' => DB::select('SELECT * FROM subscription_invoices WHERE subscription_id=? ORDER BY id DESC', [$id]),
            'enforced' => (bool) DB::table('merchants')->where('id', $s->merchant_id)->value('subscription_enforced'),
        ]);
    }

    public function assign(Request $r)
    {
        $mid = (int) $r->input('merchant_id'); $pid = (int) $r->input('plan_id');
        if (!$mid || !$pid) return $this->bad();
        try {
            $s = SubscriptionService::request($mid, $pid, $this->me($r)->id, (bool) ($r->input('allow_trial', true)), true);
            if ($r->input('enforce')) {
                try { RolloutService::enable($mid, $this->me($r)->id, (string) $r->input('reason', '')); }
                catch (\RuntimeException $e) {
                    return response()->json(['id' => $s->id, 'status' => $s->status, 'enforced' => false, 'error' => $e->getMessage()], 409);
                }
            }
            return response()->json(['id' => $s->id, 'status' => $s->status, 'enforced' => Monetization::isEnforced($mid)]);
        } catch (\RuntimeException $e) { return $this->bad($e->getMessage(), 409); }
    }

    public function activate($id, Request $r)
    {
        $reason = trim((string) $r->input('reason', ''));
        if ($reason === '') return $this->bad('reason_required');
        $s = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$id]);
        if (!$s) return $this->bad('not_found', 404);
        if ($s->status === 'pending') {
            $open = DB::selectOne("SELECT id FROM subscription_invoices WHERE subscription_id=? AND status IN ('issued','pending_payment','overdue') LIMIT 1", [$s->id]);
            if ($open) return $this->bad('unpaid_invoice', 409);
        }
        try { SubscriptionService::activate((int) $id, $this->me($r)->id, null, $reason); return response()->json(['ok' => true]); }
        catch (\RuntimeException $e) { return $this->bad($e->getMessage(), 409); }
    }

    public function suspend($id, Request $r)
    {
        try { SubscriptionService::suspend((int) $id, $this->me($r)->id, $r->input('reason')); return response()->json(['ok' => true]); }
        catch (\RuntimeException $e) { return $this->bad($e->getMessage(), 409); }
    }

    public function restore($id, Request $r)
    {
        try { SubscriptionService::restore((int) $id, $this->me($r)->id); return response()->json(['ok' => true]); }
        catch (\RuntimeException $e) { return $this->bad($e->getMessage(), 409); }
    }

    public function cancel($id, Request $r)
    {
        try {
            SubscriptionService::cancel((int) $id, $this->me($r)->id, $r->input('reason'), true);
            return response()->json(['ok' => true]);
        } catch (\RuntimeException $e) { return $this->bad($e->getMessage(), 409); }
    }

    public function changePlan($id, Request $r)
    {
        $s = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$id]);
        if (!$s) return $this->bad('not_found', 404);
        $plan = DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$r->input('plan_id')]);
        if (!$plan) return $this->bad('not_found', 404);
        $old = DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$s->plan_id]);
        $upgrade = (int) $plan->price > (int) $old->price;
        $vid = SubscriptionService::currentVersionId((int) $plan->id);
        DB::table('merchant_subscriptions')->where('id', $s->id)->update(['pending_plan_id' => $plan->id, 'pending_plan_version_id' => $vid, 'updated_at' => Monarch::now()]);
        if ($upgrade) {
            $amt = BillingService::prorateUpgrade($s, $plan);
            $inv = BillingService::issue((int) $s->merchant_id, (int) $s->id, $amt, 'upgrade', Monarch::now(), (int) $s->current_period_ends_at, ['from' => $old->slug, 'to' => $plan->slug]);
            return response()->json(['invoice_id' => $inv, 'amount' => $amt, 'applies' => 'after_payment']);
        }
        SubscriptionService::scheduleDowngrade((int) $s->id, (int) $plan->id, $this->me($r)->id);
        return response()->json(['ok' => true, 'applies' => 'next_cycle']);
    }

    public function extend($id, Request $r)
    {
        try {
            SubscriptionService::extend((int) $id, $this->me($r)->id, (int) $r->input('days', 30), (string) $r->input('reason', ''));
            return response()->json(['ok' => true]);
        } catch (\RuntimeException $e) {
            $code = $e->getMessage() === 'not_found' ? 404 : 409;
            if ($e->getMessage() === 'reason_required') $code = 400;
            return $this->bad($e->getMessage(), $code);
        }
    }

    public function override($id, Request $r)
    {
        $s = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$id]);
        if (!$s) return $this->bad('not_found', 404);
        $key = (string) $r->input('feature_key');
        $fid = Monetization::featureId($key);
        $reason = trim((string) $r->input('reason', ''));
        if (!$fid || $reason === '') return $this->bad();
        $block = !empty($r->input('security_block'));
        $extra = $r->exists('extra_units') ? (int) $r->input('extra_units') : null;
        if (!$block && $extra !== null && $extra <= 0) return $this->bad('invalid_extra');
        $baseEnt = EntitlementService::get((int) $s->merchant_id, $key);
        $base = (int) ($baseEnt['base'] ?? $baseEnt['value'] ?? 0);
        $final = $extra !== null ? $base + $extra : (int) ($r->input('value') ?? $base);
        $oid = DB::table('merchant_subscription_overrides')->insertGetId([
            'merchant_id' => $s->merchant_id, 'feature_id' => $fid,
            'override_value' => Monetization::pack($r->input('mode', 'limited'), $extra !== null ? $final : $r->input('value')),
            'extra_units' => $extra, 'base_value_snapshot' => $extra !== null ? $base : null, 'final_value' => $extra !== null ? $final : null,
            'starts_at' => Monarch::now(), 'ends_at' => $r->input('ends_at'),
            'reason' => $reason, 'security_block' => $block ? 1 : 0,
            'created_by' => $this->me($r)->id, 'created_at' => Monarch::now(),
        ]);
        Monetization::audit($this->me($r)->id, 'override', $oid, 'create', ['base' => $base], ['extra' => $extra, 'final' => $final, 'feature' => $key], $reason);
        return response()->json(['id' => $oid, 'base' => $base, 'extra' => $extra, 'final' => $final]);
    }

    public function enforce(Request $r)
    {
        $mid = (int) $r->input('merchant_id');
        if (!$mid) return $this->bad();
        try {
            if ($r->input('on')) RolloutService::enable($mid, $this->me($r)->id, (string) $r->input('reason', ''));
            else RolloutService::disable($mid, $this->me($r)->id, (string) $r->input('reason', 'rollback'));
            return response()->json(['ok' => true, 'enforced' => Monetization::isEnforced($mid)]);
        } catch (\RuntimeException $e) {
            $code = $e->getMessage() === 'reason_required' ? 400 : ($e->getMessage() === 'not_found' ? 404 : 409);
            return $this->bad($e->getMessage(), $code);
        }
    }

    public function rolloutIndex()
    {
        return response()->json(RolloutService::compatibilityMerchants());
    }

    public function rolloutWatch()
    {
        return response()->json(RolloutService::watch());
    }

    public function rolloutShow($merchantId)
    {
        try { return response()->json(RolloutService::inspect((int) $merchantId, request()->query('plan_id') ? (int) request()->query('plan_id') : null)); }
        catch (\RuntimeException $e) { return $this->bad($e->getMessage(), 404); }
    }

    public function rolloutSchedule(Request $r)
    {
        $mid = (int) $r->input('merchant_id');
        $at = (int) $r->input('scheduled_at');
        if (!$mid || !$at) return $this->bad();
        try {
            RolloutService::schedule($mid, $at, $r->input('plan_id') ? (int) $r->input('plan_id') : null, $this->me($r)->id, $r->input('notes'));
            return response()->json(RolloutService::inspect($mid));
        } catch (\RuntimeException $e) {
            return $this->bad($e->getMessage(), $e->getMessage() === 'not_found' ? 404 : 409);
        }
    }

    public function rolloutPilot(Request $r)
    {
        $mid = (int) $r->input('merchant_id');
        if (!$mid) return $this->bad();
        try {
            RolloutService::setPilot($mid, (bool) $r->input('on', true));
            return response()->json(RolloutService::inspect($mid));
        } catch (\RuntimeException $e) { return $this->bad($e->getMessage(), 404); }
    }

    public function invoices(Request $r)
    {
        $w = ''; $a = [];
        if ($st = $r->query('status')) { $w .= ' AND i.status=?'; $a[] = $st; }
        return response()->json(DB::select("SELECT i.*, m.name_ar FROM subscription_invoices i JOIN merchants m ON m.id=i.merchant_id WHERE 1=1 $w ORDER BY i.id DESC LIMIT 200", $a));
    }

    public function issueInvoice($id, Request $r)
    {
        $s = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$id]);
        if (!$s) return $this->bad('not_found', 404);
        $plan = DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$s->plan_id]);
        $amt = (int) ($r->input('amount') ?? ($plan->price ?? 0));
        if ($amt <= 0) return $this->bad('invalid');
        $kind = (string) ($r->input('kind') ?: 'subscription');
        if (!in_array($kind, ['subscription', 'upgrade', 'addon', 'adjustment', 'renewal', 'trial_conversion'], true)) $kind = 'subscription';
        $inv = BillingService::issue((int) $s->merchant_id, (int) $s->id, $amt, $kind, (int) $s->current_period_starts_at, (int) $s->current_period_ends_at, ['plan' => $plan->slug ?? null, 'admin' => true]);
        Monetization::audit($this->me($r)->id, 'invoice', $inv, 'issue', null, ['amount' => $amt, 'subscription_id' => (int) $s->id]);
        return response()->json(['id' => $inv, 'amount' => $amt]);
    }

    public function markInvoicePaid($id, Request $r)
    {
        try { BillingService::markInvoicePaid((int) $id, $this->me($r)->id, $r->input('notes')); return response()->json(['ok' => true]); }
        catch (\RuntimeException $e) { return $this->bad($e->getMessage(), 409); }
    }

    public function payments(Request $r)
    {
        $w = ''; $a = [];
        if ($st = $r->query('status')) { $w .= ' AND p.status=?'; $a[] = $st; }
        return response()->json(DB::select("SELECT p.*, i.invoice_number, m.name_ar FROM subscription_payments p JOIN subscription_invoices i ON i.id=p.invoice_id JOIN merchants m ON m.id=p.merchant_id WHERE 1=1 $w ORDER BY p.id DESC LIMIT 200", $a));
    }

    public function confirmPayment($id, Request $r)
    {
        try { BillingService::confirmPayment((int) $id, $this->me($r)->id, $r->input('notes')); return response()->json(['ok' => true]); }
        catch (\RuntimeException $e) { return $this->bad($e->getMessage(), 409); }
    }

    public function rejectPayment($id, Request $r)
    {
        try { BillingService::rejectPayment((int) $id, $this->me($r)->id, (string) $r->input('reason', 'rejected')); return response()->json(['ok' => true]); }
        catch (\RuntimeException $e) { return $this->bad($e->getMessage(), 409); }
    }

    public function usage(Request $r)
    {
        $mid = (int) $r->query('merchant');
        if (!$mid) return response()->json([]);
        return response()->json(\App\Services\Monetization\UsageService::snapshot($mid));
    }

    public function commissions(Request $r)
    {
        $mid = (int) $r->query('merchant');
        $rules = $mid ? DB::select('SELECT * FROM merchant_commission_rules WHERE merchant_id=? ORDER BY id DESC', [$mid]) : DB::select('SELECT r.*, m.name_ar FROM merchant_commission_rules r JOIN merchants m ON m.id=r.merchant_id ORDER BY r.id DESC LIMIT 100');
        return response()->json($rules);
    }

    public function setCommission(Request $r)
    {
        $mid = (int) $r->input('merchant_id');
        if (!$mid || !in_array($r->input('calculation_type'), Monetization::COMMISSION, true)) return $this->bad();
        $id = DB::table('merchant_commission_rules')->insertGetId([
            'merchant_id' => $mid, 'calculation_type' => $r->input('calculation_type'),
            'commission_rate' => $r->input('commission_rate'), 'fixed_amount' => $r->input('fixed_amount'),
            'enabled' => ($r->input('enabled', true)) ? 1 : 0, 'starts_at' => Monarch::now(),
            'created_by' => $this->me($r)->id, 'created_at' => Monarch::now(),
        ]);
        Monetization::audit($this->me($r)->id, 'commission_rule', $id, 'create', null, $r->all());
        return response()->json(['id' => $id]);
    }

    public function loyaltyPrograms()
    {
        return response()->json(DB::select('SELECT p.*, m.name_ar, m.slug FROM loyalty_programs p JOIN merchants m ON m.id=p.merchant_id ORDER BY p.id DESC'));
    }

    public function setLoyalty(Request $r)
    {
        $mid = (int) $r->input('merchant_id');
        if (!$mid) return $this->bad();
        if ($r->input('currency_per_point') !== null && (int) $r->input('currency_per_point') <= 0) return $this->bad('invalid');
        SubscriptionService::ensureLoyaltyShell($mid);
        $p = DB::selectOne('SELECT * FROM loyalty_programs WHERE merchant_id=?', [$mid]);
        $set = ['updated_at' => Monarch::now()];
        foreach (['name_ar', 'name_en', 'status', 'loyalty_rate', 'currency_per_point', 'points_rounding_mode', 'minimum_points_per_redemption', 'maximum_points_per_redemption', 'points_expiry_days'] as $k) {
            if ($r->exists($k)) $set[$k] = $r->input($k);
        }
        if (isset($set['currency_per_point']) || isset($set['loyalty_rate']) || isset($set['points_rounding_mode'])) $set['conversion_rule_version'] = (int) $p->conversion_rule_version + 1;
        DB::table('loyalty_programs')->where('id', $p->id)->update($set);
        Monetization::audit($this->me($r)->id, 'loyalty_program', $p->id, 'update', $p, $set);
        return response()->json(['ok' => true]);
    }

    public function adjustPoints(Request $r)
    {
        $mid = (int) $r->input('merchant_id'); $uid = (int) $r->input('user_id'); $pts = (int) $r->input('points');
        if (!$mid || !$uid || !$pts || empty($r->input('reason'))) return $this->bad();
        $now = Monarch::now();
        DB::table('loyalty_transactions')->insert([
            'merchant_id' => $mid, 'user_id' => $uid, 'type' => 'adjustment', 'points' => $pts,
            'idempotency_key' => 'adj:' . $mid . ':' . $uid . ':' . $now, 'description' => $r->input('reason'),
            'created_by' => $this->me($r)->id, 'created_at' => $now,
        ]);
        $bal = DB::selectOne('SELECT * FROM loyalty_balances WHERE merchant_id=? AND user_id=?', [$mid, $uid]);
        if (!$bal) DB::table('loyalty_balances')->insert(['merchant_id' => $mid, 'user_id' => $uid, 'available_points' => $pts, 'pending_points' => 0, 'reserved_points' => 0, 'updated_at' => $now]);
        else DB::table('loyalty_balances')->where('id', $bal->id)->update(['available_points' => $bal->available_points + $pts, 'updated_at' => $now]);
        Monetization::audit($this->me($r)->id, 'loyalty_balance', $uid, 'adjust', null, ['points' => $pts], $r->input('reason'));
        return response()->json(['ok' => true]);
    }

    public function loyaltyTransactions(Request $r)
    {
        $mid = (int) $r->query('merchant');
        $a = []; $w = '';
        if ($mid) { $w = ' WHERE t.merchant_id=?'; $a[] = $mid; }
        return response()->json(DB::select("SELECT t.* FROM loyalty_transactions t $w ORDER BY t.id DESC LIMIT 200", $a));
    }

    public function invoiceReports(Request $r)
    {
        $mid = (int) $r->query('merchant');
        if (!$mid) return response()->json([]);
        return response()->json(['summary' => InvoiceReportService::summary($mid), 'rows' => DB::select('SELECT * FROM merchant_invoice_reports WHERE merchant_id=? ORDER BY id DESC LIMIT 200', [$mid])]);
    }

    public function outbox()
    {
        return response()->json(DB::select("SELECT * FROM system_outbox WHERE status IN ('pending','failed','processing') ORDER BY id DESC LIMIT 100"));
    }

    public function replayOutbox($id, Request $r)
    {
        try {
            OutboxService::replay((int) $id);
        } catch (\RuntimeException $e) {
            return $this->bad($e->getMessage(), 404);
        }
        Monetization::audit($this->me($r)->id, 'outbox', $id, 'replay', null, null);
        return response()->json(['ok' => true]);
    }

    public function auditLog()
    {
        return response()->json(DB::select('SELECT * FROM monetization_audit_logs ORDER BY id DESC LIMIT 200'));
    }
}
