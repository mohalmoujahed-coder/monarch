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
        $ids = [];
        foreach (DB::select("SELECT m.id FROM merchants m WHERE m.subscription_enforced=1 AND m.status='active'") as $r) {
            if (!self::hasActivePeriod((int) $r->id, $now)) $ids[(int) $r->id] = true;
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
        if (!$hiddenIds) return $banners;
        $slugs = [];
        foreach (DB::select('SELECT id, slug FROM merchants') as $m) $slugs[$m->slug] = (int) $m->id;
        $offerMid = [];
        foreach (DB::select('SELECT slug, merchant_id FROM offers') as $o) $offerMid[$o->slug] = (int) $o->merchant_id;
        return array_values(array_filter($banners, function ($b) use ($hiddenIds, $slugs, $offerMid) {
            $type = is_array($b) ? ($b['link']['type'] ?? null) : ($b->link_type ?? null);
            $val = is_array($b) ? ($b['link']['value'] ?? null) : ($b->link_value ?? null);
            if ($type === 'vendor' && isset($slugs[$val]) && isset($hiddenIds[$slugs[$val]])) return false;
            if ($type === 'offer' && isset($offerMid[$val]) && isset($hiddenIds[$offerMid[$val]])) return false;
            return true;
        }));
    }
}
