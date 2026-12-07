<?php
namespace App\Services\Monetization;

use App\Support\Monarch;
use App\Support\Monetization;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class SubscriptionService
{
    public static function periodDays(object $plan): int
    {
        return match ($plan->billing_period) {
            'quarterly' => 90,
            'yearly' => 365,
            'custom' => max(1, (int) ($plan->period_days ?: 30)),
            default => 30,
        };
    }

    public static function publishVersion(int $planId, int $actorId, array $features): int
    {
        $plan = DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$planId]);
        if (!$plan) throw new RuntimeException('not_found');
        $ver = (int) (DB::table('subscription_plan_versions')->where('plan_id', $planId)->max('version') ?: 0) + 1;
        DB::table('subscription_plan_versions')->where('plan_id', $planId)->update(['is_current' => 0]);
        $id = DB::table('subscription_plan_versions')->insertGetId([
            'plan_id' => $planId, 'version' => $ver, 'snapshot_json' => json_encode($plan, JSON_UNESCAPED_UNICODE),
            'is_current' => 1, 'published_at' => Monarch::now(), 'created_by' => $actorId,
        ]);
        foreach ($features as $key => $val) {
            $fid = Monetization::featureId($key);
            if (!$fid) continue;
            $mode = is_array($val) ? ($val['mode'] ?? 'limited') : 'limited';
            $value = is_array($val) ? ($val['value'] ?? null) : $val;
            DB::table('subscription_plan_features')->insert([
                'plan_version_id' => $id, 'feature_id' => $fid, 'value_json' => Monetization::pack($mode, $value),
            ]);
        }
        return $id;
    }

    public static function currentVersionId(int $planId): ?int
    {
        $v = DB::table('subscription_plan_versions')->where('plan_id', $planId)->where('is_current', 1)->value('id');
        return $v ? (int) $v : null;
    }

    public static function request(int $merchantId, int $planId, int $actorId, bool $trialIfAvailable = true): object
    {
        $plan = DB::selectOne('SELECT * FROM subscription_plans WHERE id=? AND is_active=1', [$planId]);
        if (!$plan) throw new RuntimeException('not_found');
        $vid = self::currentVersionId($planId);
        if (!$vid) throw new RuntimeException('invalid');
        $now = Monarch::now();
        $days = self::periodDays($plan);
        $trial = $trialIfAvailable ? (int) $plan->trial_days : 0;
        $status = $trial > 0 ? 'trial' : (($plan->billing_model === 'commission_only' || (int) $plan->price === 0) ? 'active' : 'pending');
        $start = $now;
        $end = $now + (($trial > 0 ? $trial : $days) * 86400000);
        $id = DB::table('merchant_subscriptions')->insertGetId([
            'merchant_id' => $merchantId, 'plan_id' => $planId, 'plan_version_id' => $vid,
            'billing_model' => $plan->billing_model, 'status' => $status, 'auto_renew' => 1,
            'starts_at' => $start, 'current_period_starts_at' => $start, 'current_period_ends_at' => $end,
            'trial_ends_at' => $trial > 0 ? $end : null, 'created_by' => $actorId, 'created_at' => $now, 'updated_at' => $now,
        ]);
        if (in_array($status, ['trial', 'active'], true)) {
            EntitlementService::snapshotFromVersion($merchantId, $id, $vid, $start, $end);
            $vis = EntitlementService::get($merchantId, 'store.visibility.enabled');
            $dur = EntitlementService::get($merchantId, 'store.visibility.duration_days');
            if (($vis['mode'] ?? 'disabled') !== 'disabled') {
                $visEnd = ($dur['mode'] ?? '') === 'unlimited' ? null : ($end);
                if (($dur['mode'] ?? '') === 'limited' && $dur['value']) $visEnd = $start + ((int) $dur['value'] * 86400000);
                VisibilityService::open($merchantId, $id, $start, $visEnd, 'subscription', 'standard', (string) (EntitlementService::get($merchantId, 'store.visibility.priority')['value'] ?? 'normal'), $actorId);
            }
            self::applyPlanCommission($merchantId, $plan, $start, $actorId);
            if ($plan->loyalty_eligible) self::ensureLoyaltyShell($merchantId);
        }
        Monetization::audit($actorId, 'subscription', $id, 'create', null, ['plan_id' => $planId, 'status' => $status]);
        $sub = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$id]);
        if ((int) $plan->price > 0) BillingService::issue($merchantId, $id, (int) $plan->price, 'subscription', $start, $end, ['plan' => $plan->slug]);
        return $sub;
    }

    public static function activate(int $subscriptionId, int $actorId): void
    {
        $s = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$subscriptionId]);
        if (!$s) throw new RuntimeException('not_found');
        $now = Monarch::now();
        $plan = DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$s->plan_id]);
        $days = self::periodDays($plan);
        $start = $now;
        if ($s->status === 'pending' && $s->current_period_ends_at > $now && $s->starts_at <= $now) {
            // keep requested window if still in the future of issue — otherwise start now
        }
        $end = $start + $days * 86400000;
        DB::table('merchant_subscriptions')->where('id', $s->id)->update([
            'status' => 'active', 'current_period_starts_at' => $start, 'current_period_ends_at' => $end, 'updated_at' => $now,
        ]);
        EntitlementService::snapshotFromVersion((int) $s->merchant_id, (int) $s->id, (int) $s->plan_version_id, $start, $end);
        $vis = EntitlementService::get((int) $s->merchant_id, 'store.visibility.enabled');
        if (($vis['mode'] ?? 'disabled') !== 'disabled') {
            $dur = EntitlementService::get((int) $s->merchant_id, 'store.visibility.duration_days');
            $visEnd = ($dur['mode'] ?? '') === 'unlimited' ? $end : $start + ((int) ($dur['value'] ?? $days) * 86400000);
            VisibilityService::open((int) $s->merchant_id, (int) $s->id, $start, $visEnd, 'subscription');
        }
        self::applyPlanCommission((int) $s->merchant_id, $plan, $start, $actorId);
        if ($plan->loyalty_eligible) self::ensureLoyaltyShell((int) $s->merchant_id);
        Monarch::bustCatalog();
        Monetization::audit($actorId, 'subscription', $s->id, 'activate', ['status' => $s->status], ['status' => 'active']);
    }

    public static function applyPlanCommission(int $merchantId, object $plan, int $from, int $actorId): void
    {
        if ($plan->billing_model === 'fixed_subscription' && !(float) $plan->commission_rate && !(int) $plan->commission_fixed_amount) return;
        DB::table('merchant_commission_rules')->insert([
            'merchant_id' => $merchantId, 'calculation_type' => $plan->commission_model ?: 'percentage',
            'commission_rate' => $plan->commission_rate, 'fixed_amount' => $plan->commission_fixed_amount,
            'enabled' => 1, 'starts_at' => $from, 'created_by' => $actorId, 'created_at' => Monarch::now(),
        ]);
    }

    public static function ensureLoyaltyShell(int $merchantId): void
    {
        if (DB::table('loyalty_programs')->where('merchant_id', $merchantId)->exists()) return;
        DB::table('loyalty_programs')->insert([
            'merchant_id' => $merchantId, 'status' => 'inactive', 'points_rounding_mode' => 'floor',
            'conversion_rule_version' => 1, 'created_at' => Monarch::now(),
        ]);
    }

    public static function expireDue(): int
    {
        $now = Monarch::now();
        $n = 0;
        foreach (DB::select("SELECT * FROM merchant_subscriptions WHERE status IN ('trial','active') AND current_period_ends_at<=?", [$now]) as $s) {
            $grace = 7 * 86400000;
            $plan = DB::selectOne('SELECT grace_days FROM subscription_plans WHERE id=?', [$s->plan_id]);
            if ($plan && $plan->grace_days !== null) $grace = (int) $plan->grace_days * 86400000;
            DB::table('merchant_subscriptions')->where('id', $s->id)->update([
                'status' => 'grace', 'grace_period_ends_at' => $now + $grace, 'updated_at' => $now,
            ]);
            VisibilityService::expireDue();
            DB::table('merchant_visibility_periods')->where('subscription_id', $s->id)->where('status', 'active')->update(['status' => 'expired']);
            $n++;
        }
        foreach (DB::select("SELECT * FROM merchant_subscriptions WHERE status='grace' AND grace_period_ends_at<=?", [$now]) as $s) {
            DB::table('merchant_subscriptions')->where('id', $s->id)->update(['status' => 'expired', 'updated_at' => $now]);
            $n++;
        }
        if ($n) Monarch::bustCatalog();
        return $n;
    }

    public static function scheduleDowngrade(int $subscriptionId, int $newPlanId, int $actorId): void
    {
        $vid = self::currentVersionId($newPlanId);
        if (!$vid) throw new RuntimeException('not_found');
        DB::table('merchant_subscriptions')->where('id', $subscriptionId)->update([
            'pending_plan_id' => $newPlanId, 'pending_plan_version_id' => $vid, 'updated_at' => Monarch::now(),
        ]);
        Monetization::audit($actorId, 'subscription', $subscriptionId, 'downgrade_scheduled', null, ['plan_id' => $newPlanId]);
    }

    public static function cancel(int $subscriptionId, int $actorId, ?string $reason, bool $immediate = false): void
    {
        $now = Monarch::now();
        $s = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$subscriptionId]);
        if (!$s) throw new RuntimeException('not_found');
        if ($immediate) {
            DB::table('merchant_subscriptions')->where('id', $s->id)->update(['status' => 'cancelled', 'cancelled_at' => $now, 'cancel_reason' => $reason, 'auto_renew' => 0, 'updated_at' => $now]);
            DB::table('merchant_visibility_periods')->where('merchant_id', $s->merchant_id)->where('status', 'active')->update(['status' => 'expired']);
            Monarch::bustCatalog();
        } else {
            DB::table('merchant_subscriptions')->where('id', $s->id)->update(['auto_renew' => 0, 'cancelled_at' => $now, 'cancel_reason' => $reason, 'updated_at' => $now]);
        }
        Monetization::audit($actorId, 'subscription', $s->id, $immediate ? 'cancel_immediate' : 'cancel', ['auto_renew' => $s->auto_renew], ['reason' => $reason]);
    }
}
