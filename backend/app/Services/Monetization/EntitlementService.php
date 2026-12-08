<?php
namespace App\Services\Monetization;

use App\Support\Monarch;
use App\Support\Monetization;
use Illuminate\Support\Facades\DB;

final class EntitlementService
{
    /** Grace / past_due dashboard capabilities. Catalog visibility is separate (always hidden). */
    public const GRACE_CAPABILITIES = [
        'dashboard.access' => true,
        'offers.view' => true,
        'reports.view' => true,
        'payment.proof' => true,
        'offers.edit_existing' => true,
        'offers.pause' => true,
        'offers.create' => false,
        'offers.submit' => false,
        'offers.resume' => false,
        'offers.admin_approve' => false,
        'offers.activate_slot' => false,
        'claims.existing' => true,
    ];

    public static function status(int $merchantId): string
    {
        if (!Monetization::isEnforced($merchantId)) return 'compatibility';
        $s = Monetization::dashboardSubscription($merchantId);
        return $s->status ?? 'none';
    }

    public static function can(int $merchantId, string $capability): bool
    {
        if (!Monetization::isEnforced($merchantId)) return true;
        $status = self::status($merchantId);
        if (in_array($status, ['trial', 'active'], true)) return true;
        if (in_array($status, ['grace', 'past_due'], true)) {
            return self::GRACE_CAPABILITIES[$capability] ?? false;
        }
        $restricted = [
            'dashboard.access' => true,
            'offers.view' => true,
            'reports.view' => true,
            'payment.proof' => true,
            'offers.edit_existing' => true,
            'offers.pause' => true,
            'offers.create' => false,
            'offers.submit' => false,
            'offers.resume' => false,
            'offers.admin_approve' => false,
            'offers.activate_slot' => false,
            'claims.existing' => true,
        ];
        return $restricted[$capability] ?? false;
    }

    public static function assertCan(int $merchantId, string $capability): void
    {
        if (!self::can($merchantId, $capability)) throw new \RuntimeException('subscription_limit_exceeded');
    }

    /** Create / submit / resume / admin-approve — trial and active only when enforced. */
    public static function offerWritesAllowed(int $merchantId): bool
    {
        return self::can($merchantId, 'offers.create');
    }

    public static function get(int $merchantId, string $featureKey): array
    {
        $fid = Monetization::featureId($featureKey);
        if (!$fid) return ['mode' => 'disabled', 'value' => null, 'source' => 'missing'];
        $now = Monarch::now();

        $block = DB::selectOne("SELECT * FROM merchant_subscription_overrides WHERE merchant_id=? AND feature_id=? AND security_block=1 AND starts_at<=? AND (ends_at IS NULL OR ends_at>?) ORDER BY id DESC LIMIT 1", [$merchantId, $fid, $now, $now]);
        if ($block) return ['mode' => 'disabled', 'value' => null, 'source' => 'security_block'] + Monetization::modeValue($block->override_value);

        $addon = DB::selectOne("SELECT p.units, a.feature_key FROM merchant_addon_purchases p JOIN subscription_addons a ON a.id=p.addon_id WHERE p.merchant_id=? AND a.feature_key=? AND p.status='active' AND p.starts_at<=? AND (p.ends_at IS NULL OR p.ends_at>?) ORDER BY p.id DESC LIMIT 1", [$merchantId, $featureKey, $now, $now]);

        $ent = DB::selectOne("SELECT * FROM merchant_entitlements WHERE merchant_id=? AND feature_id=? AND valid_from<=? AND (valid_until IS NULL OR valid_until>?) ORDER BY id DESC LIMIT 1", [$merchantId, $fid, $now, $now]);
        $base = $ent ? Monetization::modeValue($ent->value_json) + ['source' => $ent->source_type] : ['mode' => 'disabled', 'value' => null, 'source' => 'default'];
        if ($addon && ($base['mode'] ?? '') === 'limited') {
            $base['value'] = (int) ($base['value'] ?? 0) + (int) $addon->units;
            $base['source'] = 'addon';
        }

        $ov = DB::selectOne("SELECT * FROM merchant_subscription_overrides WHERE merchant_id=? AND feature_id=? AND security_block=0 AND starts_at<=? AND (ends_at IS NULL OR ends_at>?) ORDER BY id DESC LIMIT 1", [$merchantId, $fid, $now, $now]);
        if ($ov) {
            if ($ov->extra_units !== null && ($base['mode'] ?? '') === 'limited') {
                $extra = (int) $ov->extra_units;
                $baseVal = (int) ($base['value'] ?? 0);
                return ['mode' => 'limited', 'value' => $baseVal + $extra, 'source' => 'admin_override', 'base' => $baseVal, 'extra' => $extra];
            }
            return Monetization::modeValue($ov->override_value) + ['source' => 'admin_override'];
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
