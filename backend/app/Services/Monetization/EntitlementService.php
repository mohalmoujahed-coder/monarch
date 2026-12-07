<?php
namespace App\Services\Monetization;

use App\Support\Monarch;
use App\Support\Monetization;
use Illuminate\Support\Facades\DB;

final class EntitlementService
{
    /** Resolve one feature. Precedence: security block > override > addon > subscription > compatibility > default. */
    public static function get(int $merchantId, string $featureKey): array
    {
        $fid = Monetization::featureId($featureKey);
        if (!$fid) return ['mode' => 'disabled', 'value' => null, 'source' => 'missing'];
        $now = Monarch::now();

        $block = DB::selectOne("SELECT * FROM merchant_subscription_overrides WHERE merchant_id=? AND feature_id=? AND security_block=1 AND starts_at<=? AND (ends_at IS NULL OR ends_at>?) ORDER BY id DESC LIMIT 1", [$merchantId, $fid, $now, $now]);
        if ($block) return ['mode' => 'disabled', 'value' => null, 'source' => 'security_block'] + Monetization::modeValue($block->override_value);

        $ov = DB::selectOne("SELECT * FROM merchant_subscription_overrides WHERE merchant_id=? AND feature_id=? AND security_block=0 AND starts_at<=? AND (ends_at IS NULL OR ends_at>?) ORDER BY id DESC LIMIT 1", [$merchantId, $fid, $now, $now]);
        if ($ov) return Monetization::modeValue($ov->override_value) + ['source' => 'admin_override'];

        $addon = DB::selectOne("SELECT p.units, a.feature_key FROM merchant_addon_purchases p JOIN subscription_addons a ON a.id=p.addon_id WHERE p.merchant_id=? AND a.feature_key=? AND p.status='active' AND p.starts_at<=? AND (p.ends_at IS NULL OR p.ends_at>?) ORDER BY p.id DESC LIMIT 1", [$merchantId, $featureKey, $now, $now]);

        $ent = DB::selectOne("SELECT * FROM merchant_entitlements WHERE merchant_id=? AND feature_id=? AND valid_from<=? AND (valid_until IS NULL OR valid_until>?) ORDER BY id DESC LIMIT 1", [$merchantId, $fid, $now, $now]);
        $base = $ent ? Monetization::modeValue($ent->value_json) + ['source' => $ent->source_type] : ['mode' => 'disabled', 'value' => null, 'source' => 'default'];
        if ($addon && ($base['mode'] ?? '') === 'limited') {
            $base['value'] = (int) ($base['value'] ?? 0) + (int) $addon->units;
            $base['source'] = 'addon';
        }
        return $base;
    }

    public static function all(int $merchantId): array
    {
        $out = [];
        foreach (DB::select('SELECT feature_key FROM subscription_features WHERE is_active=1 ORDER BY sort_order') as $f) {
            $out[$f->feature_key] = self::get($merchantId, $f->feature_key);
        }
        return $out;
    }

    public static function snapshotFromVersion(int $merchantId, int $subscriptionId, int $planVersionId, int $from, ?int $until): void
    {
        $rows = DB::select('SELECT feature_id, value_json FROM subscription_plan_features WHERE plan_version_id=?', [$planVersionId]);
        foreach ($rows as $r) {
            DB::table('merchant_entitlements')->insert([
                'merchant_id' => $merchantId, 'subscription_id' => $subscriptionId, 'feature_id' => $r->feature_id,
                'value_json' => $r->value_json, 'source_type' => 'subscription', 'source_id' => $planVersionId,
                'valid_from' => $from, 'valid_until' => $until, 'created_at' => Monarch::now(),
            ]);
        }
    }

    public static function bool(int $merchantId, string $key): bool
    {
        $e = self::get($merchantId, $key);
        if ($e['mode'] === 'disabled') return false;
        if ($e['mode'] === 'unlimited') return true;
        return (bool) $e['value'];
    }
}
