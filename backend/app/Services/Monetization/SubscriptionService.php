<?php
namespace App\Services\Monetization;

use App\Support\Monarch;
use App\Support\Monetization;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class SubscriptionService
{
    /** Statuses that block a second subscribe. Must match merchant_open_subscriptions occupancy. */
    public const BLOCKING_STATUSES = ['pending', 'trial', 'active', 'grace', 'past_due', 'suspended'];

    public const RENEWAL_INVOICE_LEAD_DAYS = 5;

    public static function periodDays(object $plan): int
    {
        return match ($plan->billing_period) {
            'quarterly' => 90,
            'yearly' => 365,
            'custom' => max(1, (int) ($plan->period_days ?: 30)),
            default => 30,
        };
    }

    public static function cycleKey(int $subscriptionId, string $kind, int $periodStartsAt): string
    {
        return $subscriptionId . ':' . $kind . ':' . $periodStartsAt;
    }

    public static function blockingIn(): string
    {
        return "'" . implode("','", self::BLOCKING_STATUSES) . "'";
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

    public static function request(int $merchantId, int $planId, int $actorId, bool $trialIfAvailable = true, bool $allowPrivate = false): object
    {
        $plan = DB::selectOne('SELECT * FROM subscription_plans WHERE id=? AND is_active=1', [$planId]);
        if (!$plan) throw new RuntimeException('not_found');
        if (!$allowPrivate && !(int) ($plan->is_public ?? 1)) throw new RuntimeException('not_found');
        $vid = self::currentVersionId($planId);
        if (!$vid) throw new RuntimeException('invalid');

        return DB::transaction(function () use ($merchantId, $plan, $vid, $actorId, $trialIfAvailable, $planId) {
            $m = DB::selectOne('SELECT id FROM merchants WHERE id=? FOR UPDATE', [$merchantId]);
            if (!$m) throw new RuntimeException('not_found');
            $in = self::blockingIn();
            $existing = DB::selectOne("SELECT id FROM merchant_subscriptions WHERE merchant_id=? AND status IN ($in) LIMIT 1", [$merchantId]);
            if ($existing) throw new RuntimeException('subscription_exists');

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
            self::acquireOpenSlot($merchantId, $id);
            if (in_array($status, ['trial', 'active'], true)) {
                EntitlementService::snapshotFromVersion($merchantId, $id, $vid, $start, $end);
                self::openVisibilityIfEnabled($merchantId, $id, $start, $end, $actorId);
                self::applyPlanCommission($merchantId, $plan, $start, $actorId);
                if ($plan->loyalty_eligible) self::ensureLoyaltyShell($merchantId);
            }
            Monetization::audit($actorId, 'subscription', $id, 'create', null, ['plan_id' => $planId, 'status' => $status]);
            if ((int) $plan->price > 0 && $status === 'pending') {
                BillingService::issue($merchantId, $id, (int) $plan->price, 'subscription', $start, $end, ['plan' => $plan->slug], self::cycleKey($id, 'subscription', $start));
            } elseif ((int) $plan->price > 0 && $status === 'trial') {
                // conversion invoice is issued at trial end, not at request
            }
            return DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$id]);
        });
    }

    public static function acquireOpenSlot(int $merchantId, int $subscriptionId): void
    {
        try {
            DB::table('merchant_open_subscriptions')->insert([
                'merchant_id' => $merchantId, 'subscription_id' => $subscriptionId, 'created_at' => Monarch::now(),
            ]);
        } catch (\Illuminate\Database\UniqueConstraintViolationException $e) {
            throw new RuntimeException('subscription_exists');
        }
    }

    public static function releaseOpenSlot(int $merchantId): void
    {
        DB::table('merchant_open_subscriptions')->where('merchant_id', $merchantId)->delete();
    }

    public static function syncOpenSlot(object $sub): void
    {
        if (in_array($sub->status, self::BLOCKING_STATUSES, true)) {
            DB::table('merchant_open_subscriptions')->updateOrInsert(
                ['merchant_id' => $sub->merchant_id],
                ['subscription_id' => $sub->id, 'created_at' => Monarch::now()]
            );
        } else {
            self::releaseOpenSlot((int) $sub->merchant_id);
        }
    }

    public static function activate(int $subscriptionId, ?int $actorId, ?int $startAt = null, ?string $reason = null): void
    {
        $s = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$subscriptionId]);
        if (!$s) throw new RuntimeException('not_found');
        $now = Monarch::now();
        $plan = DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$s->plan_id]);
        $days = self::periodDays($plan);
        $start = $startAt ?? $now;
        $end = $start + $days * 86400000;
        DB::table('merchant_subscriptions')->where('id', $s->id)->update([
            'status' => 'active', 'current_period_starts_at' => $start, 'current_period_ends_at' => $end, 'updated_at' => $now,
        ]);
        $fresh = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$s->id]);
        self::syncOpenSlot($fresh);
        EntitlementService::snapshotFromVersion((int) $s->merchant_id, (int) $s->id, (int) $s->plan_version_id, $start, $end);
        self::openVisibilityIfEnabled((int) $s->merchant_id, (int) $s->id, $start, $end, $actorId);
        self::applyPlanCommission((int) $s->merchant_id, $plan, $start, $actorId);
        if ($plan->loyalty_eligible) self::ensureLoyaltyShell((int) $s->merchant_id);
        Monarch::bustCatalog();
        Monetization::audit($actorId ?: null, 'subscription', $s->id, 'activate', ['status' => $s->status], ['status' => 'active'], $reason);
    }

    public static function extend(int $subscriptionId, int $actorId, int $days, string $reason): void
    {
        $reason = trim($reason);
        if ($reason === '') throw new RuntimeException('reason_required');
        $s = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$subscriptionId]);
        if (!$s) throw new RuntimeException('not_found');
        if (!in_array($s->status, ['trial', 'active', 'grace', 'past_due', 'suspended'], true)) {
            throw new RuntimeException('invalid_status');
        }
        $days = max(1, min(365, $days));
        $now = Monarch::now();
        $base = max((int) $s->current_period_ends_at, $now);
        $end = $base + $days * 86400000;
        $nextStatus = $s->status === 'trial' ? 'trial' : 'active';
        DB::table('merchant_subscriptions')->where('id', $s->id)->update([
            'status' => $nextStatus, 'current_period_ends_at' => $end, 'grace_period_ends_at' => null, 'updated_at' => $now,
        ]);
        $fresh = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$s->id]);
        self::syncOpenSlot($fresh);
        DB::table('merchant_entitlements')->where('subscription_id', $s->id)->whereNotNull('valid_until')->where('valid_until', '<', $end)->update(['valid_until' => $end]);
        self::openVisibilityIfEnabled((int) $s->merchant_id, (int) $s->id, $now, $end, $actorId);
        Monarch::bustCatalog();
        Monetization::audit($actorId, 'subscription', $s->id, 'extend', [
            'ends' => $s->current_period_ends_at, 'status' => $s->status,
        ], ['ends' => $end, 'status' => $nextStatus, 'days' => $days], $reason);
    }

    public static function openVisibilityIfEnabled(int $merchantId, int $subscriptionId, int $start, int $end, ?int $actor = null): void
    {
        $vis = EntitlementService::get($merchantId, 'store.visibility.enabled');
        if (($vis['mode'] ?? 'disabled') === 'disabled') return;
        $dur = EntitlementService::get($merchantId, 'store.visibility.duration_days');
        $visEnd = ($dur['mode'] ?? '') === 'unlimited' ? $end : $start + ((int) ($dur['value'] ?? (($end - $start) / 86400000)) * 86400000);
        if (($dur['mode'] ?? '') === 'unlimited') $visEnd = $end;
        VisibilityService::open($merchantId, $subscriptionId, $start, $visEnd, 'subscription', 'standard', (string) (EntitlementService::get($merchantId, 'store.visibility.priority')['value'] ?? 'normal'), $actor);
    }

    public static function applyPlanCommission(int $merchantId, object $plan, int $from, ?int $actorId): void
    {
        if ($plan->billing_model === 'fixed_subscription' && !(float) $plan->commission_rate && !(int) $plan->commission_fixed_amount) return;
        DB::table('merchant_commission_rules')->insert([
            'merchant_id' => $merchantId, 'calculation_type' => $plan->commission_model ?: 'percentage',
            'commission_rate' => $plan->commission_rate, 'fixed_amount' => $plan->commission_fixed_amount,
            'enabled' => 1, 'starts_at' => $from, 'created_by' => $actorId ?: null, 'created_at' => Monarch::now(),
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

    public static function applyPaidPeriod(object $inv, ?int $actorId): void
    {
        if (!$inv->subscription_id) return;
        if (!empty($inv->applied_at)) return;
        $s = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$inv->subscription_id]);
        if (!$s) return;
        $now = Monarch::now();
        $scheduled = (int) ($inv->period_starts_at ?: $now);
        if ($now < $scheduled) return; // wait until the new cycle starts — no overlap
        $s = self::applyScheduledPlanChange($s, $actorId) ?? $s;
        $start = max($scheduled, $now);
        self::activate((int) $s->id, $actorId, $start);
        DB::table('subscription_invoices')->where('id', $inv->id)->update(['applied_at' => $now, 'updated_at' => $now]);
        Monetization::audit($actorId, 'invoice', $inv->id, 'apply_period', ['status' => $s->status], ['start' => $start]);
    }

    /** Apply pending_plan_id at the cycle boundary. Does not rewrite historical transactions. */
    public static function applyScheduledPlanChange(object $s, ?int $actorId): ?object
    {
        if (empty($s->pending_plan_id) || empty($s->pending_plan_version_id)) return $s;
        $now = Monarch::now();
        $plan = DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$s->pending_plan_id]);
        if (!$plan) return $s;
        $old = ['plan_id' => $s->plan_id, 'plan_version_id' => $s->plan_version_id];
        DB::table('merchant_subscriptions')->where('id', $s->id)->update([
            'plan_id' => $s->pending_plan_id,
            'plan_version_id' => $s->pending_plan_version_id,
            'billing_model' => $plan->billing_model,
            'pending_plan_id' => null,
            'pending_plan_version_id' => null,
            'updated_at' => $now,
        ]);
        $fresh = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$s->id]);
        EntitlementService::snapshotFromVersion((int) $fresh->merchant_id, (int) $fresh->id, (int) $fresh->plan_version_id, $now, (int) $fresh->current_period_ends_at);
        if ($plan->loyalty_eligible) self::ensureLoyaltyShell((int) $fresh->merchant_id);
        Monetization::audit($actorId, 'subscription', $s->id, 'plan_change_applied', $old, ['plan_id' => $fresh->plan_id, 'plan_version_id' => $fresh->plan_version_id]);
        return $fresh;
    }

    /** Issue invoices, activate deferred paid cycles, then grace/expire. Returns change count. */
    public static function processDue(): int
    {
        $now = Monarch::now();
        $n = 0;
        $lead = self::RENEWAL_INVOICE_LEAD_DAYS * 86400000;

        foreach (DB::select("SELECT * FROM merchant_subscriptions WHERE status='trial' AND current_period_ends_at<=?", [$now]) as $s) {
            $plan = DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$s->plan_id]);
            $nextStart = (int) ($s->trial_ends_at ?: $s->current_period_ends_at);
            $key = self::cycleKey((int) $s->id, 'trial_conversion', $nextStart);
            if ((int) ($plan->price ?? 0) > 0) {
                $days = self::periodDays($plan);
                BillingService::issue((int) $s->merchant_id, (int) $s->id, (int) $plan->price, 'trial_conversion', $nextStart, $nextStart + $days * 86400000, ['plan' => $plan->slug], $key);
            }
            self::enterGrace($s, $now);
            $n++;
        }

        foreach (DB::select("SELECT * FROM merchant_subscriptions WHERE status='active' AND auto_renew=1 AND current_period_ends_at<=?", [$now + $lead]) as $s) {
            $billPlanId = $s->pending_plan_id ?: $s->plan_id;
            $plan = DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$billPlanId]);
            if (!$plan || (int) $plan->price <= 0) continue;
            $nextStart = (int) $s->current_period_ends_at;
            $days = self::periodDays($plan);
            BillingService::issue((int) $s->merchant_id, (int) $s->id, (int) $plan->price, 'renewal', $nextStart, $nextStart + $days * 86400000, ['plan' => $plan->slug], self::cycleKey((int) $s->id, 'renewal', $nextStart));
            $n++;
        }

        foreach (DB::select("SELECT * FROM subscription_invoices WHERE status='paid' AND applied_at IS NULL AND kind IN ('renewal','trial_conversion','subscription') AND period_starts_at IS NOT NULL AND period_starts_at<=?", [$now]) as $inv) {
            self::applyPaidPeriod($inv, null);
            $n++;
        }

        foreach (DB::select("SELECT * FROM merchant_subscriptions WHERE status='active' AND current_period_ends_at<=?", [$now]) as $s) {
            $s = self::applyScheduledPlanChange($s, null) ?? $s;
            $paid = DB::selectOne("SELECT id FROM subscription_invoices WHERE subscription_id=? AND status='paid' AND applied_at IS NULL AND period_starts_at<=? LIMIT 1", [$s->id, $now]);
            if ($paid) continue;
            self::enterGrace($s, $now);
            $n++;
        }

        foreach (DB::select("SELECT * FROM merchant_subscriptions WHERE status='grace' AND grace_period_ends_at<=?", [$now]) as $s) {
            DB::table('merchant_subscriptions')->where('id', $s->id)->update(['status' => 'expired', 'updated_at' => $now]);
            self::releaseOpenSlot((int) $s->merchant_id);
            Monetization::audit(null, 'subscription', $s->id, 'expire', ['status' => 'grace'], ['status' => 'expired']);
            $n++;
        }

        if ($n) Monarch::bustCatalog();
        return $n;
    }

    private static function enterGrace(object $s, int $now): void
    {
        if ($s->status === 'grace') return;
        $grace = 7 * 86400000;
        $plan = DB::selectOne('SELECT grace_days FROM subscription_plans WHERE id=?', [$s->plan_id]);
        if ($plan && $plan->grace_days !== null) $grace = (int) $plan->grace_days * 86400000;
        $graceEnd = $now + $grace;
        DB::table('merchant_subscriptions')->where('id', $s->id)->update([
            'status' => 'grace', 'grace_period_ends_at' => $graceEnd, 'updated_at' => $now,
        ]);
        DB::table('merchant_visibility_periods')->where('merchant_id', $s->merchant_id)->where('status', 'active')->update(['status' => 'expired']);
        DB::table('merchant_entitlements')->where('subscription_id', $s->id)->whereNotNull('valid_until')->where('valid_until', '<', $graceEnd)->update(['valid_until' => $graceEnd]);
        $fresh = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$s->id]);
        self::syncOpenSlot($fresh);
        Monetization::audit(null, 'subscription', $s->id, 'grace', ['status' => $s->status], ['status' => 'grace']);
    }

    /** @deprecated use processDue */
    public static function expireDue(): int
    {
        return self::processDue();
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
            self::releaseOpenSlot((int) $s->merchant_id);
            Monarch::bustCatalog();
        } else {
            DB::table('merchant_subscriptions')->where('id', $s->id)->update(['auto_renew' => 0, 'cancelled_at' => $now, 'cancel_reason' => $reason, 'updated_at' => $now]);
        }
        Monetization::audit($actorId, 'subscription', $s->id, $immediate ? 'cancel_immediate' : 'cancel', ['auto_renew' => $s->auto_renew], ['reason' => $reason]);
    }

    public static function suspend(int $subscriptionId, int $actorId, ?string $reason): void
    {
        $s = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$subscriptionId]);
        if (!$s) throw new RuntimeException('not_found');
        $now = Monarch::now();
        DB::table('merchant_subscriptions')->where('id', $s->id)->update([
            'status' => 'suspended', 'status_before_suspend' => $s->status, 'cancel_reason' => $reason, 'updated_at' => $now,
        ]);
        DB::table('merchant_visibility_periods')->where('merchant_id', $s->merchant_id)->where('status', 'active')->update(['status' => 'expired']);
        $fresh = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$s->id]);
        self::syncOpenSlot($fresh);
        Monarch::bustCatalog();
        Monetization::audit($actorId, 'subscription', $s->id, 'suspend', ['status' => $s->status], ['status' => 'suspended'], $reason);
    }

    public static function restore(int $subscriptionId, int $actorId): void
    {
        $s = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$subscriptionId]);
        if (!$s || $s->status !== 'suspended') throw new RuntimeException('invalid_status');
        $prev = $s->status_before_suspend ?: 'active';
        if (!in_array($prev, self::BLOCKING_STATUSES, true) || $prev === 'suspended') $prev = 'active';
        $now = Monarch::now();
        DB::table('merchant_subscriptions')->where('id', $s->id)->update(['status' => $prev, 'status_before_suspend' => null, 'updated_at' => $now]);
        $fresh = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$s->id]);
        self::syncOpenSlot($fresh);
        if (in_array($prev, ['trial', 'active'], true)) {
            self::openVisibilityIfEnabled((int) $s->merchant_id, (int) $s->id, $now, (int) $s->current_period_ends_at, $actorId);
        }
        Monarch::bustCatalog();
        Monetization::audit($actorId, 'subscription', $s->id, 'restore', ['status' => 'suspended'], ['status' => $prev]);
    }
}
