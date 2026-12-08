<?php
namespace App\Services\Monetization;

use App\Support\Monarch;
use App\Support\Monetization;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class LoyaltyService
{
    /** Snapshot at Redeem. Worker must not re-read live settings. */
    public static function snapshotForRedeem(int $merchantId, int $userId, int $claimId, int $transactionId, int $offerPrice): ?array
    {
        $p = DB::selectOne("SELECT * FROM loyalty_programs WHERE merchant_id=? AND status='active'", [$merchantId]);
        if (!$p) return null;
        if (!EntitlementService::bool($merchantId, 'loyalty.enabled') && Monetization::isEnforced($merchantId)) return null;
        $rate = (float) $p->loyalty_rate;
        $cpp = (int) $p->currency_per_point;
        if ($cpp <= 0 || $rate < 0) return null;
        $loyaltyValue = (int) floor($offerPrice * $rate / 100);
        $points = (int) floor($loyaltyValue / $cpp);
        if ($p->points_rounding_mode === 'ceil') $points = (int) ceil($loyaltyValue / $cpp);
        elseif ($p->points_rounding_mode === 'round') $points = (int) round($loyaltyValue / $cpp);
        if ($p->minimum_points_per_redemption !== null) $points = max($points, (int) $p->minimum_points_per_redemption);
        if ($p->maximum_points_per_redemption !== null) $points = min($points, (int) $p->maximum_points_per_redemption);
        return [
            'merchant_id' => $merchantId, 'user_id' => $userId, 'program_id' => (int) $p->id,
            'claim_id' => $claimId, 'transaction_id' => $transactionId,
            'offer_price_snapshot' => $offerPrice, 'loyalty_rate' => $rate, 'loyalty_value' => $loyaltyValue,
            'currency_per_point' => $cpp, 'points_rounding_mode' => $p->points_rounding_mode,
            'conversion_rule_version' => (int) $p->conversion_rule_version, 'points' => max(0, $points),
            'points_expiry_days' => $p->points_expiry_days,
        ];
    }

    public static function processEarn(array $snap): void
    {
        $points = (int) ($snap['points'] ?? 0);
        $mid = (int) ($snap['merchant_id'] ?? 0);
        $uid = (int) ($snap['user_id'] ?? 0);
        $claimId = (int) ($snap['claim_id'] ?? 0);
        $key = 'loyalty_earn:' . $claimId;
        if ($points <= 0) return;
        if ($mid <= 0 || $uid <= 0 || $claimId <= 0) throw new RuntimeException('invalid_payload');
        DB::transaction(function () use ($snap, $points, $mid, $uid, $claimId, $key) {
            if (DB::table('loyalty_transactions')->where('idempotency_key', $key)->exists()) return;
            $now = Monarch::now();
            $expires = !empty($snap['points_expiry_days']) ? $now + ((int) $snap['points_expiry_days'] * 86400000) : null;
            try {
                DB::table('loyalty_transactions')->insert([
                    'merchant_id' => $mid, 'user_id' => $uid, 'program_id' => $snap['program_id'] ?? null,
                    'claim_id' => $claimId, 'transaction_id' => $snap['transaction_id'] ?? null,
                    'type' => 'earn', 'points' => $points, 'idempotency_key' => $key,
                    'snapshot_json' => json_encode($snap, JSON_UNESCAPED_UNICODE),
                    'expires_at' => $expires, 'created_at' => $now,
                ]);
            } catch (UniqueConstraintViolationException $e) {
                return;
            }
            $bal = DB::selectOne('SELECT * FROM loyalty_balances WHERE merchant_id=? AND user_id=? FOR UPDATE', [$mid, $uid]);
            if (!$bal) {
                try {
                    DB::table('loyalty_balances')->insert(['merchant_id' => $mid, 'user_id' => $uid, 'available_points' => $points, 'pending_points' => 0, 'reserved_points' => 0, 'updated_at' => $now]);
                } catch (UniqueConstraintViolationException $e) {
                    $bal = DB::selectOne('SELECT * FROM loyalty_balances WHERE merchant_id=? AND user_id=? FOR UPDATE', [$mid, $uid]);
                    if ($bal) {
                        DB::table('loyalty_balances')->where('id', $bal->id)->update([
                            'available_points' => $bal->available_points + $points,
                            'pending_points' => max(0, $bal->pending_points - $points),
                            'updated_at' => $now,
                        ]);
                    }
                }
            } else {
                DB::table('loyalty_balances')->where('id', $bal->id)->update([
                    'available_points' => $bal->available_points + $points,
                    'pending_points' => max(0, $bal->pending_points - $points),
                    'updated_at' => $now,
                ]);
            }
        });
    }

    public static function markPending(int $merchantId, int $userId, int $points): void
    {
        if ($points <= 0) return;
        $now = Monarch::now();
        DB::transaction(function () use ($merchantId, $userId, $points, $now) {
            $bal = DB::selectOne('SELECT * FROM loyalty_balances WHERE merchant_id=? AND user_id=? FOR UPDATE', [$merchantId, $userId]);
            if ($bal) {
                DB::table('loyalty_balances')->where('id', $bal->id)->update(['pending_points' => $bal->pending_points + $points, 'updated_at' => $now]);
                return;
            }
            try {
                DB::table('loyalty_balances')->insert(['merchant_id' => $merchantId, 'user_id' => $userId, 'available_points' => 0, 'pending_points' => $points, 'reserved_points' => 0, 'updated_at' => $now]);
            } catch (UniqueConstraintViolationException $e) {
                $bal = DB::selectOne('SELECT * FROM loyalty_balances WHERE merchant_id=? AND user_id=? FOR UPDATE', [$merchantId, $userId]);
                if ($bal) DB::table('loyalty_balances')->where('id', $bal->id)->update(['pending_points' => $bal->pending_points + $points, 'updated_at' => $now]);
            }
        });
    }

    public static function redeemReward(int $merchantId, int $userId, int $rewardId, string $idempotency): array
    {
        return DB::transaction(function () use ($merchantId, $userId, $rewardId, $idempotency) {
            if (DB::table('loyalty_redemptions')->where('idempotency_key', $idempotency)->exists()) {
                $ex = DB::selectOne('SELECT * FROM loyalty_redemptions WHERE idempotency_key=?', [$idempotency]);
                return ['ok' => true, 'reference' => $ex->redemption_reference, 'existing' => true];
            }
            $p = DB::selectOne("SELECT * FROM loyalty_programs WHERE merchant_id=? AND status='active'", [$merchantId]);
            if (!$p) throw new RuntimeException('loyalty_inactive');
            $rw = DB::selectOne('SELECT * FROM loyalty_rewards WHERE id=? AND merchant_id=? FOR UPDATE', [$rewardId, $merchantId]);
            if (!$rw || $rw->status !== 'active') throw new RuntimeException('not_found');
            $now = Monarch::now();
            if ($rw->starts_at && $rw->starts_at > $now) throw new RuntimeException('unavailable');
            if ($rw->ends_at && $rw->ends_at <= $now) throw new RuntimeException('unavailable');
            if ($rw->quantity_limit !== null && $rw->quantity_redeemed >= $rw->quantity_limit) throw new RuntimeException('sold_out');
            $bal = DB::selectOne('SELECT * FROM loyalty_balances WHERE merchant_id=? AND user_id=? FOR UPDATE', [$merchantId, $userId]);
            $need = (int) $rw->points_required;
            if (!$bal || $bal->available_points < $need) throw new RuntimeException('loyalty_insufficient');
            $ref = 'LR-' . strtoupper(bin2hex(random_bytes(4)));
            DB::table('loyalty_balances')->where('id', $bal->id)->update(['available_points' => $bal->available_points - $need, 'updated_at' => $now]);
            DB::table('loyalty_transactions')->insert([
                'merchant_id' => $merchantId, 'user_id' => $userId, 'program_id' => $p->id, 'type' => 'redeem',
                'points' => -$need, 'idempotency_key' => 'loyalty_redeem:' . $idempotency,
                'description' => $rw->name_ar, 'created_at' => $now,
            ]);
            DB::table('loyalty_rewards')->where('id', $rw->id)->update(['quantity_redeemed' => $rw->quantity_redeemed + 1, 'updated_at' => $now]);
            DB::table('loyalty_redemptions')->insert([
                'merchant_id' => $merchantId, 'user_id' => $userId, 'reward_id' => $rw->id, 'points_used' => $need,
                'status' => 'completed', 'redemption_reference' => $ref, 'idempotency_key' => $idempotency,
                'redeemed_at' => $now, 'created_at' => $now,
            ]);
            return ['ok' => true, 'reference' => $ref, 'points_used' => $need];
        });
    }

    public static function paused(int $merchantId): bool
    {
        $p = DB::selectOne('SELECT status FROM loyalty_programs WHERE merchant_id=?', [$merchantId]);
        if (!$p || $p->status !== 'active') return true;
        $m = DB::selectOne('SELECT status, subscription_enforced FROM merchants WHERE id=?', [$merchantId]);
        if (!$m || $m->status !== 'active') return true;
        if ($m->subscription_enforced && !EntitlementService::bool($merchantId, 'loyalty.enabled')) return true;
        return false;
    }
}
