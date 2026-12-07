<?php
namespace App\Services\Monetization;

use App\Support\Monarch;
use Illuminate\Support\Facades\DB;

/**
 * Commission is calculated exclusively from offer price. Must never read loyalty or invoice-report tables.
 */
final class CommissionService
{
    public static function quote(int $merchantId, int $offerPrice): array
    {
        $now = Monarch::now();
        $rule = DB::selectOne("SELECT * FROM merchant_commission_rules WHERE merchant_id=? AND enabled=1 AND starts_at<=? AND (ends_at IS NULL OR ends_at>?) ORDER BY id DESC LIMIT 1", [$merchantId, $now, $now]);
        $sub = \App\Support\Monetization::currentSubscription($merchantId);
        if (!$rule && $sub && $sub->billing_model === 'fixed_subscription') {
            return self::pack($offerPrice, 'percentage', 0, 0, 0, null);
        }
        if ($rule) {
            $type = $rule->calculation_type;
            $rate = $rule->commission_rate !== null ? (float) $rule->commission_rate : 0;
            $fixed = (int) ($rule->fixed_amount ?? 0);
            $amount = self::compute($type, $offerPrice, $rate, $fixed);
            return self::pack($offerPrice, $type, $rate, $fixed, $amount, (int) $rule->id);
        }
        $store = DB::selectOne('SELECT commission_rate FROM merchants WHERE id=?', [$merchantId]);
        $rate = (float) ($store->commission_rate ?? 0);
        $amount = (int) round($offerPrice * $rate / 100);
        return self::pack($offerPrice, 'percentage', $rate, 0, $amount, null);
    }

    public static function compute(string $type, int $offerPrice, float $rate, int $fixed): int
    {
        if ($type === 'fixed_per_redemption') return $fixed;
        $pct = (int) round($offerPrice * $rate / 100);
        if ($type === 'hybrid') return $pct + $fixed;
        return $pct;
    }

    private static function pack(int $price, string $model, float $rate, int $fixed, int $amount, ?int $ruleId): array
    {
        return [
            'offer_price_snapshot' => $price,
            'commission_model' => $model,
            'commission_rate' => $rate,
            'commission_fixed_amount' => $fixed ?: null,
            'commission' => $amount,
            'commission_rule_id' => $ruleId,
            'merchant_net' => $price - $amount,
        ];
    }
}
