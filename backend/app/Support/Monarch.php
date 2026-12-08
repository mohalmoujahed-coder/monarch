<?php
namespace App\Support;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Domain helpers shared by every controller — a faithful port of the original platform's lib.js
 * (geography, catalogue DTOs, analytics, finance). All numbers are computed from real rows.
 * Times are epoch milliseconds; reporting buckets use Asia/Damascus (UTC+3) wall-clock time.
 */
final class Monarch
{
    public const SECTION_TYPE = ['restaurants' => 'restaurant', 'cafes' => 'cafe', 'products' => 'store', 'tourism' => 'tourism'];
    public const TYPE_SECTION = ['restaurant' => 'restaurants', 'cafe' => 'cafes', 'store' => 'products', 'tourism' => 'tourism'];
    public const LEVELS = ['governorate', 'district', 'subdistrict', 'locality'];

    public static function now(): int { return (int) floor(microtime(true) * 1000); }

    /** JSON decode keeping {} as objects and [] as arrays (identical wire shape to the original API). */
    public static function J($s, $d = null)
    {
        if ($s === null) return $d;
        if (!is_string($s)) return $s;
        $v = json_decode($s);
        return json_last_error() === JSON_ERROR_NONE ? $v : $d;
    }

    public static function obj(): \stdClass { return new \stdClass(); }

    // ───────── settings ─────────
    public static function getSetting(string $k, $d = null)
    {
        $r = DB::table('settings')->where('key', $k)->value('value');
        if ($r === null) return $d;
        $v = json_decode($r, true);
        return json_last_error() === JSON_ERROR_NONE ? $v : $d;
    }
    public static function setSetting(string $k, $v): void
    {
        DB::statement('INSERT INTO settings(`key`,`value`) VALUES(?,?) ON DUPLICATE KEY UPDATE `value`=VALUES(`value`)', [$k, json_encode($v, JSON_UNESCAPED_UNICODE)]);
    }

    /** SMS OTP screen for the customer app. Admin toggle in general settings; missing key follows MONARCH_REQUIRE_OTP. */
    public static function otpEnabled(): bool
    {
        $st = self::getSetting('general', []) ?: [];
        if (array_key_exists('otpEnabled', $st)) return (bool) $st['otpEnabled'];
        return (bool) config('monarch.otp.require_for_signup', true);
    }

    // ───────── request helpers ─────────
    public static function ip(Request $r): string { return (string) $r->ip(); }
    public static function ua(Request $r): string { return mb_substr((string) $r->userAgent(), 0, 200); }

    public static function audit(Request $req, string $action, ?string $entity = null, $entityId = null, $details = null): void
    {
        $u = $req->attributes->get('user');
        DB::table('audit_log')->insert([
            'user_id' => $u->id ?? null, 'action' => $action, 'entity' => $entity, 'entity_id' => $entityId === null ? null : (string) $entityId,
            'details' => $details === null ? null : json_encode($details, JSON_UNESCAPED_UNICODE), 'ip' => self::ip($req), 'created_at' => self::now(),
        ]);
    }

    // ───────── geography ─────────
    private static ?array $geo = null;
    public static function invalidateGeo(): void { self::$geo = null; Cache::forget('monarch.geo'); }
    /** @return array{rows: array, byId: array} */
    public static function geoAll(): array
    {
        if (self::$geo) return self::$geo;
        $rows = Cache::remember('monarch.geo', 300, fn () => array_map(fn ($r) => (array) $r, DB::select('SELECT * FROM geo ORDER BY CAST(level AS CHAR), sort, id')));
        $rows = array_map(function ($r) { $r = (object) $r; foreach (['id', 'parent_id', 'active', 'sort'] as $k) if ($r->$k !== null) $r->$k = (int) $r->$k; foreach (['lat', 'lng'] as $k) if ($r->$k !== null) $r->$k = (float) $r->$k; return $r; }, $rows);
        $byId = [];
        foreach ($rows as $r) $byId[$r->id] = $r;
        return self::$geo = ['rows' => $rows, 'byId' => $byId];
    }
    public static function geoPath($id): array
    {
        $byId = self::geoAll()['byId']; $out = []; $r = $byId[(int) $id] ?? null; $guard = 0;
        while ($r && $guard++ < 10) { array_unshift($out, $r); $r = $r->parent_id ? ($byId[$r->parent_id] ?? null) : null; }
        return $out;
    }
    public static function govOf($id) { return self::geoPath($id)[0] ?? null; }
    public static function geoDescendants($id): array
    {
        $rows = self::geoAll()['rows']; $set = [(int) $id => true]; $grew = true;
        while ($grew) { $grew = false; foreach ($rows as $r) if ($r->parent_id && isset($set[$r->parent_id]) && !isset($set[$r->id])) { $set[$r->id] = true; $grew = true; } }
        return array_keys($set);
    }
    public static function pathLabel($id, string $lang = 'ar'): string
    {
        return implode(' › ', array_map(fn ($r) => $r->$lang, self::geoPath($id)));
    }
    /** Arabic/Latin normalisation used by geography search (hamza, alef, taa marbuta, yaa, spaces). */
    public static function geoNorm(?string $s): string
    {
        $s = mb_strtolower(trim((string) $s));
        $s = preg_replace('/[\x{064B}-\x{065F}\x{0670}\x{0640}]/u', '', $s);
        $s = strtr($s, ['أ' => 'ا', 'إ' => 'ا', 'آ' => 'ا', 'ٱ' => 'ا', 'ؤ' => 'و', 'ئ' => 'ي', 'ى' => 'ي', 'ة' => 'ه', 'ء' => '']);
        return preg_replace('/[\s\-_\'’`]+/u', '', $s);
    }

    // ───────── catalogue DTOs (customer-app shape) ─────────
    public static function ratingOf($m): array
    {
        $r = DB::selectOne('SELECT COUNT(*) n, CAST(COALESCE(SUM(rating),0) AS SIGNED) s FROM reviews WHERE merchant_id=? AND hidden=0', [$m->id]);
        $avg = $r->n ? $r->s / $r->n : 0;
        return ['rating' => round($avg * 10) / 10, 'reviews' => (int) $r->n];
    }
    private static function first(?string $s): string { return $s === null || $s === '' ? '' : mb_substr($s, 0, 1); }

    public static function vendorDTO($m): array
    {
        $byId = self::geoAll()['byId'];
        $loc = $m->locality_id ? ($byId[$m->locality_id] ?? null) : null;
        $gov = $m->locality_id ? self::govOf($m->locality_id) : null;
        $gallery = self::J($m->gallery, []) ?: [];
        $rt = self::ratingOf($m);
        $branches = array_map(function ($b) use ($byId) {
            $l = $b->locality_id ? ($byId[$b->locality_id] ?? null) : null;
            return ['id' => $b->id, 'name' => ['ar' => $b->name_ar, 'en' => $b->name_en ?: $b->name_ar], 'area' => $l ? [$l->ar, $l->en] : null, 'lat' => $b->lat, 'lng' => $b->lng, 'hours' => $b->hours, 'phone' => $b->phone];
        }, DB::select('SELECT id, name_ar, name_en, locality_id, lat, lng, hours, phone FROM branches WHERE merchant_id=? AND active=1 ORDER BY id', [$m->id]));
        $socials = self::J($m->socials, self::obj());
        return [
            'id' => $m->slug, 'mid' => $m->id, 'type' => $m->type, 'cat' => $m->category, 'sub' => $m->sub,
            'name' => ['ar' => $m->name_ar, 'en' => $m->name_en], 'img' => $m->cover ?: ($gallery[0] ?? 'r-fine'), 'gallery' => $gallery ?: ($m->cover ? [$m->cover] : []),
            'rating' => $rt['rating'], 'reviews' => $rt['reviews'], 'city' => $m->nationwide ? 'all' : ($gov ? ($gov->slug ?: 'g' . $gov->id) : 'all'), 'area' => $loc ? [$loc->ar, $loc->en] : ['—', '—'],
            'dist' => 1, 'lat' => $m->lat ?? $loc?->lat, 'lng' => $m->lng ?? $loc?->lng, 'loc' => $m->locality_id,
            'logo' => [$m->logo_text ?: self::first($m->name_ar), $m->logo_text_en ?: self::first($m->name_en), $m->logo_color ?: '#6C2BD9'], 'logoImg' => $m->logo_img ?: null,
            'tagline' => ['ar' => $m->tagline_ar ?: '', 'en' => $m->tagline_en ?: ''], 'hours' => $m->hours ?: '—', 'phone' => $m->phone, 'address' => ['ar' => $m->address_ar, 'en' => $m->address_en],
            'desc' => $m->desc_ar ? ['ar' => $m->desc_ar, 'en' => $m->desc_en ?: $m->desc_ar] : null, 'services' => self::J($m->services, []) ?: [], 'video' => $m->video ?: null,
            'socials' => is_array($socials) && !$socials ? self::obj() : $socials, 'branches' => $branches,
        ];
    }

    public static function offerDTO($o, $m, ?int $sold = null): array
    {
        $sold ??= (int) DB::table('claims')->where('offer_id', $o->id)->count();
        $tags = [];
        if ($o->exclusive) $tags[] = 'exclusive';
        if ($o->popular) $tags[] = 'popular';
        if ($o->featured) $tags[] = 'featured';
        $ta = self::J($o->terms_ar, []) ?: []; $te = self::J($o->terms_en, []) ?: [];
        return [
            'id' => $o->slug, 'oid' => $o->id, 'v' => $m->slug, 'title' => ['ar' => $o->title_ar, 'en' => $o->title_en ?: $o->title_ar], 'old' => $o->old_price, 'price' => $o->price,
            'endsAt' => $o->ends_at, 'startsAt' => $o->starts_at, 'img' => $o->img ?: ($m->cover ?: 'r-fine'), 'tags' => $tags, 'sold' => $sold, 'gallery' => self::J($o->gallery, []) ?: [],
            'desc' => $o->desc_ar ? ['ar' => $o->desc_ar, 'en' => $o->desc_en ?: $o->desc_ar] : null,
            'terms' => $ta ? ['ar' => $ta, 'en' => $te ?: $ta] : null, 'max' => $o->max_claims, 'left' => $o->max_claims ? max(0, $o->max_claims - $sold) : null,
        ];
    }

    public static function publicCatalog(): array
    {
        return self::composeCatalog(self::catalogParts(), self::claimCounts());
    }

    /** Stable catalog payload. Availability (`sold` / `left`) is applied later from claim counts. */
    public static function catalogParts(): array
    {
        $t = self::now();
        $sections = DB::select('SELECT `key`, ar, en, visible, sort FROM sections ORDER BY sort');
        $hiddenTypes = [];
        foreach ($sections as $s) if (!$s->visible) $hiddenTypes[self::SECTION_TYPE[$s->key] ?? $s->key] = true;
        $cats = DB::select('SELECT id, section, parent_id, `key`, ar, en, visible, sort FROM categories ORDER BY sort, id');
        $hiddenCat = [];
        foreach ($cats as $c) if (!$c->visible) $hiddenCat[(self::SECTION_TYPE[$c->section] ?? $c->section) . ':' . $c->key] = true;
        $catList = function ($sec) use ($cats) {
            $out = [['all', 'الكل', 'All']];
            foreach ($cats as $c) if ($c->section === $sec && !$c->parent_id && $c->visible) $out[] = [$c->key, $c->ar, $c->en];
            return $out;
        };
        $tourSubs = [];
        foreach ($cats as $g) if ($g->section === 'tourism' && !$g->parent_id) {
            $tourSubs[$g->key] = [];
            foreach ($cats as $c) if ($c->parent_id === $g->id && $c->visible) $tourSubs[$g->key][] = [$c->key, $c->ar, $c->en];
        }
        $geo = self::geoAll();
        $activeGeo = [];
        foreach ($geo['rows'] as $r) if ($r->active) $activeGeo[$r->id] = true;
        $hiddenStores = \App\Services\Monetization\VisibilityService::hiddenMerchantIds();
        $ms = array_filter(DB::select("SELECT id, slug, type, category, sub, name_ar, name_en, tagline_ar, tagline_en, desc_ar, desc_en, logo_text, logo_text_en, logo_color, logo_img, cover, gallery, video, phone, address_ar, address_en, locality_id, lat, lng, hours, socials, services, nationwide, status FROM merchants WHERE status='active' ORDER BY id"), function ($m) use ($hiddenTypes, $hiddenCat, $activeGeo, $hiddenStores) {
            if (isset($hiddenStores[(int) $m->id])) return false;
            if (isset($hiddenTypes[$m->type]) || isset($hiddenCat[$m->type . ':' . $m->category]) || ($m->sub && isset($hiddenCat[$m->type . ':' . $m->sub]))) return false;
            if ($m->locality_id) foreach (self::geoPath($m->locality_id) as $g) if (!isset($activeGeo[$g->id])) return false;
            return true;
        });
        $mById = [];
        foreach ($ms as $m) $mById[$m->id] = $m;
        $offers = [];
        foreach (DB::select("SELECT id, slug, merchant_id, branch_id, title_ar, title_en, desc_ar, desc_en, img, gallery, old_price, price, terms_ar, terms_en, starts_at, ends_at, max_claims, featured, exclusive, popular, status FROM offers WHERE status='active' AND starts_at<=? AND ends_at>? ORDER BY id", [$t, $t]) as $o) {
            if (!isset($mById[$o->merchant_id])) continue;
            $offers[] = self::offerDTO($o, $mById[$o->merchant_id], 0);
        }
        $withOffers = array_flip(array_column($offers, 'v'));
        $vendors = [];
        foreach ($ms as $m) if (isset($withOffers[$m->slug])) $vendors[] = self::vendorDTO($m);
        $banners = array_map(fn ($b) => ['id' => $b->id, 'title' => ['ar' => $b->title_ar, 'en' => $b->title_en ?: $b->title_ar], 'sub' => ['ar' => $b->sub_ar ?: '', 'en' => $b->sub_en ?: ($b->sub_ar ?: '')], 'media' => $b->media, 'mediaType' => $b->media_type, 'placement' => $b->placement, 'link' => ['type' => $b->link_type, 'value' => $b->link_value], 'geo' => $b->geo_id, 'section' => $b->section],
            DB::select('SELECT id, title_ar, title_en, sub_ar, sub_en, media, media_type, placement, link_type, link_value, geo_id, section FROM banners WHERE active=1 AND (starts_at IS NULL OR starts_at<=?) AND (ends_at IS NULL OR ends_at>?) ORDER BY sort, id', [$t, $t]));
        $banners = \App\Services\Monetization\VisibilityService::filterBanners($banners, $hiddenStores);
        $lv = ['governorate' => 0, 'district' => 1, 'subdistrict' => 2, 'locality' => 3];
        $geoOut = [];
        foreach ($geo['rows'] as $r) if ($r->active) $geoOut[] = [$r->id, $r->parent_id ?: 0, $lv[$r->level] ?? 3, $r->ar, $r->en, $r->lat, $r->lng, $r->slug ?: '', $r->alt ?: ''];
        $st = self::getSetting('general', []);
        return [
            'meta' => [
                'v' => $t, 'sections' => array_map(fn ($s) => ['key' => $s->key, 'ar' => $s->ar, 'en' => $s->en, 'visible' => (bool) $s->visible], $sections), 'geo' => $geoOut,
                'cats' => ['restaurant' => $catList('restaurants'), 'cafe' => $catList('cafes'), 'store' => $catList('products'), 'tourism' => $catList('tourism'), 'tourismSubs' => $tourSubs ?: self::obj()],
                'banners' => $banners,
                'settings' => ['nearbyRadiusKm' => $st['nearbyRadiusKm'] ?? 25, 'supportPhone' => $st['supportPhone'] ?? null, 'supportEmail' => $st['supportEmail'] ?? null, 'maintenance' => !empty($st['maintenance']), 'otpEnabled' => self::otpEnabled()],
            ],
            'vendors' => $vendors,
            'offers' => $offers,
        ];
    }

    /** @param array<int,int> $soldBy */
    public static function composeCatalog(array $parts, array $soldBy): array
    {
        $now = self::now();
        $offers = [];
        foreach ($parts['offers'] ?? [] as $o) {
            if (($o['endsAt'] ?? 0) <= $now) continue;
            if (($o['startsAt'] ?? 0) > $now) continue;
            $sold = $soldBy[$o['oid'] ?? 0] ?? 0;
            $o['sold'] = $sold;
            $o['left'] = $o['max'] ? max(0, $o['max'] - $sold) : null;
            if ($o['left'] === null || $o['left'] > 0) $offers[] = $o;
        }
        $withOffers = array_flip(array_column($offers, 'v'));
        $vendors = [];
        foreach ($parts['vendors'] ?? [] as $v) if (isset($withOffers[$v['id']])) $vendors[] = $v;
        $meta = $parts['meta'] ?? [];
        if (!empty($meta['banners'])) {
            $liveOffers = array_flip(array_column($offers, 'id'));
            $liveVendors = array_flip(array_column($vendors, 'id'));
            $meta['banners'] = array_values(array_filter($meta['banners'], function ($b) use ($liveOffers, $liveVendors) {
                $type = is_array($b) ? ($b['link']['type'] ?? null) : null;
                $val = is_array($b) ? ($b['link']['value'] ?? null) : null;
                if ($type === 'offer' && $val && !isset($liveOffers[$val])) return false;
                if ($type === 'vendor' && $val && !isset($liveVendors[$val])) return false;
                return true;
            }));
        }
        return array_merge($meta, ['vendors' => $vendors, 'offers' => $offers]);
    }

    /** @return array<int,int> */
    public static function claimCounts(): array
    {
        $soldBy = [];
        $now = self::now();
        foreach (DB::select("SELECT c.offer_id, COUNT(*) c FROM claims c INNER JOIN offers o ON o.id=c.offer_id WHERE o.status='active' AND o.ends_at>? GROUP BY c.offer_id", [$now]) as $r) {
            $soldBy[(int) $r->offer_id] = (int) $r->c;
        }
        return $soldBy;
    }

    public static function bustCatalog(): void
    {
        Cache::forget('monarch.catalog');
        Cache::forget('monarch.catalog.structure');
        Cache::forget('monarch.catalog.counts');
    }

    public static function bustAvailability(): void
    {
        Cache::forget('monarch.catalog.counts');
    }

    public const CATALOG_LOCK_SECONDS = 30;

    public const CATALOG_LOCK_WAIT = 10;

    public static function cachedCatalog(): array
    {
        $parts = self::rememberLocked('monarch.catalog.structure', 30, fn () => self::catalogParts());
        $counts = self::rememberLocked('monarch.catalog.counts', 15, fn () => self::claimCounts());
        return self::composeCatalog($parts, $counts);
    }

    /** True while a database lock row for this name is still inside its expiration. Array stores are not shared across processes. */
    public static function cacheLockActive(string $name): bool
    {
        $store = Cache::getStore();
        if (!$store instanceof \Illuminate\Cache\DatabaseStore) return false;
        $row = DB::table('cache_locks')->where('key', $store->getPrefix() . $name)->first();
        return $row !== null && (int) $row->expiration > time();
    }

    private static function rememberLocked(string $key, int $ttl, callable $build): mixed
    {
        $hit = Cache::get($key);
        if ($hit !== null) return $hit;
        $lock = Cache::lock($key . ':lock', self::CATALOG_LOCK_SECONDS);
        try {
            return $lock->block(self::CATALOG_LOCK_WAIT, fn () => Cache::remember($key, $ttl, $build));
        } catch (\Illuminate\Contracts\Cache\LockTimeoutException) {
            $hit = Cache::get($key);
            if ($hit !== null) return $hit;
            // A still-valid lock row means another process is building. Wait for it instead of building unlocked.
            if (self::cacheLockActive($key . ':lock')) {
                try {
                    return $lock->block(self::CATALOG_LOCK_SECONDS, fn () => Cache::remember($key, $ttl, $build));
                } catch (\Illuminate\Contracts\Cache\LockTimeoutException) {
                    return Cache::get($key);
                }
            }
            return Cache::remember($key, $ttl, $build);
        }
    }

    // ───────── analytics ─────────
    public const PERIODS = ['daily' => 30, 'weekly' => 12, 'monthly' => 12, 'yearly' => 5];
    private static function damascusNow(): \DateTimeImmutable { return new \DateTimeImmutable('@' . (intdiv(self::now(), 1000) + 3 * 3600)); }
    /** SQLite's %W (Monday-based week number, week 0 before the first Monday) — mirrored with MySQL WEEK(x,5). */
    private static function weekKey(\DateTimeImmutable $x): string
    {
        $y = (int) $x->format('Y'); $yday = (int) $x->format('z'); $wd = ((int) $x->format('w') + 6) % 7;
        return sprintf('%d-W%02d', $y, intdiv($yday + 7 - $wd, 7));
    }
    public static function bucketKeys(string $period): array
    {
        $n = self::PERIODS[$period]; $d = self::damascusNow(); $keys = [];
        if ($period === 'daily') for ($i = $n - 1; $i >= 0; $i--) $keys[] = $d->modify("-$i day")->format('Y-m-d');
        if ($period === 'monthly') { $base = $d->setDate((int) $d->format('Y'), (int) $d->format('m'), 1); for ($i = $n - 1; $i >= 0; $i--) $keys[] = $base->modify("-$i month")->format('Y-m'); }
        if ($period === 'yearly') for ($i = $n - 1; $i >= 0; $i--) $keys[] = (string) ((int) $d->format('Y') - $i);
        if ($period === 'weekly') {
            $seen = [];
            for ($i = $n * 7 - 1; $i >= 0; $i--) { $k = self::weekKey($d->modify("-$i day")); if (!in_array($k, $seen, true)) $seen[] = $k; }
            $keys = array_slice($seen, -$n);
        }
        return $keys;
    }
    public static function periodStart(string $period): int
    {
        if (!isset(self::PERIODS[$period])) $period = 'daily';
        $k = self::bucketKeys($period)[0];
        $ms = fn ($s) => (new \DateTimeImmutable($s, new \DateTimeZone('+03:00')))->getTimestamp() * 1000;
        return match ($period) {
            'daily' => $ms($k . 'T00:00:00'), 'monthly' => $ms($k . '-01T00:00:00'), 'yearly' => $ms($k . '-01-01T00:00:00'),
            default => self::now() - 12 * 7 * 86400000,
        };
    }
    public static function bucketExpr(string $col, string $period): string
    {
        $x = "DATE_ADD(FROM_UNIXTIME($col DIV 1000), INTERVAL 3 HOUR)";
        return match ($period) {
            'monthly' => "DATE_FORMAT($x,'%Y-%m')", 'yearly' => "DATE_FORMAT($x,'%Y')",
            'weekly' => "CONCAT(YEAR($x),'-W',LPAD(WEEK($x,5),2,'0'))", default => "DATE_FORMAT($x,'%Y-%m-%d')",
        };
    }
    public static function series(?string $period, ?int $merchantId = null): array
    {
        $period = isset(self::PERIODS[$period]) ? $period : 'daily';
        $keys = self::bucketKeys($period); $from = self::periodStart($period) - 7 * 86400000;
        $mw = $merchantId ? ' AND merchant_id=' . (int) $merchantId : '';
        $q = function (string $sql) use ($from) { $o = []; foreach (DB::select($sql, [$from]) as $r) $o[$r->k] = (int) $r->v; return $o; };
        $b = fn ($c = 'created_at') => self::bucketExpr($c, $period);
        $out = [
            'claims' => $q("SELECT {$b()} k, COUNT(*) v FROM claims WHERE created_at>=? $mw GROUP BY k"),
            'redemptions' => [], 'revenue' => [], 'profit' => [], 'discounts' => [],
        ];
        foreach (DB::select("SELECT {$b()} k, COUNT(*) redemptions, CAST(SUM(gross) AS SIGNED) revenue, CAST(SUM(commission) AS SIGNED) profit, CAST(SUM(discount) AS SIGNED) discounts FROM transactions WHERE created_at>=? $mw GROUP BY k", [$from]) as $r) {
            $out['redemptions'][$r->k] = (int) $r->redemptions;
            $out['revenue'][$r->k] = (int) $r->revenue;
            $out['profit'][$r->k] = (int) $r->profit;
            $out['discounts'][$r->k] = (int) $r->discounts;
        }
        if ($merchantId) {
            $out['storeViews'] = $q("SELECT {$b()} k, COUNT(*) v FROM events WHERE type='vendor_view' AND created_at>=? $mw GROUP BY k");
            $out['offerViews'] = $q("SELECT {$b()} k, COUNT(*) v FROM events WHERE type='offer_view' AND created_at>=? $mw GROUP BY k");
        } else {
            $out['newUsers'] = $q("SELECT {$b()} k, COUNT(*) v FROM users WHERE role='customer' AND created_at>=? GROUP BY k");
            $out['activeUsers'] = $q("SELECT {$b()} k, COUNT(DISTINCT user_id) v FROM events WHERE created_at>=? GROUP BY k");
        }
        $res = ['period' => $period, 'keys' => $keys];
        foreach ($out as $name => $m) $res[$name] = array_map(fn ($k) => $m[$k] ?? 0, $keys);
        return $res;
    }
    public static function dayStart(): int
    {
        return (new \DateTimeImmutable(self::damascusNow()->format('Y-m-d') . 'T00:00:00', new \DateTimeZone('+03:00')))->getTimestamp() * 1000;
    }
    public static function monthStart(): int
    {
        return (new \DateTimeImmutable(self::damascusNow()->format('Y-m') . '-01T00:00:00', new \DateTimeZone('+03:00')))->getTimestamp() * 1000;
    }
    public static function c(string $sql, array $a = []): int|float
    {
        $r = (array) DB::selectOne($sql, $a);
        $v = reset($r);
        return $v === null ? 0 : (is_numeric($v) ? $v + 0 : 0);
    }
    public static function adminKpis(): array
    {
        $t = self::now(); $ds = self::dayStart(); $c = fn ($s, $a = []) => self::c($s, $a);
        return [
            'totalUsers' => $c("SELECT COUNT(*) FROM users WHERE role='customer'"),
            'dau' => $c('SELECT COUNT(DISTINCT user_id) FROM events WHERE created_at>=?', [$ds]),
            'mau' => $c('SELECT COUNT(DISTINCT user_id) FROM events WHERE created_at>=?', [$t - 30 * 86400000]),
            'newUsersToday' => $c("SELECT COUNT(*) FROM users WHERE role='customer' AND created_at>=?", [$ds]),
            'newUsers30' => $c("SELECT COUNT(*) FROM users WHERE role='customer' AND created_at>=?", [$t - 30 * 86400000]),
            'merchants' => $c('SELECT COUNT(*) FROM merchants'), 'activeMerchants' => $c("SELECT COUNT(*) FROM merchants WHERE status='active'"),
            'pendingMerchants' => $c("SELECT COUNT(*) FROM merchants WHERE status='pending'"),
            'publishedOffers' => $c("SELECT COUNT(*) FROM offers WHERE status='active' AND starts_at<=? AND ends_at>?", [$t, $t]),
            'expiredOffers' => $c('SELECT COUNT(*) FROM offers WHERE ends_at<=?', [$t]),
            'pendingOffers' => $c("SELECT COUNT(*) FROM offers WHERE status='pending'"),
            'claims' => $c('SELECT COUNT(*) FROM claims'), 'redemptions' => $c('SELECT COUNT(*) FROM transactions'),
            'claimsToday' => $c('SELECT COUNT(*) FROM claims WHERE created_at>=?', [$ds]), 'redemptionsToday' => $c('SELECT COUNT(*) FROM transactions WHERE created_at>=?', [$ds]),
            'revenue' => $c('SELECT CAST(COALESCE(SUM(gross),0) AS SIGNED) FROM transactions'), 'profit' => $c('SELECT CAST(COALESCE(SUM(commission),0) AS SIGNED) FROM transactions'),
            'discounts' => $c('SELECT CAST(COALESCE(SUM(discount),0) AS SIGNED) FROM transactions'),
            'openTickets' => $c("SELECT COUNT(*) FROM tickets WHERE channel='admin' AND status!='closed'"),
        ];
    }
    public static function topCities(int $limit = 8): array
    {
        $acc = []; $byId = self::geoAll()['byId'];
        $add = function ($lid, $k, $v) use (&$acc, $byId) {
            if (!$lid || !isset($byId[$lid])) return; $g = $byId[$lid];
            if (!isset($acc[$lid])) { $gov = self::govOf($lid); $acc[$lid] = ['id' => (int) $lid, 'ar' => $g->ar, 'en' => $g->en, 'gov' => $gov?->ar, 'govEn' => $gov?->en, 'claims' => 0, 'users' => 0]; }
            $acc[$lid][$k] += $v;
        };
        foreach (DB::select('SELECT m.locality_id lid, COUNT(c.id) claims FROM claims c JOIN merchants m ON m.id=c.merchant_id GROUP BY m.locality_id') as $r) $add($r->lid, 'claims', (int) $r->claims);
        foreach (DB::select("SELECT locality_id lid, COUNT(*) n FROM users WHERE role='customer' AND locality_id IS NOT NULL GROUP BY locality_id") as $r) $add($r->lid, 'users', (int) $r->n);
        $v = array_values($acc);
        usort($v, fn ($a, $b) => ($b['claims'] <=> $a['claims']) ?: ($b['users'] <=> $a['users']));
        return array_slice($v, 0, $limit);
    }
    public static function topCategories(): array
    {
        $rows = DB::select('SELECT m.type, m.category, COUNT(c.id) claims, CAST(COALESCE(SUM(t.gross),0) AS SIGNED) revenue FROM claims c JOIN merchants m ON m.id=c.merchant_id LEFT JOIN transactions t ON t.claim_id=c.id GROUP BY m.type, m.category ORDER BY claims DESC');
        $names = [];
        foreach (DB::select('SELECT section, `key`, ar, en FROM categories') as $c) $names[(self::SECTION_TYPE[$c->section] ?? $c->section) . ':' . $c->key] = $c;
        return array_map(function ($r) use ($names) { $n = $names[$r->type . ':' . $r->category] ?? null; $a = (array) $r; $a['ar'] = $n->ar ?? $r->category; $a['en'] = $n->en ?? $r->category; return $a; }, $rows);
    }
    public static function merchantKpis(int $mid, int $from = 0): array
    {
        $c = fn ($s, $a) => self::c($s, $a); $t = self::now();
        $m = DB::selectOne('SELECT * FROM merchants WHERE id=?', [$mid]);
        return array_merge([
            'storeViews' => $c("SELECT COUNT(*) FROM events WHERE merchant_id=? AND type='vendor_view' AND created_at>=?", [$mid, $from]),
            'offerViews' => $c("SELECT COUNT(*) FROM events WHERE merchant_id=? AND type='offer_view' AND created_at>=?", [$mid, $from]),
            'claims' => $c('SELECT COUNT(*) FROM claims WHERE merchant_id=? AND created_at>=?', [$mid, $from]),
            'redemptions' => $c('SELECT COUNT(*) FROM transactions WHERE merchant_id=? AND created_at>=?', [$mid, $from]),
            'revenue' => $c('SELECT CAST(COALESCE(SUM(gross),0) AS SIGNED) FROM transactions WHERE merchant_id=? AND created_at>=?', [$mid, $from]),
            'discounts' => $c('SELECT CAST(COALESCE(SUM(discount),0) AS SIGNED) FROM transactions WHERE merchant_id=? AND created_at>=?', [$mid, $from]),
            'commission' => $c('SELECT CAST(COALESCE(SUM(commission),0) AS SIGNED) FROM transactions WHERE merchant_id=? AND created_at>=?', [$mid, $from]),
            'customers' => $c('SELECT COUNT(DISTINCT user_id) FROM claims WHERE merchant_id=? AND created_at>=?', [$mid, $from]),
            'activeOffers' => $c("SELECT COUNT(*) FROM offers WHERE merchant_id=? AND status='active' AND starts_at<=? AND ends_at>?", [$mid, $t, $t]),
            'pendingOffers' => $c("SELECT COUNT(*) FROM offers WHERE merchant_id=? AND status='pending'", [$mid]),
        ], self::ratingOf($m));
    }
    public static function offerStats(string $where = '1=1', array $args = []): array
    {
        return DB::select("SELECT o.id, o.slug, o.title_ar, o.title_en, o.price, o.old_price, o.status, o.ends_at, o.merchant_id,
            CAST(COALESCE(v.views, 0) AS SIGNED) views,
            CAST(COALESCE(c.claims, 0) AS SIGNED) claims,
            CAST(COALESCE(t.redemptions, 0) AS SIGNED) redemptions,
            CAST(COALESCE(t.revenue, 0) AS SIGNED) revenue
            FROM offers o
            LEFT JOIN (SELECT offer_id, COUNT(*) views FROM events WHERE type='offer_view' GROUP BY offer_id) v ON v.offer_id=o.id
            LEFT JOIN (SELECT offer_id, COUNT(*) claims FROM claims GROUP BY offer_id) c ON c.offer_id=o.id
            LEFT JOIN (SELECT offer_id, COUNT(*) redemptions, CAST(COALESCE(SUM(gross),0) AS SIGNED) revenue FROM transactions GROUP BY offer_id) t ON t.offer_id=o.id
            WHERE $where ORDER BY claims DESC, o.id", $args);
    }
    public static function merchantFinance(?int $mid = null): array
    {
        $tx = [];
        foreach (DB::select('SELECT merchant_id, CAST(COALESCE(SUM(gross),0) AS SIGNED) gross, CAST(COALESCE(SUM(commission),0) AS SIGNED) commission, CAST(COALESCE(SUM(merchant_net),0) AS SIGNED) net, COUNT(*) redemptions FROM transactions GROUP BY merchant_id') as $r) $tx[(int) $r->merchant_id] = $r;
        $pay = [];
        foreach (DB::select("SELECT merchant_id, CAST(COALESCE(SUM(CASE WHEN direction='merchant_to_platform' THEN amount ELSE 0 END),0) AS SIGNED) paid, CAST(COALESCE(SUM(CASE WHEN direction='platform_to_merchant' THEN amount ELSE 0 END),0) AS SIGNED) refunded FROM payouts GROUP BY merchant_id") as $r) $pay[(int) $r->merchant_id] = $r;
        $w = $mid ? 'WHERE m.id=' . (int) $mid : '';
        $rows = DB::select("SELECT m.id, m.slug, m.name_ar, m.name_en, m.type, m.commission_rate, m.status FROM merchants m $w");
        foreach ($rows as $r) {
            $t = $tx[(int) $r->id] ?? null;
            $p = $pay[(int) $r->id] ?? null;
            $r->gross = (int) ($t->gross ?? 0);
            $r->commission = (int) ($t->commission ?? 0);
            $r->net = (int) ($t->net ?? 0);
            $r->redemptions = (int) ($t->redemptions ?? 0);
            $r->paid = (int) ($p->paid ?? 0);
            $r->refunded = (int) ($p->refunded ?? 0);
            $r->due = $r->commission - $r->paid + $r->refunded;
        }
        usort($rows, fn ($a, $b) => ($b->gross <=> $a->gross) ?: ($a->id <=> $b->id));
        return $rows;
    }
    public static function ledger(?int $mid = null, int $limit = 200, int $offset = 0): array
    {
        $w1 = $mid ? 'WHERE t.merchant_id=' . (int) $mid : ''; $w2 = $mid ? 'WHERE p.merchant_id=' . (int) $mid : '';
        return DB::select("SELECT kind, ref, created_at, merchant_id, name_ar, name_en, gross, commission, net, amount, offer, note FROM (
            SELECT 'redemption' kind, t.id ref, t.created_at, t.merchant_id, m.name_ar, m.name_en, CAST(t.gross AS SIGNED) gross, CAST(t.commission AS SIGNED) commission, CAST(t.merchant_net AS SIGNED) net, CAST(NULL AS SIGNED) amount, o.slug offer, c.code note
              FROM transactions t JOIN merchants m ON m.id=t.merchant_id LEFT JOIN offers o ON o.id=t.offer_id LEFT JOIN claims c ON c.id=t.claim_id $w1
            UNION ALL
            SELECT 'payout' kind, p.id ref, p.created_at, p.merchant_id, m.name_ar, m.name_en, CAST(NULL AS SIGNED), CAST(NULL AS SIGNED), CAST(NULL AS SIGNED), CASE WHEN p.direction='merchant_to_platform' THEN CAST(p.amount AS SIGNED) ELSE -CAST(p.amount AS SIGNED) END, p.method, CONCAT(COALESCE(p.reference,''), ' ', COALESCE(p.note,''))
              FROM payouts p JOIN merchants m ON m.id=p.merchant_id $w2
          ) x ORDER BY created_at DESC LIMIT ? OFFSET ?", [$limit, $offset]);
    }
}
