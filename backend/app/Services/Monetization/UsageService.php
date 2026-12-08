<?php
namespace App\Services\Monetization;

use App\Support\Monarch;
use App\Support\Monetization;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class UsageService
{
    public static function consume(int $merchantId, string $featureKey, int $qty, string $refType, $refId, string $idempotency): void
    {
        if (!Monetization::isEnforced($merchantId)) return;
        $ent = EntitlementService::get($merchantId, $featureKey);
        if ($ent['mode'] === 'disabled') throw new RuntimeException('subscription_limit_exceeded');
        if ($ent['mode'] === 'unlimited') {
            self::ledger($merchantId, $featureKey, 'consume', $qty, $refType, $refId, $idempotency, null);
            return;
        }
        $fid = Monetization::featureId($featureKey);
        $period = self::period($merchantId);
        DB::transaction(function () use ($merchantId, $fid, $featureKey, $qty, $ent, $period, $refType, $refId, $idempotency) {
            if (DB::table('merchant_usage_ledger')->where('idempotency_key', $idempotency)->exists()) return;
            $c = DB::selectOne('SELECT * FROM merchant_usage_counters WHERE merchant_id=? AND feature_id=? AND usage_period_id=? FOR UPDATE', [$merchantId, $fid, $period->id]);
            if (!$c) {
                DB::table('merchant_usage_counters')->insert([
                    'merchant_id' => $merchantId, 'feature_id' => $fid, 'usage_period_id' => $period->id,
                    'consumed' => 0, 'reserved' => 0, 'limit_value' => $ent['value'], 'limit_mode' => 'limited', 'created_at' => Monarch::now(),
                ]);
                $c = DB::selectOne('SELECT * FROM merchant_usage_counters WHERE merchant_id=? AND feature_id=? AND usage_period_id=? FOR UPDATE', [$merchantId, $fid, $period->id]);
            }
            $limit = (int) ($c->limit_value ?? $ent['value'] ?? 0);
            if ($c->consumed + $c->reserved + $qty > $limit) throw new RuntimeException('subscription_limit_exceeded');
            DB::table('merchant_usage_counters')->where('id', $c->id)->update(['consumed' => $c->consumed + $qty, 'updated_at' => Monarch::now()]);
            self::ledger($merchantId, $featureKey, 'consume', $qty, $refType, $refId, $idempotency, $period->id);
        });
    }

    public static function assertActive(int $merchantId, string $featureKey, int $wouldBe): void
    {
        if (!Monetization::isEnforced($merchantId)) return;
        $ent = EntitlementService::get($merchantId, $featureKey);
        if ($ent['mode'] === 'disabled') throw new RuntimeException('subscription_limit_exceeded');
        if ($ent['mode'] === 'unlimited') return;
        if ($wouldBe > (int) $ent['value']) throw new RuntimeException('subscription_limit_exceeded');
    }

    public static function assertMonthlyCreationQuota(int $merchantId): void
    {
        if (!Monetization::isEnforced($merchantId)) return;
        EntitlementService::assertCan($merchantId, 'offers.create');
        $ent = EntitlementService::get($merchantId, 'offers.monthly.created.limit');
        if ($ent['mode'] === 'disabled') throw new RuntimeException('subscription_limit_exceeded');
        if ($ent['mode'] === 'unlimited') return;
        if (self::used($merchantId, 'offers.monthly.created.limit') + 1 > (int) ($ent['value'] ?? 0)) {
            throw new RuntimeException('subscription_limit_exceeded');
        }
    }

    public static function assertActiveOfferSlot(int $merchantId, bool $alreadyOccupies = false): void
    {
        if (!Monetization::isEnforced($merchantId)) return;
        EntitlementService::assertCan($merchantId, 'offers.activate_slot');
        $now = Monarch::now();
        $n = (int) DB::table('offers')->where('merchant_id', $merchantId)->whereIn('status', ['active', 'pending', 'paused'])->where('ends_at', '>', $now)->count();
        self::assertActive($merchantId, 'offers.active.limit', $alreadyOccupies ? $n : $n + 1);
    }

    /** Compatibility Mode: max_offers on submit/resume, without forcing a subscription. */
    public static function assertLegacyOfferSlot(int $merchantId, bool $alreadyOccupies = false): void
    {
        if (Monetization::isEnforced($merchantId)) return;
        $raw = DB::table('merchants')->where('id', $merchantId)->value('permissions');
        $perms = is_string($raw) ? (json_decode($raw, true) ?: []) : [];
        $max = (int) ($perms['max_offers'] ?? 50) ?: 50;
        $now = Monarch::now();
        $n = (int) DB::table('offers')->where('merchant_id', $merchantId)->whereIn('status', ['active', 'pending', 'paused'])->where('ends_at', '>', $now)->count();
        $would = $alreadyOccupies ? $n : $n + 1;
        if ($would > $max) throw new RuntimeException('offer_limit');
    }

    public static function limitPayload(int $merchantId, string $feature): array
    {
        $u = self::snapshot($merchantId)[$feature] ?? [];
        return ['error' => 'subscription_limit_exceeded', 'feature' => $feature, 'used' => $u['used'] ?? 0, 'limit' => $u['limit'] ?? 0, 'remaining' => $u['remaining'] ?? 0];
    }

    public static function snapshot(int $merchantId): array
    {
        $keys = ['offers.active.limit', 'offers.monthly.created.limit', 'store.branches.limit', 'staff.accounts.limit', 'loyalty.rewards.limit'];
        $out = [];
        foreach ($keys as $k) {
            $ent = EntitlementService::get($merchantId, $k);
            $used = self::used($merchantId, $k);
            $limit = $ent['mode'] === 'unlimited' ? null : (int) ($ent['value'] ?? 0);
            $out[$k] = ['mode' => $ent['mode'], 'used' => $used, 'limit' => $limit, 'remaining' => $limit === null ? null : max(0, $limit - $used)];
        }
        return $out;
    }

    private static function used(int $merchantId, string $key): int
    {
        $now = Monarch::now();
        return match ($key) {
            'offers.active.limit' => (int) DB::table('offers')->where('merchant_id', $merchantId)->whereIn('status', ['active', 'pending', 'paused'])->where('ends_at', '>', $now)->count(),
            'store.branches.limit' => (int) DB::table('branches')->where('merchant_id', $merchantId)->where('active', 1)->count(),
            'staff.accounts.limit' => (int) DB::table('merchant_employees')->where('merchant_id', $merchantId)->where('active', 1)->count(),
            'loyalty.rewards.limit' => (int) DB::table('loyalty_rewards')->where('merchant_id', $merchantId)->where('status', 'active')->count(),
            default => (int) (self::counter($merchantId, $key)->consumed ?? 0),
        };
    }

    private static function counter(int $merchantId, string $key): ?object
    {
        $fid = Monetization::featureId($key);
        $sub = Monetization::currentSubscription($merchantId);
        if (!$sub || !$fid) return null;
        $p = DB::selectOne('SELECT id FROM merchant_usage_periods WHERE merchant_id=? AND period_starts_at=?', [$merchantId, $sub->current_period_starts_at]);
        if (!$p) return null;
        return DB::selectOne('SELECT * FROM merchant_usage_counters WHERE merchant_id=? AND feature_id=? AND usage_period_id=?', [$merchantId, $fid, $p->id]);
    }

    public static function period(int $merchantId): object
    {
        $sub = Monetization::currentSubscription($merchantId);
        $start = $sub->current_period_starts_at ?? Monarch::now();
        $end = $sub->current_period_ends_at ?? ($start + 30 * 86400000);
        $p = DB::selectOne('SELECT * FROM merchant_usage_periods WHERE merchant_id=? AND period_starts_at=?', [$merchantId, $start]);
        if ($p) return $p;
        $id = DB::table('merchant_usage_periods')->insertGetId([
            'merchant_id' => $merchantId, 'subscription_id' => $sub->id ?? null,
            'period_starts_at' => $start, 'period_ends_at' => $end, 'status' => 'open', 'created_at' => Monarch::now(),
        ]);
        return DB::selectOne('SELECT * FROM merchant_usage_periods WHERE id=?', [$id]);
    }

    private static function ledger(int $mid, string $key, string $op, int $qty, string $refType, $refId, string $idem, ?int $periodId): void
    {
        $fid = Monetization::featureId($key);
        DB::table('merchant_usage_ledger')->insert([
            'merchant_id' => $mid, 'subscription_id' => Monetization::currentSubscription($mid)->id ?? null,
            'feature_id' => $fid, 'usage_period_id' => $periodId, 'operation' => $op, 'quantity' => $qty,
            'reference_type' => $refType, 'reference_id' => $refId === null ? null : (string) $refId,
            'idempotency_key' => $idem, 'created_at' => Monarch::now(),
        ]);
    }
}
