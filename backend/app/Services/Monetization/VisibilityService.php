<?php
namespace App\Services\Monetization;

use App\Support\Monarch;
use App\Support\Monetization;
use Illuminate\Support\Facades\DB;

final class VisibilityService
{
    public static function isPublic(int $merchantId): bool
    {
        $m = DB::selectOne('SELECT id, status, subscription_enforced FROM merchants WHERE id=?', [$merchantId]);
        if (!$m || $m->status !== 'active') return false;
        if (!$m->subscription_enforced) return true;
        $s = Monetization::dashboardSubscription($merchantId);
        if ($s && in_array($s->status, ['grace', 'past_due', 'suspended'], true)) return false;
        return self::hasActivePeriod($merchantId);
    }

    public static function isPublicBySlug(string $slug): bool
    {
        $m = DB::selectOne('SELECT id FROM merchants WHERE slug=?', [$slug]);
        return $m && self::isPublic((int) $m->id);
    }

    public static function hiddenMerchantIds(): array
    {
        $now = Monarch::now();
        $in = SubscriptionService::blockingIn();
        $rows = DB::select("SELECT m.id,
            (SELECT s.status FROM merchant_subscriptions s WHERE s.merchant_id=m.id AND s.status IN ($in) ORDER BY s.id DESC LIMIT 1) sub_status,
            EXISTS(SELECT 1 FROM merchant_visibility_periods p WHERE p.merchant_id=m.id AND p.status='active' AND p.starts_at<=? AND (p.ends_at IS NULL OR p.ends_at>?)) has_period
            FROM merchants m WHERE m.subscription_enforced=1 AND m.status='active'", [$now, $now]);
        $ids = [];
        foreach ($rows as $r) {
            if (in_array($r->sub_status, ['grace', 'past_due', 'suspended'], true) || !(int) $r->has_period) {
                $ids[(int) $r->id] = true;
            }
        }
        return $ids;
    }

    public static function hasActivePeriod(int $merchantId, ?int $now = null): bool
    {
        $now ??= Monarch::now();
        return (bool) DB::selectOne("SELECT id FROM merchant_visibility_periods WHERE merchant_id=? AND status='active' AND starts_at<=? AND (ends_at IS NULL OR ends_at>?) LIMIT 1", [$merchantId, $now, $now]);
    }

    public static function open(int $merchantId, ?int $subscriptionId, int $startsAt, ?int $endsAt, string $source = 'subscription', string $level = 'standard', string $priority = 'normal', ?int $actor = null): int
    {
        DB::table('merchant_visibility_periods')->where('merchant_id', $merchantId)->where('status', 'active')->update(['status' => 'expired']);
        return DB::table('merchant_visibility_periods')->insertGetId([
            'merchant_id' => $merchantId, 'subscription_id' => $subscriptionId, 'starts_at' => $startsAt, 'ends_at' => $endsAt,
            'visibility_level' => $level, 'priority_level' => $priority, 'source_type' => $source, 'status' => 'active',
            'created_by' => $actor, 'created_at' => Monarch::now(),
        ]);
    }

    public static function expireDue(): int
    {
        $now = Monarch::now();
        $n = DB::table('merchant_visibility_periods')->where('status', 'active')->whereNotNull('ends_at')->where('ends_at', '<=', $now)->update(['status' => 'expired']);
        if ($n) Monarch::bustCatalog();
        return $n;
    }

    public static function filterBanners(array $banners, array $hiddenIds): array
    {
        if (!$banners) return $banners;
        $needVendor = [];
        $needOffer = [];
        foreach ($banners as $b) {
            $type = is_array($b) ? ($b['link']['type'] ?? null) : ($b->link_type ?? null);
            $val = is_array($b) ? ($b['link']['value'] ?? null) : ($b->link_value ?? null);
            if ($type === 'vendor' && $val) $needVendor[$val] = true;
            if ($type === 'offer' && $val) $needOffer[$val] = true;
        }
        $slugs = [];
        if ($needVendor) {
            $keys = array_keys($needVendor);
            $ph = implode(',', array_fill(0, count($keys), '?'));
            foreach (DB::select("SELECT id, slug FROM merchants WHERE slug IN ($ph)", $keys) as $m) $slugs[$m->slug] = (int) $m->id;
        }
        $offers = [];
        $now = Monarch::now();
        if ($needOffer) {
            $keys = array_keys($needOffer);
            $ph = implode(',', array_fill(0, count($keys), '?'));
            foreach (DB::select("SELECT slug, merchant_id, status, starts_at, ends_at FROM offers WHERE slug IN ($ph)", $keys) as $o) $offers[$o->slug] = $o;
        }
        return array_values(array_filter($banners, function ($b) use ($hiddenIds, $slugs, $offers, $now) {
            $type = is_array($b) ? ($b['link']['type'] ?? null) : ($b->link_type ?? null);
            $val = is_array($b) ? ($b['link']['value'] ?? null) : ($b->link_value ?? null);
            if ($type === 'vendor' && isset($slugs[$val]) && isset($hiddenIds[$slugs[$val]])) return false;
            if ($type === 'offer') {
                $o = $offers[$val] ?? null;
                if (!$o) return false;
                if ($o->status !== 'active' || (int) $o->starts_at > $now || (int) $o->ends_at <= $now) return false;
                if (isset($hiddenIds[(int) $o->merchant_id])) return false;
            }
            return true;
        }));
    }
}
