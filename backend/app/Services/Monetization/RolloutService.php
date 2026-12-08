<?php
namespace App\Services\Monetization;

use App\Support\Monarch;
use App\Support\Monetization;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/** Staged subscription enforcement. Never bulk-flips existing merchants. */
final class RolloutService
{
    public const LIMIT_KEYS = [
        'offers.active.limit',
        'store.branches.limit',
        'staff.accounts.limit',
        'loyalty.rewards.limit',
    ];

    public static function usage(int $merchantId): array
    {
        $now = Monarch::now();
        $raw = DB::table('merchants')->where('id', $merchantId)->value('permissions');
        $perms = is_string($raw) ? (json_decode($raw, true) ?: []) : [];
        return [
            'offers.active.limit' => (int) DB::table('offers')->where('merchant_id', $merchantId)->whereIn('status', ['active', 'pending', 'paused'])->where('ends_at', '>', $now)->count(),
            'store.branches.limit' => (int) DB::table('branches')->where('merchant_id', $merchantId)->where('active', 1)->count(),
            'staff.accounts.limit' => (int) DB::table('merchant_employees')->where('merchant_id', $merchantId)->where('active', 1)->count(),
            'loyalty.rewards.limit' => (int) DB::table('loyalty_rewards')->where('merchant_id', $merchantId)->where('status', 'active')->count(),
            'max_offers_legacy' => (int) ($perms['max_offers'] ?? 50) ?: 50,
        ];
    }

    public static function inspect(int $merchantId, ?int $planId = null): array
    {
        $m = DB::selectOne('SELECT id, slug, name_ar, name_en, status, subscription_enforced, rollout_pilot FROM merchants WHERE id=?', [$merchantId]);
        if (!$m) throw new RuntimeException('not_found');
        $usage = self::usage($merchantId);
        $sub = Monetization::dashboardSubscription($merchantId);
        $planId = $planId ?: ($sub->plan_id ?? null);
        $limits = $planId ? self::effectiveLimits($merchantId, (int) $planId) : [];
        $fit = [];
        $blockers = [];
        foreach (self::LIMIT_KEYS as $key) {
            $ent = $limits[$key] ?? ['mode' => 'disabled', 'value' => null];
            $used = (int) ($usage[$key] ?? 0);
            $ok = self::covers($ent, $used);
            $fit[$key] = ['used' => $used, 'mode' => $ent['mode'] ?? 'disabled', 'limit' => ($ent['mode'] ?? '') === 'unlimited' ? null : (int) ($ent['value'] ?? 0), 'ok' => $ok];
            if (!$ok) $blockers[] = 'overflow:' . $key;
        }
        $vis = $limits['store.visibility.enabled'] ?? ['mode' => 'disabled', 'value' => null];
        $visOn = ($vis['mode'] ?? 'disabled') !== 'disabled' && !empty($vis['value']);
        $hasPeriod = VisibilityService::hasActivePeriod($merchantId);
        $fit['store.visibility.enabled'] = ['ok' => $visOn || $hasPeriod, 'mode' => $vis['mode'] ?? 'disabled', 'has_period' => $hasPeriod];
        if (!$visOn && !$hasPeriod) $blockers[] = 'no_visibility';

        $st = $sub->status ?? null;
        if (!$sub) $blockers[] = 'no_subscription';
        elseif (!in_array($st, ['trial', 'active'], true)) $blockers[] = $st === 'pending' ? 'pending' : 'bad_status:' . $st;

        $ready = !$m->subscription_enforced && $blockers === [];
        $rec = self::recommend($usage);
        $roll = DB::selectOne('SELECT * FROM merchant_subscription_rollouts WHERE merchant_id=?', [$merchantId]);
        $plan = $planId ? DB::selectOne('SELECT id, name_ar, name_en, slug, price, billing_model FROM subscription_plans WHERE id=?', [$planId]) : null;

        $out = [
            'merchant_id' => (int) $m->id, 'slug' => $m->slug, 'name_ar' => $m->name_ar, 'name_en' => $m->name_en,
            'merchant_status' => $m->status, 'enforced' => (bool) $m->subscription_enforced, 'pilot' => (bool) $m->rollout_pilot,
            'usage' => $usage, 'fit' => $fit, 'blockers' => $blockers, 'ready' => $ready,
            'needs_override' => $rec === null,
            'recommended' => $rec,
            'plan' => $plan,
            'subscription' => $sub ? ['id' => (int) $sub->id, 'status' => $sub->status, 'plan_id' => (int) $sub->plan_id] : null,
            'rollout' => $roll,
        ];
        self::touchCheck($merchantId, $out);
        return $out;
    }

    public static function queue(array $rows): array
    {
        $out = [];
        foreach ($rows as $m) {
            try { $out[] = self::inspect((int) $m->id); }
            catch (\Throwable $e) { /* skip broken rows */ }
        }
        return $out;
    }

    public static function compatibilityMerchants(): array
    {
        $rows = DB::select('SELECT id FROM merchants WHERE subscription_enforced=0 AND status IN (\'active\',\'pending\') ORDER BY rollout_pilot DESC, id');
        return self::queue($rows);
    }

    public static function recommend(array $usage): ?array
    {
        $best = null;
        foreach (DB::select("SELECT id, name_ar, name_en, slug, price, billing_model FROM subscription_plans WHERE is_active=1 ORDER BY price ASC, id ASC") as $p) {
            $limits = self::planLimits((int) $p->id);
            if (!self::planCovers($limits, $usage)) continue;
            $best = ['plan_id' => (int) $p->id, 'name_ar' => $p->name_ar, 'name_en' => $p->name_en, 'slug' => $p->slug, 'price' => (int) $p->price, 'billing_model' => $p->billing_model];
            break;
        }
        return $best;
    }

    public static function enable(int $merchantId, ?int $actorId, string $reason): void
    {
        $reason = trim($reason);
        if ($reason === '') throw new RuntimeException('reason_required');
        $check = self::inspect($merchantId);
        if ($check['enforced']) return;
        if (!$check['ready']) throw new RuntimeException($check['blockers'][0] ?? 'not_ready');
        DB::table('merchants')->where('id', $merchantId)->update(['subscription_enforced' => 1]);
        $now = Monarch::now();
        DB::table('merchant_subscription_rollouts')->updateOrInsert(
            ['merchant_id' => $merchantId],
            [
                'plan_id' => $check['subscription']['plan_id'] ?? (is_object($check['plan'] ?? null) ? (int) $check['plan']->id : null),
                'status' => 'enforced', 'enforced_at' => $now, 'last_check_json' => json_encode($check, JSON_UNESCAPED_UNICODE),
                'created_by' => $actorId, 'updated_at' => $now, 'created_at' => $now,
            ]
        );
        Monarch::bustCatalog();
        Monetization::audit($actorId, 'merchant', $merchantId, 'enforce', ['on' => false], ['on' => true], $reason);
    }

    public static function disable(int $merchantId, ?int $actorId, string $reason = 'rollback'): void
    {
        DB::table('merchants')->where('id', $merchantId)->update(['subscription_enforced' => 0]);
        $now = Monarch::now();
        DB::table('merchant_subscription_rollouts')->where('merchant_id', $merchantId)->update([
            'status' => 'cancelled', 'updated_at' => $now,
        ]);
        Monarch::bustCatalog();
        Monetization::audit($actorId, 'merchant', $merchantId, 'enforce', ['on' => true], ['on' => false], $reason);
    }

    public static function schedule(int $merchantId, int $scheduledAt, ?int $planId, ?int $actorId, ?string $notes = null): void
    {
        if ($scheduledAt < Monarch::now() - 60000) throw new RuntimeException('invalid_schedule');
        $sub = Monetization::dashboardSubscription($merchantId);
        if (!$sub && $planId) {
            $sub = SubscriptionService::request($merchantId, $planId, $actorId ?: 0, false, true);
        }
        if (!$sub) throw new RuntimeException('no_subscription');
        $now = Monarch::now();
        $check = self::inspect($merchantId, (int) $sub->plan_id);
        $status = $check['ready'] ? 'scheduled' : 'blocked';
        DB::table('merchant_subscription_rollouts')->updateOrInsert(
            ['merchant_id' => $merchantId],
            [
                'plan_id' => (int) $sub->plan_id, 'scheduled_at' => $scheduledAt, 'status' => $status,
                'last_check_json' => json_encode($check, JSON_UNESCAPED_UNICODE),
                'created_by' => $actorId, 'notes' => $notes, 'updated_at' => $now, 'created_at' => $now,
            ]
        );
        Monetization::audit($actorId, 'merchant', $merchantId, 'rollout_schedule', null, ['at' => $scheduledAt, 'status' => $status], $notes);
    }

    public static function setPilot(int $merchantId, bool $on): void
    {
        $n = DB::table('merchants')->where('id', $merchantId)->update(['rollout_pilot' => $on ? 1 : 0]);
        if ($n === 0 && !DB::table('merchants')->where('id', $merchantId)->exists()) throw new RuntimeException('not_found');
    }

    public static function applyDue(): int
    {
        $now = Monarch::now();
        $n = 0;
        foreach (DB::select("SELECT * FROM merchant_subscription_rollouts WHERE status IN ('scheduled','blocked') AND scheduled_at IS NOT NULL AND scheduled_at<=?", [$now]) as $row) {
            try {
                $check = self::inspect((int) $row->merchant_id);
                if (!$check['ready']) {
                    DB::table('merchant_subscription_rollouts')->where('id', $row->id)->update([
                        'status' => 'blocked', 'last_check_json' => json_encode($check, JSON_UNESCAPED_UNICODE), 'updated_at' => $now,
                    ]);
                    continue;
                }
                self::enable((int) $row->merchant_id, $row->created_by ? (int) $row->created_by : null, 'scheduled_rollout');
                $n++;
            } catch (\Throwable $e) {
                DB::table('merchant_subscription_rollouts')->where('id', $row->id)->update([
                    'status' => 'blocked', 'last_check_json' => json_encode(['error' => $e->getMessage()], JSON_UNESCAPED_UNICODE), 'updated_at' => $now,
                ]);
            }
        }
        return $n;
    }

    public static function watch(int $sinceMs = 7 * 86400000): array
    {
        $since = Monarch::now() - $sinceMs;
        $rows = DB::select("SELECT m.id, m.slug, m.name_ar, m.name_en, m.subscription_enforced, r.enforced_at, r.plan_id, r.status
            FROM merchant_subscription_rollouts r JOIN merchants m ON m.id=r.merchant_id
            WHERE r.enforced_at>=? AND r.status='enforced' AND m.subscription_enforced=1 ORDER BY r.enforced_at DESC", [$since]);
        $hidden = VisibilityService::hiddenMerchantIds();
        $out = [];
        foreach ($rows as $r) {
            $mid = (int) $r->id;
            $usage = UsageService::snapshot($mid);
            $openInv = (int) DB::table('subscription_invoices')->where('merchant_id', $mid)->whereIn('status', ['issued', 'pending_payment', 'overdue'])->count();
            $paidInv = (int) DB::table('subscription_invoices')->where('merchant_id', $mid)->where('status', 'paid')->count();
            $outbox = (int) DB::table('system_outbox')->where('aggregate_type', 'merchant')->where('aggregate_id', (string) $mid)->whereIn('status', ['failed', 'processing'])->count();
            $overflow = false;
            foreach (self::LIMIT_KEYS as $k) {
                $u = $usage[$k] ?? [];
                if (($u['remaining'] ?? 1) === 0 && ($u['mode'] ?? '') === 'limited' && (int) ($u['used'] ?? 0) > (int) ($u['limit'] ?? 0)) $overflow = true;
                if (($u['mode'] ?? '') === 'limited' && (int) ($u['used'] ?? 0) > (int) ($u['limit'] ?? 0)) $overflow = true;
            }
            $inCatalog = !isset($hidden[$mid]);
            $badge = !$inCatalog ? 'hidden' : ($overflow ? 'overflow' : ($openInv ? 'invoice_open' : 'visible'));
            $out[] = [
                'merchant_id' => $mid, 'slug' => $r->slug, 'name_ar' => $r->name_ar, 'name_en' => $r->name_en,
                'enforced_at' => $r->enforced_at, 'in_catalog' => $inCatalog, 'usage' => $usage,
                'invoices_open' => $openInv, 'invoices_paid' => $paidInv, 'outbox_stuck' => $outbox, 'badge' => $badge,
            ];
        }
        return $out;
    }

    /** @return array<string,array{mode:string,value:mixed}> */
    public static function planLimits(int $planId): array
    {
        $vid = SubscriptionService::currentVersionId($planId);
        if (!$vid) return [];
        $out = [];
        foreach (DB::select('SELECT f.feature_key, pf.value_json FROM subscription_plan_features pf JOIN subscription_features f ON f.id=pf.feature_id WHERE pf.plan_version_id=?', [$vid]) as $r) {
            $out[$r->feature_key] = Monetization::modeValue($r->value_json);
        }
        return $out;
    }

    private static function effectiveLimits(int $merchantId, int $planId): array
    {
        $sub = Monetization::dashboardSubscription($merchantId);
        if ($sub && in_array($sub->status, ['trial', 'active', 'grace', 'past_due'], true)) {
            $out = [];
            foreach (array_merge(self::LIMIT_KEYS, ['store.visibility.enabled']) as $key) {
                $out[$key] = EntitlementService::get($merchantId, $key);
            }
            return $out;
        }
        return self::planLimits($planId);
    }

    private static function planCovers(array $limits, array $usage): bool
    {
        $vis = $limits['store.visibility.enabled'] ?? ['mode' => 'disabled'];
        if (($vis['mode'] ?? 'disabled') === 'disabled' || empty($vis['value'])) return false;
        foreach (self::LIMIT_KEYS as $key) {
            if (!self::covers($limits[$key] ?? ['mode' => 'disabled'], (int) ($usage[$key] ?? 0))) return false;
        }
        return true;
    }

    private static function covers(array $ent, int $used): bool
    {
        $mode = $ent['mode'] ?? 'disabled';
        if ($mode === 'unlimited') return true;
        if ($mode === 'disabled') return $used === 0;
        return $used <= (int) ($ent['value'] ?? 0);
    }

    private static function touchCheck(int $merchantId, array $check): void
    {
        $row = DB::selectOne('SELECT id, status FROM merchant_subscription_rollouts WHERE merchant_id=?', [$merchantId]);
        if (!$row) return;
        $status = $row->status;
        if ($status === 'scheduled' && !$check['ready']) $status = 'blocked';
        if ($status === 'blocked' && $check['ready'] && $row) {
            $scheduled = DB::table('merchant_subscription_rollouts')->where('id', $row->id)->value('scheduled_at');
            if ($scheduled) $status = 'scheduled';
        }
        if (in_array($row->status, ['enforced', 'cancelled'], true)) $status = $row->status;
        DB::table('merchant_subscription_rollouts')->where('id', $row->id)->update([
            'last_check_json' => json_encode($check, JSON_UNESCAPED_UNICODE),
            'status' => $status,
            'updated_at' => Monarch::now(),
        ]);
    }
}
