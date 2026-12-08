<?php
namespace App\Services\Monetization;

use App\Support\Monarch;
use App\Support\Monetization;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class AdminQuotaGrant
{
    public static function consume(int $actorId, int $merchantId, int $offerId, string $reason, string $idempotency, string $feature = 'offers.active.limit'): void
    {
        $reason = trim($reason);
        $idempotency = trim($idempotency);
        if ($reason === '' || $idempotency === '') throw new RuntimeException('override_incomplete');
        $snap = UsageService::snapshot($merchantId)[$feature] ?? [];
        try {
            DB::table('admin_quota_grants')->insert([
                'merchant_id' => $merchantId, 'feature_key' => $feature, 'idempotency_key' => $idempotency,
                'offer_id' => $offerId, 'base_value_snapshot' => $snap['limit'] ?? null, 'reason' => $reason,
                'status' => 'consumed', 'created_by' => $actorId, 'created_at' => Monarch::now(),
            ]);
        } catch (\Illuminate\Database\UniqueConstraintViolationException $e) {
            throw new RuntimeException('grant_reused');
        }
        Monetization::audit($actorId, 'quota_grant', $offerId, 'one_shot', [
            'base' => $snap['limit'] ?? null, 'used' => $snap['used'] ?? null,
        ], ['offer_id' => $offerId, 'reason' => $reason, 'idempotency_key' => $idempotency]);
    }
}
