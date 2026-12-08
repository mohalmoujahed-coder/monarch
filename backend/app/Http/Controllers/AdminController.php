<?php
namespace App\Http\Controllers;

use App\Services\BackupService;
use App\Services\Monetization\AdminQuotaGrant;
use App\Services\Monetization\EntitlementService;
use App\Services\Monetization\UsageService;
use App\Services\OtpService;
use App\Services\PushService;
use App\Support\Access;
use App\Support\Exporter;
use App\Support\Monarch;
use App\Support\Monetization;
use App\Support\Passwords;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Super Admin API (/api/admin/*). Every route is guarded by role + an explicit permission (see routes/api.php). */
class AdminController extends Controller
{
    private function me(Request $r) { return $r->attributes->get('user'); }
    private function page(Request $r): array { return [min(200, (int) $r->query('limit') ?: 50), max(0, (int) $r->query('offset'))]; }
    private function like($q): string { return '%' . str_replace(['%', '_'], '', (string) $q) . '%'; }
    private function int($v) { return ($v === '' || $v === null) ? null : (int) round((float) $v); }
    private function changed(Request $r, string $entity, $id, $details): void { Monarch::audit($r, 'update', $entity, $id, $details); Monarch::bustCatalog(); }
    private function nf() { return response()->json(['error' => 'not_found'], 404); }
    private function bad(string $e = 'invalid', int $s = 400) { return response()->json(['error' => $e], $s); }
    private function slugify($s): string { $x = trim(preg_replace('/[^a-z0-9]+/', '-', mb_strtolower((string) $s)), '-'); return substr($x, 0, 30) ?: 'm'; }
    private function inList(array $ids): string { return implode(',', array_map('intval', $ids)) ?: '0'; }

    // ───────── Overview ─────────
    public function overview(Request $r)
    {
        $top = array_slice(Monarch::offerStats("o.status='active'"), 0, 6);
        $names = [];
        $mids = array_values(array_unique(array_map(fn ($o) => (int) $o->merchant_id, $top)));
        if ($mids) foreach (DB::select('SELECT id, name_ar, name_en FROM merchants WHERE id IN (' . implode(',', $mids) . ')') as $m) $names[(int) $m->id] = $m;
        foreach ($top as $o) {
            $m = $names[(int) $o->merchant_id] ?? null;
            $o->merchant = $m ? (object) ['name_ar' => $m->name_ar, 'name_en' => $m->name_en] : null;
        }
        return response()->json(['kpis' => Monarch::adminKpis(), 'series' => Monarch::series($r->query('period', 'daily')), 'topCities' => Monarch::topCities(), 'topCategories' => array_slice(Monarch::topCategories(), 0, 8),
            'topOffers' => $top,
            'recent' => DB::select('SELECT c.code, c.status, c.created_at, o.title_ar, o.title_en, m.name_ar, m.name_en, u.name uname FROM claims c JOIN offers o ON o.id=c.offer_id JOIN merchants m ON m.id=c.merchant_id LEFT JOIN users u ON u.id=c.user_id ORDER BY c.id DESC LIMIT 8')]);
    }

    // ───────── Users ─────────
    public function users(Request $r)
    {
        [$limit, $offset] = $this->page($r); $where = "u.role='customer'"; $a = [];
        if ($q = $r->query('q')) { $where .= ' AND (u.name LIKE ? OR u.phone LIKE ? OR u.email LIKE ? OR u.id=?)'; array_push($a, $this->like($q), $this->like($q), $this->like($q), is_numeric($q) ? (int) $q : -1); }
        if ($st = $r->query('status')) { $where .= ' AND u.status=?'; $a[] = $st; }
        if ($g = $r->query('geo')) $where .= ' AND u.locality_id IN (' . $this->inList(Monarch::geoDescendants($g)) . ')';
        $total = Monarch::c("SELECT COUNT(*) FROM users u WHERE $where", $a);
        $rows = DB::select("SELECT u.id,u.name,u.phone,u.email,u.age,u.gender,u.status,u.created_at,u.last_seen_at,u.locality_id,u.phone_verified_at,u.password_hash IS NOT NULL registered,u.deleted_at,
            (SELECT COUNT(*) FROM claims c WHERE c.user_id=u.id) claims, (SELECT COUNT(*) FROM transactions t WHERE t.user_id=u.id) redemptions
            FROM users u WHERE $where ORDER BY u.created_at DESC, u.id DESC LIMIT ? OFFSET ?", [...$a, $limit, $offset]);
        $otps = $this->liveOtps(array_map(fn ($x) => $x->phone, $rows));
        foreach ($rows as $x) {
            $x->city = $x->locality_id ? Monarch::pathLabel($x->locality_id) : null;
            $x->otp = ($x->phone && isset($otps[$x->phone])) ? $otps[$x->phone] : null;
        }
        return response()->json(['total' => $total, 'rows' => $rows]);
    }
    public function user(Request $r, $id)
    {
        $u = DB::selectOne("SELECT id,name,phone,email,age,gender,status,created_at,last_seen_at,locality_id,lang,password_hash IS NOT NULL registered,phone_verified_at,deleted_at FROM users WHERE id=? AND role='customer'", [$id]);
        if (!$u) return $this->nf();
        $u->city = $u->locality_id ? Monarch::pathLabel($u->locality_id) : null;
        $u->otp = OtpService::activeForPhone($u->phone);
        return response()->json(['user' => $u,
            'activity' => DB::select('SELECT e.type, e.created_at, e.meta, o.title_ar, o.title_en, m.name_ar, m.name_en FROM events e LEFT JOIN offers o ON o.id=e.offer_id LEFT JOIN merchants m ON m.id=e.merchant_id WHERE e.user_id=? ORDER BY e.id DESC LIMIT 60', [$u->id]),
            'favorites' => DB::select('SELECT o.slug, o.title_ar, o.title_en, o.price, f.created_at FROM favorites f JOIN offers o ON o.id=f.offer_id WHERE f.user_id=? ORDER BY f.created_at DESC', [$u->id]),
            'claims' => DB::select('SELECT c.code, c.status, c.created_at, c.redeemed_at, o.title_ar, o.title_en, o.price, o.old_price, m.name_ar, m.name_en FROM claims c JOIN offers o ON o.id=c.offer_id JOIN merchants m ON m.id=c.merchant_id WHERE c.user_id=? ORDER BY c.created_at DESC LIMIT 100', [$u->id]),
            'stats' => ['views' => Monarch::c("SELECT COUNT(*) FROM events WHERE user_id=? AND type='offer_view'", [$u->id]), 'opens' => Monarch::c("SELECT COUNT(*) FROM events WHERE user_id=? AND type='app_open'", [$u->id]), 'saved' => Monarch::c('SELECT CAST(COALESCE(SUM(discount),0) AS SIGNED) FROM transactions WHERE user_id=?', [$u->id])],
            'tickets' => DB::select('SELECT id, kind, subject, status, created_at FROM tickets WHERE from_user_id=? ORDER BY id DESC', [$u->id])]);
    }
    public function updateUser(Request $r, $id)
    {
        $u = DB::selectOne("SELECT * FROM users WHERE id=? AND role='customer'", [$id]);
        if (!$u) return $this->nf();
        $st = $r->input('status');
        if (!in_array($st, ['active', 'banned', 'disabled'], true)) return $this->bad();
        DB::table('users')->where('id', $u->id)->update(['status' => $st]);
        if ($st !== 'active') Access::destroyUserSessions($u->id);
        Monarch::audit($r, $st === 'active' ? 'user.unban' : 'user.' . $st, 'user', $u->id, ['from' => $u->status, 'to' => $st, 'reason' => $r->input('reason')]);
        return response()->json(['ok' => true]);
    }

    /** Staff regenerates the live OTP and sends it again. Bypasses the customer's 60-second wait and retires older codes. */
    public function resendUserOtp(Request $r, $id)
    {
        $u = DB::selectOne("SELECT * FROM users WHERE id=? AND role='customer' AND deleted_at IS NULL", [$id]);
        if (!$u) return $this->nf();
        $phone = OtpService::normalizePhone($u->phone);
        if (!$phone) return response()->json(['error' => 'invalid'], 400);
        $purpose = 'login';
        $res = OtpService::request($phone, $purpose, $r, true);
        if (!$res['ok']) return response()->json(['error' => $res['error']], $res['error'] === 'sms_failed' ? 502 : 429);
        Monarch::audit($r, 'user.otp.resend', 'user', $u->id, ['purpose' => $purpose]);
        return response()->json(['ok' => true, 'code' => $res['code'], 'expires_at' => $res['expires_at'], 'purpose' => $purpose]);
    }

    /** @param array<int, string|null> $phones @return array<string, array{code: string, expires_at: int, purpose: string}> */
    private function liveOtps(array $phones): array
    {
        $phones = array_values(array_unique(array_filter($phones)));
        if (!$phones) return [];
        $marks = implode(',', array_fill(0, count($phones), '?'));
        $rows = DB::select("SELECT phone, purpose, code_enc, expires_at FROM otp_codes WHERE used_at IS NULL AND code_enc IS NOT NULL AND expires_at > ? AND phone IN ($marks) ORDER BY id DESC", [Monarch::now(), ...$phones]);
        $out = [];
        foreach ($rows as $row) {
            if (isset($out[$row->phone])) continue;
            $shown = OtpService::reveal($row);
            if ($shown) $out[$row->phone] = $shown;
        }
        return $out;
    }

    // ───────── Merchants ─────────
    private const M_FIELDS = ['type', 'category', 'sub', 'name_ar', 'name_en', 'tagline_ar', 'tagline_en', 'desc_ar', 'desc_en', 'logo_text', 'logo_text_en', 'logo_color', 'logo_img', 'cover', 'video', 'phone', 'email', 'address_ar', 'address_en', 'locality_id', 'lat', 'lng', 'hours', 'nationwide', 'commission_rate'];
    private const M_JSON = ['gallery', 'socials', 'services', 'operating_areas', 'permissions'];
    public function merchants(Request $r)
    {
        $where = '1=1'; $a = [];
        if ($v = $r->query('status')) { $where .= ' AND m.status=?'; $a[] = $v; }
        if ($v = $r->query('type')) { $where .= ' AND m.type=?'; $a[] = $v; }
        if ($q = $r->query('q')) { $where .= ' AND (m.name_ar LIKE ? OR m.name_en LIKE ? OR m.phone LIKE ? OR m.email LIKE ?)'; array_push($a, $this->like($q), $this->like($q), $this->like($q), $this->like($q)); }
        if ($g = $r->query('geo')) $where .= ' AND m.locality_id IN (' . $this->inList(Monarch::geoDescendants($g)) . ')';
        $rows = DB::select("SELECT m.id,m.slug,m.type,m.category,m.sub,m.name_ar,m.name_en,m.status,m.phone,m.email,m.locality_id,m.commission_rate,m.created_at,m.logo_text,m.logo_text_en,m.logo_color,m.cover,m.rating_seed,m.reviews_seed,
            (SELECT COUNT(*) FROM offers o WHERE o.merchant_id=m.id) offers, (SELECT COUNT(*) FROM claims c WHERE c.merchant_id=m.id) claims,
            (SELECT COUNT(*) FROM transactions t WHERE t.merchant_id=m.id) redemptions, (SELECT CAST(COALESCE(SUM(gross),0) AS SIGNED) FROM transactions t WHERE t.merchant_id=m.id) revenue,
            (SELECT COUNT(*) FROM merchant_documents d WHERE d.merchant_id=m.id AND d.status='pending') pending_docs
            FROM merchants m WHERE $where ORDER BY CASE m.status WHEN 'pending' THEN 0 ELSE 1 END, m.created_at DESC, m.id DESC", $a);
        foreach ($rows as $x) { $x->city = $x->locality_id ? Monarch::pathLabel($x->locality_id) : null; $x->rating = Monarch::ratingOf($x)['rating']; }
        return response()->json($rows);
    }
    public function merchant(Request $r, $id)
    {
        $m = DB::selectOne('SELECT * FROM merchants WHERE id=?', [$id]);
        if (!$m) return $this->nf();
        foreach (self::M_JSON as $k) { $d = in_array($k, ['gallery', 'services', 'operating_areas'], true) ? [] : Monarch::obj(); $v = Monarch::J($m->$k, $d); $m->$k = (is_array($v) && !$v && !is_array($d)) ? Monarch::obj() : $v; }
        $m->path = $m->locality_id ? array_map(fn ($g) => ['id' => $g->id, 'ar' => $g->ar, 'en' => $g->en, 'level' => $g->level], Monarch::geoPath($m->locality_id)) : [];
        $branches = DB::select('SELECT * FROM branches WHERE merchant_id=?', [$m->id]);
        foreach ($branches as $b) $b->city = $b->locality_id ? Monarch::pathLabel($b->locality_id) : null;
        return response()->json(['merchant' => $m,
            'account' => DB::selectOne('SELECT u.id, u.name, u.email, u.phone, u.status, u.last_seen_at FROM users u LEFT JOIN merchant_employees e ON e.user_id=u.id WHERE u.merchant_id=? AND e.id IS NULL ORDER BY u.id LIMIT 1', [$m->id]),
            'kpis' => Monarch::merchantKpis($m->id), 'series' => Monarch::series($r->query('period', 'daily'), $m->id), 'offers' => Monarch::offerStats('o.merchant_id=?', [$m->id]),
            'branches' => $branches,
            'reviews' => DB::select('SELECT r.*, u.name uname FROM reviews r LEFT JOIN users u ON u.id=r.user_id WHERE r.merchant_id=? ORDER BY r.id DESC LIMIT 30', [$m->id]),
            'finance' => Monarch::merchantFinance($m->id)[0] ?? null,
            'documents' => DB::select('SELECT id, kind, original_name, status, review_note, reviewed_at, created_at FROM merchant_documents WHERE merchant_id=? ORDER BY id DESC', [$m->id]),
            'employees' => DB::select('SELECT e.id, e.branch_id, e.permissions, e.active, u.name, u.email, u.phone, u.last_seen_at FROM merchant_employees e JOIN users u ON u.id=e.user_id WHERE e.merchant_id=? ORDER BY e.id', [$m->id])]);
    }
    public function createMerchant(Request $r)
    {
        $b = $r->all();
        if (empty($b['name_ar']) || empty($b['type']) || empty($b['account_email']) || empty($b['account_password']) || mb_strlen((string) $b['account_password']) < 8) return $this->bad();
        if (!in_array($b['type'], ['restaurant', 'cafe', 'store', 'tourism'], true)) return $this->bad();
        $email = mb_strtolower((string) $b['account_email']);
        if (DB::table('users')->where('email', $email)->exists()) return $this->bad('email_exists', 409);
        $slug = $this->slugify($b['name_en'] ?? ($b['slug'] ?? ''));
        while (DB::table('merchants')->where('slug', $slug)->exists()) $slug .= random_int(0, 8);
        $t = Monarch::now(); $loc = !empty($b['locality_id']) ? DB::selectOne('SELECT * FROM geo WHERE id=?', [$b['locality_id']]) : null;
        $perms = array_merge(Access::MERCHANT_PERMS, is_array($b['permissions'] ?? null) ? $b['permissions'] : []);
        $id = DB::transaction(function () use ($b, $slug, $loc, $t, $perms, $email) {
            $id = DB::table('merchants')->insertGetId([
                'slug' => $slug, 'type' => $b['type'], 'category' => $b['category'] ?? null, 'sub' => $b['sub'] ?? null, 'name_ar' => $b['name_ar'], 'name_en' => $b['name_en'] ?? $b['name_ar'], 'tagline_ar' => $b['tagline_ar'] ?? null, 'tagline_en' => $b['tagline_en'] ?? null,
                'phone' => $b['phone'] ?? null, 'email' => $email, 'address_ar' => $b['address_ar'] ?? null, 'locality_id' => $loc->id ?? null, 'lat' => $loc->lat ?? null, 'lng' => $loc->lng ?? null, 'hours' => $b['hours'] ?? '10:00 – 22:00',
                'logo_text' => mb_substr($b['name_ar'], 0, 1), 'logo_text_en' => mb_substr($b['name_en'] ?? 'M', 0, 1), 'logo_color' => $b['logo_color'] ?? '#2A1458', 'cover' => $b['cover'] ?? null, 'status' => 'active',
                'commission_rate' => (float) ($b['commission_rate'] ?? 0) ?: (Monarch::getSetting('general', [])['defaultCommission'] ?? 10), 'permissions' => json_encode($perms), 'gallery' => '[]', 'socials' => '{}', 'services' => '[]', 'operating_areas' => '[]', 'created_at' => $t, 'approved_at' => $t,
            ]);
            DB::table('branches')->insert(['merchant_id' => $id, 'name_ar' => 'الفرع الرئيسي', 'name_en' => 'Main branch', 'locality_id' => $loc->id ?? null, 'address' => $b['address_ar'] ?? null, 'lat' => $loc->lat ?? null, 'lng' => $loc->lng ?? null, 'hours' => $b['hours'] ?? null, 'active' => 1, 'created_at' => $t]);
            DB::table('users')->insert(['role' => 'merchant', 'name' => $b['name_ar'], 'email' => $email, 'phone' => $b['account_phone'] ?? null, 'password_hash' => Passwords::hash($b['account_password']), 'merchant_id' => $id, 'permissions' => '[]', 'created_at' => $t]);
            return $id;
        });
        Monarch::audit($r, 'merchant.create', 'merchant', $id, ['name' => $b['name_ar']]); Monarch::bustCatalog();
        return response()->json(['id' => $id]);
    }
    public function updateMerchant(Request $r, $id)
    {
        $m = DB::selectOne('SELECT * FROM merchants WHERE id=?', [$id]);
        if (!$m) return $this->nf();
        $b = $r->all(); $set = [];
        foreach (self::M_FIELDS as $k) if (array_key_exists($k, $b)) $set[$k] = $b[$k] === '' ? null : (is_bool($b[$k]) ? (int) $b[$k] : $b[$k]);
        foreach (self::M_JSON as $k) if (array_key_exists($k, $b)) $set[$k] = json_encode($b[$k], JSON_UNESCAPED_UNICODE);
        if (array_key_exists('locality_id', $b) && $b['locality_id'] && !array_key_exists('lat', $b)) { $g = DB::selectOne('SELECT lat,lng FROM geo WHERE id=?', [$b['locality_id']]); if ($g) { $set['lat'] = $g->lat; $set['lng'] = $g->lng; } }
        if (!empty($b['status'])) {
            if (!in_array($b['status'], ['pending', 'active', 'suspended', 'rejected'], true)) return $this->bad();
            $set['status'] = $b['status'];
            if ($b['status'] === 'active' && !$m->approved_at) $set['approved_at'] = Monarch::now();
        }
        if (isset($set['type']) && !in_array($set['type'], ['restaurant', 'cafe', 'store', 'tourism'], true)) return $this->bad();
        if (!$set) return response()->json(['ok' => true]);
        DB::table('merchants')->where('id', $m->id)->update($set);
        if (($b['status'] ?? null) === 'suspended') foreach (DB::table('users')->where('merchant_id', $m->id)->pluck('id') as $uid) Access::destroyUserSessions($uid);
        Monarch::audit($r, !empty($b['status']) ? 'merchant.' . $b['status'] : 'merchant.update', 'merchant', $m->id, ['fields' => array_keys($b), 'reason' => $b['reason'] ?? null]); Monarch::bustCatalog();
        return response()->json(['ok' => true]);
    }
    // merchant documents (commercial register, licence, ID…) — files are private, served only to staff and the owning merchant
    /** All merchant documents (review queue), newest first; ?status=pending|approved|rejected */
    public function documents(Request $r)
    {
        $w = '1=1'; $a = [];
        if (in_array($st = $r->query('status'), ['pending', 'approved', 'rejected'], true)) { $w .= ' AND d.status=?'; $a[] = $st; }
        return response()->json(DB::select("SELECT d.id, d.merchant_id, d.kind, d.original_name, d.status, d.review_note, d.created_at, d.reviewed_at, m.name_ar, m.name_en, m.status merchant_status, u.name reviewer
            FROM merchant_documents d JOIN merchants m ON m.id=d.merchant_id LEFT JOIN users u ON u.id=d.reviewed_by WHERE $w ORDER BY d.status='pending' DESC, d.id DESC LIMIT 500", $a));
    }
    public function updateDocument(Request $r, $id)
    {
        $d = DB::selectOne('SELECT * FROM merchant_documents WHERE id=?', [$id]);
        if (!$d) return $this->nf();
        $st = $r->input('status');
        if (!in_array($st, ['pending', 'approved', 'rejected'], true)) return $this->bad();
        DB::table('merchant_documents')->where('id', $d->id)->update(['status' => $st, 'review_note' => mb_substr((string) $r->input('review_note', ''), 0, 250) ?: null, 'reviewed_by' => $this->me($r)->id, 'reviewed_at' => Monarch::now()]);
        Monarch::audit($r, 'document.' . $st, 'merchant_document', $d->id, ['merchant' => $d->merchant_id]);
        return response()->json(['ok' => true]);
    }
    public function documentFile(Request $r, $id)
    {
        $d = DB::selectOne('SELECT * FROM merchant_documents WHERE id=?', [$id]);
        if (!$d || !is_file(storage_path('app/private/documents/' . basename($d->file)))) return $this->nf();
        Monarch::audit($r, 'document.view', 'merchant_document', $d->id);
        return response()->file(storage_path('app/private/documents/' . basename($d->file)), ['Content-Disposition' => 'inline; filename="' . preg_replace('/[^\w.\-]/', '_', $d->original_name ?: basename($d->file)) . '"']);
    }

    // ───────── Offers ─────────
    private const O_FIELDS = ['merchant_id', 'branch_id', 'title_ar', 'title_en', 'desc_ar', 'desc_en', 'img', 'old_price', 'price', 'starts_at', 'ends_at', 'max_claims', 'featured', 'exclusive', 'popular'];
    public static function validateOffer(array $b, bool $partial = false): ?string
    {
        if (!$partial || array_key_exists('old_price', $b) || array_key_exists('price', $b)) {
            $old = (float) ($b['old_price'] ?? 0); $price = (float) ($b['price'] ?? 0);
            if (!($old > 0) || !($price > 0) || $price >= $old) return 'price_invalid';
        }
        if (!$partial && empty($b['title_ar'])) return 'title_required';
        if ((!$partial || array_key_exists('ends_at', $b)) && !empty($b['starts_at']) && !empty($b['ends_at']) && (float) $b['ends_at'] <= (float) $b['starts_at']) return 'dates_invalid';
        return null;
    }
    public function offers(Request $r)
    {
        $t = Monarch::now(); $where = '1=1'; $a = []; $st = $r->query('status');
        if ($st === 'expired') { $where .= ' AND o.ends_at<=?'; $a[] = $t; }
        elseif ($st === 'live') { $where .= " AND o.status='active' AND o.starts_at<=? AND o.ends_at>?"; array_push($a, $t, $t); }
        elseif ($st === 'featured') $where .= ' AND o.featured=1';
        elseif ($st) { $where .= ' AND o.status=?'; $a[] = $st; }
        if ($v = $r->query('merchant')) { $where .= ' AND o.merchant_id=?'; $a[] = $v; }
        if ($q = $r->query('q')) { $where .= ' AND (o.title_ar LIKE ? OR o.title_en LIKE ? OR o.slug=?)'; array_push($a, $this->like($q), $this->like($q), $q); }
        $rows = DB::select("SELECT o.*, m.name_ar m_ar, m.name_en m_en, m.type,
            (SELECT COUNT(*) FROM claims c WHERE c.offer_id=o.id) claims, (SELECT COUNT(*) FROM transactions x WHERE x.offer_id=o.id) redemptions,
            (SELECT COUNT(*) FROM events e WHERE e.offer_id=o.id AND e.type='offer_view') views
            FROM offers o JOIN merchants m ON m.id=o.merchant_id WHERE $where ORDER BY CASE o.status WHEN 'pending' THEN 0 ELSE 1 END, o.updated_at DESC, o.id DESC LIMIT 500", $a);
        foreach ($rows as $o) { $o->gallery = Monarch::J($o->gallery, []) ?: []; $o->terms_ar = Monarch::J($o->terms_ar, []) ?: []; $o->terms_en = Monarch::J($o->terms_en, []) ?: []; $o->expired = $o->ends_at <= $t; }
        return response()->json($rows);
    }
    public function createOffer(Request $r)
    {
        $b = $r->all();
        if ($e = self::validateOffer($b)) return $this->bad($e);
        if (!DB::table('merchants')->where('id', $b['merchant_id'] ?? 0)->exists()) return $this->bad('merchant_required');
        if (!empty($b['branch_id']) && !DB::table('branches')->where('id', $b['branch_id'])->where('merchant_id', $b['merchant_id'])->exists()) return $this->bad('branch_invalid');
        $mid = (int) $b['merchant_id'];
        $draft = ($b['status'] ?? null) === 'draft';
        $useGrant = trim((string) $r->input('override_reason', '')) !== '' || trim((string) $r->input('idempotency_key', '')) !== '';
        if ($useGrant && !Access::can($this->me($r), 'offers.override_quota')) return response()->json(['error' => 'forbidden', 'need' => 'offers.override_quota'], 403);
        $t = Monarch::now();
        try {
            $id = DB::transaction(function () use ($b, $mid, $draft, $useGrant, $r, $t) {
                if (!$useGrant) {
                    UsageService::assertMonthlyCreationQuota($mid);
                    if (!$draft) {
                        if (Monetization::isEnforced($mid)) UsageService::assertActiveOfferSlot($mid);
                        else UsageService::assertLegacyOfferSlot($mid);
                    }
                }
                $id = DB::table('offers')->insertGetId([
                    'slug' => 'tmp' . $t . random_int(100, 999), 'merchant_id' => $b['merchant_id'], 'branch_id' => $b['branch_id'] ?? null, 'title_ar' => $b['title_ar'], 'title_en' => $b['title_en'] ?? null, 'desc_ar' => $b['desc_ar'] ?? null, 'desc_en' => $b['desc_en'] ?? null,
                    'img' => $b['img'] ?? null, 'gallery' => json_encode($b['gallery'] ?? [], JSON_UNESCAPED_UNICODE), 'old_price' => $this->int($b['old_price']), 'price' => $this->int($b['price']),
                    'terms_ar' => json_encode($b['terms_ar'] ?? [], JSON_UNESCAPED_UNICODE), 'terms_en' => json_encode($b['terms_en'] ?? [], JSON_UNESCAPED_UNICODE),
                    'starts_at' => $this->int($b['starts_at'] ?? null) ?: $t, 'ends_at' => $this->int($b['ends_at'] ?? null) ?: $t + 14 * 86400000, 'max_claims' => $this->int($b['max_claims'] ?? null),
                    'featured' => empty($b['featured']) ? 0 : 1, 'exclusive' => empty($b['exclusive']) ? 0 : 1, 'popular' => empty($b['popular']) ? 0 : 1,
                    'status' => ($b['status'] ?? null) === 'draft' ? 'draft' : 'active', 'created_by' => $this->me($r)->id, 'created_at' => $t, 'updated_at' => $t,
                ]);
                DB::table('offers')->where('id', $id)->update(['slug' => 'm' . $id]);
                if ($useGrant) AdminQuotaGrant::consume($this->me($r)->id, $mid, $id, (string) $r->input('override_reason'), (string) $r->input('idempotency_key'));
                else UsageService::consume($mid, 'offers.monthly.created.limit', 1, 'offer', $id, 'offer.create:' . $id);
                return $id;
            });
        } catch (\RuntimeException $e) {
            if ($e->getMessage() === 'offer_limit') {
                $raw = DB::table('merchants')->where('id', $mid)->value('permissions');
                $perms = is_string($raw) ? (json_decode($raw, true) ?: []) : [];
                return response()->json(['error' => 'offer_limit', 'max' => (int) ($perms['max_offers'] ?? 50) ?: 50], 409);
            }
            if ($e->getMessage() === 'subscription_limit_exceeded') return response()->json(UsageService::limitPayload($mid, 'offers.active.limit'), 409);
            if ($e->getMessage() === 'grant_reused') return response()->json(['error' => 'grant_reused'], 409);
            if ($e->getMessage() === 'override_incomplete') return $this->bad('override_incomplete');
            throw $e;
        }
        Monarch::audit($r, 'offer.create', 'offer', $id, ['title' => $b['title_ar']]); Monarch::bustCatalog();
        return response()->json(['id' => $id, 'slug' => 'm' . $id]);
    }
    public function updateOffer(Request $r, $id)
    {
        $o = DB::selectOne('SELECT * FROM offers WHERE id=?', [$id]);
        if (!$o) return $this->nf();
        $b = $r->all(); $me = $this->me($r);
        $approving = !empty($b['status']) && ($o->status === 'pending' || $b['status'] === 'rejected');
        if ($approving && !Access::can($me, 'offers.approve')) return response()->json(['error' => 'forbidden', 'need' => 'offers.approve'], 403);
        $editing = (bool) array_diff(array_keys($b), ['status', 'reject_reason']);
        if (($editing || (!empty($b['status']) && !$approving)) && !Access::can($me, 'offers.manage')) return response()->json(['error' => 'forbidden', 'need' => 'offers.manage'], 403);
        if ($e = self::validateOffer(array_merge((array) $o, $b), true)) return $this->bad($e);
        $set = [];
        foreach (self::O_FIELDS as $k) if (array_key_exists($k, $b)) $set[$k] = in_array($k, ['featured', 'exclusive', 'popular'], true) ? (empty($b[$k]) ? 0 : 1) : ($b[$k] === '' ? null : $b[$k]);
        foreach (['gallery', 'terms_ar', 'terms_en'] as $k) if (array_key_exists($k, $b)) $set[$k] = json_encode($b[$k] ?: [], JSON_UNESCAPED_UNICODE);
        if (!empty($b['status'])) { if (!in_array($b['status'], ['draft', 'pending', 'active', 'paused', 'rejected'], true)) return $this->bad(); $set['status'] = $b['status']; }
        if (array_key_exists('reject_reason', $b)) $set['reject_reason'] = $b['reject_reason'];
        $set['updated_at'] = Monarch::now();
        $activating = !empty($set['status']) && in_array($set['status'], ['active', 'pending', 'paused'], true) && !in_array($o->status, ['active', 'pending', 'paused'], true);
        $useGrant = trim((string) $r->input('override_reason', '')) !== '' || trim((string) $r->input('idempotency_key', '')) !== '';
        if ($useGrant && !Access::can($me, 'offers.override_quota')) return response()->json(['error' => 'forbidden', 'need' => 'offers.override_quota'], 403);
        try {
            DB::transaction(function () use ($activating, $useGrant, $o, $set, $r, $me, $approving) {
                $approveLive = $approving && ($set['status'] ?? '') === 'active';
                if (!$useGrant) {
                    if ($approveLive) EntitlementService::assertCan((int) $o->merchant_id, 'offers.admin_approve');
                    if ($activating) {
                        $mid = (int) $o->merchant_id;
                        if (Monetization::isEnforced($mid)) UsageService::assertActiveOfferSlot($mid);
                        else UsageService::assertLegacyOfferSlot($mid);
                    }
                }
                DB::table('offers')->where('id', $o->id)->update($set);
                if ($useGrant && ($activating || $approveLive)) AdminQuotaGrant::consume($me->id, (int) $o->merchant_id, (int) $o->id, (string) $r->input('override_reason'), (string) $r->input('idempotency_key'));
            });
        } catch (\RuntimeException $e) {
            if ($e->getMessage() === 'offer_limit') {
                $raw = DB::table('merchants')->where('id', $o->merchant_id)->value('permissions');
                $perms = is_string($raw) ? (json_decode($raw, true) ?: []) : [];
                return response()->json(['error' => 'offer_limit', 'max' => (int) ($perms['max_offers'] ?? 50) ?: 50], 409);
            }
            if ($e->getMessage() === 'subscription_limit_exceeded') return response()->json(UsageService::limitPayload((int) $o->merchant_id, 'offers.active.limit'), 409);
            if ($e->getMessage() === 'grant_reused') return response()->json(['error' => 'grant_reused'], 409);
            if ($e->getMessage() === 'override_incomplete') return $this->bad('override_incomplete');
            throw $e;
        }
        Monarch::audit($r, !empty($b['status']) ? 'offer.' . ($b['status'] === 'active' && $o->status === 'pending' ? 'approve' : $b['status']) : 'offer.update', 'offer', $o->id, ['fields' => array_keys($b)]); Monarch::bustCatalog();
        return response()->json(['ok' => true]);
    }
    public function deleteOffer(Request $r, $id)
    {
        $o = DB::selectOne('SELECT * FROM offers WHERE id=?', [$id]);
        if (!$o) return $this->nf();
        // financial history is never destroyed: offers with redeemed coupons are paused instead of deleted
        if (DB::table('transactions')->where('offer_id', $o->id)->exists()) return response()->json(['error' => 'has_transactions'], 409);
        DB::table('offers')->where('id', $o->id)->delete();
        Monarch::audit($r, 'offer.delete', 'offer', $o->id, ['title' => $o->title_ar]); Monarch::bustCatalog();
        return response()->json(['ok' => true]);
    }
    public function beneficiaries($id)
    {
        return response()->json(DB::select('SELECT c.code, c.status, c.created_at, c.redeemed_at, u.id uid, u.name, u.phone FROM claims c LEFT JOIN users u ON u.id=c.user_id WHERE c.offer_id=? ORDER BY c.created_at DESC LIMIT 500', [$id]));
    }

    // ───────── Coupons (search & cancellation) ─────────
    public function claims(Request $r)
    {
        [$limit, $offset] = $this->page($r); $where = '1=1'; $a = [];
        if ($q = $r->query('q')) { $where .= ' AND (c.code LIKE ? OR u.phone LIKE ? OR u.name LIKE ?)'; array_push($a, $this->like(strtoupper($q)), $this->like($q), $this->like($q)); }
        if ($st = $r->query('status')) { $where .= ' AND c.status=?'; $a[] = $st; }
        if ($m = $r->query('merchant')) { $where .= ' AND c.merchant_id=?'; $a[] = (int) $m; }
        $total = Monarch::c("SELECT COUNT(*) FROM claims c LEFT JOIN users u ON u.id=c.user_id WHERE $where", $a);
        $rows = DB::select("SELECT c.id, c.code, c.status, c.created_at, c.redeemed_at, c.cancel_reason, o.title_ar, o.title_en, o.price, o.old_price, m.name_ar m_ar, m.name_en m_en, u.id uid, u.name, u.phone, b.name_ar branch, t.commission
            FROM claims c JOIN offers o ON o.id=c.offer_id JOIN merchants m ON m.id=c.merchant_id LEFT JOIN users u ON u.id=c.user_id LEFT JOIN branches b ON b.id=c.branch_id LEFT JOIN transactions t ON t.claim_id=c.id
            WHERE $where ORDER BY c.id DESC LIMIT ? OFFSET ?", [...$a, $limit, $offset]);
        return response()->json(['total' => $total, 'rows' => $rows]);
    }
    public function cancelClaim(Request $r, $id)
    {
        $reason = mb_substr(trim((string) $r->input('reason', '')), 0, 200);
        if ($reason === '') return $this->bad('reason_required');
        $n = DB::table('claims')->where('id', $id)->where('status', 'claimed')->update(['status' => 'cancelled', 'cancel_reason' => $reason, 'cancelled_at' => Monarch::now(), 'cancelled_by' => $this->me($r)->id]);
        if ($n !== 1) return $this->bad('invalid_status', 409); // redeemed coupons are financial records and cannot be cancelled
        Monarch::audit($r, 'claim.cancel', 'claim', $id, ['reason' => $reason]); Monarch::bustAvailability();
        return response()->json(['ok' => true]);
    }

    // ───────── Sections & categories ─────────
    public function categories()
    {
        $counts = []; $subCounts = [];
        foreach (DB::select("SELECT CONCAT(type,':',category) k, COUNT(*) c FROM merchants GROUP BY k") as $x) $counts[$x->k] = (int) $x->c;
        foreach (DB::select("SELECT CONCAT(type,':',sub) k, COUNT(*) c FROM merchants WHERE sub IS NOT NULL GROUP BY k") as $x) $subCounts[$x->k] = (int) $x->c;
        return response()->json(['sections' => DB::select('SELECT * FROM sections ORDER BY sort'),
            'categories' => array_map(function ($c) use ($counts, $subCounts) { $c->merchants = ($c->parent_id ? $subCounts : $counts)[(Monarch::SECTION_TYPE[$c->section] ?? $c->section) . ':' . $c->key] ?? 0; return $c; }, DB::select('SELECT * FROM categories ORDER BY sort, id'))]);
    }
    public function updateSections(Request $r)
    {
        DB::transaction(function () use ($r) {
            foreach ((array) $r->input('sections', []) as $i => $s) DB::update('UPDATE sections SET sort=?, visible=?, ar=COALESCE(?,ar), en=COALESCE(?,en) WHERE `key`=?', [$s['sort'] ?? $i, empty($s['visible']) ? 0 : 1, ($s['ar'] ?? null) ?: null, ($s['en'] ?? null) ?: null, $s['key'] ?? '']);
        });
        $this->changed($r, 'sections', null, $r->input('sections'));
        return response()->json(['ok' => true]);
    }
    public function createCategory(Request $r)
    {
        $b = $r->all();
        if (empty($b['section']) || empty($b['ar']) || empty($b['en']) || !DB::table('sections')->where('key', $b['section'])->exists()) return $this->bad();
        $key = str_replace('-', '', $this->slugify($b['key'] ?? $b['en']));
        $pid = !empty($b['parent_id']) ? (int) $b['parent_id'] : null;
        if (DB::selectOne('SELECT 1 x FROM categories WHERE section=? AND `key`=?', [$b['section'], $key])) return $this->bad('exists', 409);
        $sort = Monarch::c('SELECT COALESCE(MAX(sort),0)+1 FROM categories WHERE section=? AND parent_id <=> ?', [$b['section'], $pid]);
        $id = DB::table('categories')->insertGetId(['section' => $b['section'], 'parent_id' => $pid, 'key' => $key, 'ar' => $b['ar'], 'en' => $b['en'], 'img' => $b['img'] ?? null, 'sort' => $sort, 'visible' => 1]);
        Monarch::audit($r, 'category.create', 'category', $id, $b); Monarch::bustCatalog();
        return response()->json(['id' => $id]);
    }
    public function updateCategory(Request $r, $id)
    {
        $b = $r->all(); $set = [];
        foreach (['ar', 'en', 'img', 'sort', 'visible', 'parent_id'] as $k) if (array_key_exists($k, $b)) $set[$k] = $k === 'visible' ? (empty($b[$k]) ? 0 : 1) : $b[$k];
        if ($set) DB::table('categories')->where('id', $id)->update($set);
        $this->changed($r, 'category', $id, $b);
        return response()->json(['ok' => true]);
    }
    public function deleteCategory(Request $r, $id)
    {
        $c = DB::selectOne('SELECT * FROM categories WHERE id=?', [$id]);
        if (!$c) return $this->nf();
        $col = $c->parent_id ? 'sub' : 'category';
        $used = Monarch::c("SELECT COUNT(*) FROM merchants WHERE type=? AND $col=?", [Monarch::SECTION_TYPE[$c->section] ?? $c->section, $c->key]);
        if ($used) return response()->json(['error' => 'in_use', 'merchants' => $used], 409);
        DB::table('categories')->where('id', $c->id)->delete();
        Monarch::audit($r, 'category.delete', 'category', $c->id, ['key' => $c->key]); Monarch::bustCatalog();
        return response()->json(['ok' => true]);
    }

    // ───────── Geography ─────────
    public function geo(Request $r)
    {
        $parent = $r->query('parent') ? (int) $r->query('parent') : null;
        $rows = Monarch::geoAll()['rows'];
        $kids = array_values(array_filter($rows, fn ($g) => ($g->parent_id ?: null) === $parent));
        usort($kids, fn ($a, $b) => ($a->sort <=> $b->sort) ?: ($a->id <=> $b->id));
        $parentOf = []; foreach ($rows as $g) $parentOf[$g->id] = $g->parent_id;
        $roll = function ($list) use ($parentOf) { $acc = []; foreach ($list as $x) { $l = $x->l; $g = 0; while ($l && $g++ < 10) { $acc[$l] = ($acc[$l] ?? 0) + $x->n; $l = $parentOf[$l] ?? null; } } return $acc; };
        $U = $roll(DB::select("SELECT locality_id l, COUNT(*) n FROM users WHERE role='customer' AND locality_id IS NOT NULL GROUP BY locality_id"));
        $M = $roll(DB::select('SELECT locality_id l, COUNT(*) n FROM merchants WHERE locality_id IS NOT NULL GROUP BY locality_id'));
        $childCount = []; foreach ($rows as $g) if ($g->parent_id) $childCount[$g->parent_id] = ($childCount[$g->parent_id] ?? 0) + 1;
        $totals = []; foreach (Monarch::LEVELS as $l) $totals[$l] = count(array_filter($rows, fn ($g) => $g->level === $l));
        return response()->json(['path' => $parent ? Monarch::geoPath($parent) : [], 'items' => array_map(fn ($g) => array_merge((array) $g, ['users' => $U[$g->id] ?? 0, 'merchants' => $M[$g->id] ?? 0, 'children' => $childCount[$g->id] ?? 0]), $kids), 'totals' => $totals]);
    }
    public function geoSearch(Request $r)
    {
        $q = trim((string) $r->query('q', ''));
        if ($q === '') return response()->json([]);
        $n = Monarch::geoNorm($q); $out = [];
        foreach (Monarch::geoAll()['rows'] as $g) {
            $hit = str_contains($g->ar, $q) || str_contains(mb_strtolower($g->en), mb_strtolower($q)) || ($n !== '' && (str_contains(Monarch::geoNorm($g->ar), $n) || str_contains(Monarch::geoNorm($g->en), $n) || str_contains(Monarch::geoNorm($g->alt), $n)));
            if ($hit) { $out[] = array_merge((array) $g, ['path' => Monarch::pathLabel($g->id), 'pathEn' => Monarch::pathLabel($g->id, 'en')]); if (count($out) >= 40) break; }
        }
        return response()->json($out);
    }
    public function geoMerchants($id)
    {
        $ids = Monarch::geoDescendants($id); $set = array_flip($ids);
        $rows = DB::select('SELECT id, name_ar, name_en, type, status, locality_id, operating_areas FROM merchants');
        $out = [];
        foreach ($rows as $m) {
            $areas = Monarch::J($m->operating_areas, []) ?: [];
            $hit = ($m->locality_id && isset($set[$m->locality_id]));
            if (!$hit) foreach ((array) $areas as $a) if (isset($set[(int) $a])) { $hit = true; break; }
            if ($hit) { unset($m->operating_areas); $out[] = $m; }
        }
        return response()->json($out);
    }
    public function createGeo(Request $r)
    {
        $b = $r->all();
        $parent = !empty($b['parent_id']) ? DB::selectOne('SELECT * FROM geo WHERE id=?', [$b['parent_id']]) : null;
        $level = $parent ? (Monarch::LEVELS[array_search($parent->level, Monarch::LEVELS, true) + 1] ?? null) : 'governorate';
        if (!$level || empty($b['ar']) || empty($b['en'])) return $this->bad();
        $sort = Monarch::c('SELECT COALESCE(MAX(sort),0)+1 FROM geo WHERE parent_id <=> ?', [$parent->id ?? null]);
        $id = DB::table('geo')->insertGetId(['parent_id' => $parent->id ?? null, 'level' => $level, 'ar' => $b['ar'], 'en' => $b['en'], 'slug' => $level === 'governorate' ? $this->slugify($b['en']) : null,
            'lat' => $b['lat'] ?? ($parent->lat ?? null), 'lng' => $b['lng'] ?? ($parent->lng ?? null), 'alt' => $b['alt'] ?? null, 'active' => 1, 'sort' => $sort]);
        Monarch::invalidateGeo(); Monarch::audit($r, 'geo.create', 'geo', $id, ['level' => $level, 'ar' => $b['ar'], 'parent' => $parent->ar ?? null]); Monarch::bustCatalog();
        return response()->json(['id' => $id, 'level' => $level]);
    }
    public function updateGeo(Request $r, $id)
    {
        $b = $r->all(); $set = [];
        foreach (['ar', 'en', 'lat', 'lng', 'sort', 'alt'] as $k) if (array_key_exists($k, $b)) $set[$k] = $b[$k];
        if (array_key_exists('active', $b)) $set['active'] = empty($b['active']) ? 0 : 1;
        if ($set) DB::table('geo')->where('id', $id)->update($set);
        Monarch::invalidateGeo(); $this->changed($r, 'geo', $id, $b);
        return response()->json(['ok' => true]);
    }
    public function deleteGeo(Request $r, $id)
    {
        $ids = $this->inList(Monarch::geoDescendants($id));
        $m = Monarch::c("SELECT COUNT(*) FROM merchants WHERE locality_id IN ($ids)"); $u = Monarch::c("SELECT COUNT(*) FROM users WHERE locality_id IN ($ids)");
        if (($m || $u) && !$r->query('force')) return response()->json(['error' => 'in_use', 'merchants' => $m, 'users' => $u], 409);
        if ($m) return response()->json(['error' => 'has_merchants', 'merchants' => $m], 409);
        $g = DB::selectOne('SELECT * FROM geo WHERE id=?', [$id]);
        DB::table('geo')->where('id', $id)->delete();
        Monarch::invalidateGeo(); Monarch::audit($r, 'geo.delete', 'geo', $id, ['ar' => $g->ar ?? null, 'descendants' => count(explode(',', $ids)) - 1]); Monarch::bustCatalog();
        return response()->json(['ok' => true]);
    }

    // ───────── Banners ─────────
    private const B_FIELDS = ['title_ar', 'title_en', 'sub_ar', 'sub_en', 'media', 'media_type', 'placement', 'link_type', 'link_value', 'geo_id', 'section', 'starts_at', 'ends_at', 'sort', 'active'];
    public function banners()
    {
        return response()->json(array_map(function ($b) { $b->geo = $b->geo_id ? Monarch::pathLabel($b->geo_id) : null; return $b; },
            DB::select("SELECT b.*, (SELECT COUNT(*) FROM events e WHERE e.banner_id=b.id AND e.type='banner_imp') impressions, (SELECT COUNT(*) FROM events e WHERE e.banner_id=b.id AND e.type='banner_click') clicks FROM banners b ORDER BY sort, id")));
    }
    public function createBanner(Request $r)
    {
        $b = $r->all();
        if (empty($b['title_ar']) || empty($b['media'])) return $this->bad();
        $row = ['created_at' => Monarch::now()];
        foreach (self::B_FIELDS as $k) $row[$k] = $k === 'active' ? ((array_key_exists('active', $b) && $b['active'] === false) ? 0 : 1) : ($b[$k] ?? null);
        $row['sort'] ??= 0; $row['media_type'] ??= 'image'; $row['placement'] ??= 'home';
        $id = DB::table('banners')->insertGetId($row);
        Monarch::audit($r, 'banner.create', 'banner', $id, ['title' => $b['title_ar']]); Monarch::bustCatalog();
        return response()->json(['id' => $id]);
    }
    public function updateBanner(Request $r, $id)
    {
        $b = $r->all(); $set = [];
        foreach (self::B_FIELDS as $k) if (array_key_exists($k, $b)) $set[$k] = $k === 'active' ? (empty($b[$k]) ? 0 : 1) : ($b[$k] === '' ? null : $b[$k]);
        if ($set) DB::table('banners')->where('id', $id)->update($set);
        $this->changed($r, 'banner', $id, $b);
        return response()->json(['ok' => true]);
    }
    public function deleteBanner(Request $r, $id)
    {
        DB::table('banners')->where('id', $id)->delete();
        Monarch::audit($r, 'banner.delete', 'banner', $id); Monarch::bustCatalog();
        return response()->json(['ok' => true]);
    }

    // ───────── Finance ─────────
    public function finance(Request $r)
    {
        $k = Monarch::adminKpis(); $fin = Monarch::merchantFinance();
        $sum = fn ($col, $from) => Monarch::c("SELECT CAST(COALESCE(SUM($col),0) AS SIGNED) FROM transactions WHERE created_at>=?", [$from]);
        $ds = Monarch::dayStart(); $ms = Monarch::monthStart();
        $expTotal = Monarch::c('SELECT CAST(COALESCE(SUM(amount),0) AS SIGNED) FROM expenses');
        $expMonth = Monarch::c('SELECT CAST(COALESCE(SUM(amount),0) AS SIGNED) FROM expenses WHERE spent_on>=?', [date('Y-m-01', intdiv($ms, 1000) + 3 * 3600)]);
        return response()->json(['totals' => ['revenue' => $k['revenue'], 'commission' => $k['profit'], 'net' => $k['revenue'] - $k['profit'], 'paid' => array_sum(array_map(fn ($x) => $x->paid, $fin)), 'due' => array_sum(array_map(fn ($x) => max(0, $x->due), $fin)),
                'todayRevenue' => $sum('gross', $ds), 'todayCommission' => $sum('commission', $ds), 'monthRevenue' => $sum('gross', $ms), 'monthCommission' => $sum('commission', $ms), 'transactions' => $k['redemptions'],
                'expenses' => $expTotal, 'monthExpenses' => $expMonth, 'netProfit' => $k['profit'] - $expTotal, 'monthNetProfit' => $sum('commission', $ms) - $expMonth],
            'series' => Monarch::series($r->query('period', 'daily')), 'merchants' => $fin,
            'payouts' => DB::select('SELECT p.*, m.name_ar, m.name_en, u.name by_name FROM payouts p JOIN merchants m ON m.id=p.merchant_id LEFT JOIN users u ON u.id=p.created_by ORDER BY p.id DESC LIMIT 100')]);
    }
    public function ledger(Request $r) { [$l, $o] = $this->page($r); return response()->json(Monarch::ledger($r->query('merchant') ? (int) $r->query('merchant') : null, $l, $o)); }
    public function payout(Request $r)
    {
        $amt = $this->int($r->input('amount'));
        if (!DB::table('merchants')->where('id', (int) $r->input('merchant_id'))->exists() || !($amt > 0)) return $this->bad();
        $id = DB::table('payouts')->insertGetId(['merchant_id' => (int) $r->input('merchant_id'), 'amount' => $amt, 'direction' => $r->input('direction') === 'platform_to_merchant' ? 'platform_to_merchant' : 'merchant_to_platform',
            'method' => $r->input('method') ?: 'cash', 'reference' => $r->input('reference') ?: null, 'note' => $r->input('note') ?: null, 'created_by' => $this->me($r)->id, 'created_at' => Monarch::now()]);
        Monarch::audit($r, 'finance.payout', 'payout', $id, ['merchant' => $r->input('merchant_id'), 'amount' => $amt]);
        return response()->json(['id' => $id]);
    }
    // operating expenses → net profit (commission − expenses)
    public function expenses(Request $r)
    {
        $from = $r->query('from'); $to = $r->query('to'); $where = '1=1'; $a = [];
        if ($from) { $where .= ' AND spent_on>=?'; $a[] = $from; }
        if ($to) { $where .= ' AND spent_on<=?'; $a[] = $to; }
        return response()->json(['rows' => DB::select("SELECT e.*, u.name by_name FROM expenses e LEFT JOIN users u ON u.id=e.created_by WHERE $where ORDER BY spent_on DESC, id DESC LIMIT 500", $a),
            'byCategory' => DB::select("SELECT category, CAST(SUM(amount) AS SIGNED) total, COUNT(*) n FROM expenses WHERE $where GROUP BY category ORDER BY total DESC", $a)]);
    }
    public function createExpense(Request $r)
    {
        $amt = $this->int($r->input('amount')); $cat = mb_substr(trim((string) $r->input('category', '')), 0, 40); $day = (string) $r->input('spent_on', '');
        if (!($amt > 0) || $cat === '' || !preg_match('/^\d{4}-\d{2}-\d{2}$/', $day)) return $this->bad();
        $id = DB::table('expenses')->insertGetId(['category' => $cat, 'description' => mb_substr((string) $r->input('description', ''), 0, 250) ?: null, 'amount' => $amt, 'spent_on' => $day, 'reference' => $r->input('reference') ?: null, 'created_by' => $this->me($r)->id, 'created_at' => Monarch::now()]);
        Monarch::audit($r, 'finance.expense', 'expense', $id, ['category' => $cat, 'amount' => $amt]);
        return response()->json(['id' => $id]);
    }
    public function deleteExpense(Request $r, $id)
    {
        $e = DB::selectOne('SELECT * FROM expenses WHERE id=?', [$id]);
        if (!$e) return $this->nf();
        DB::table('expenses')->where('id', $id)->delete();
        Monarch::audit($r, 'finance.expense.delete', 'expense', $id, ['category' => $e->category, 'amount' => $e->amount]);
        return response()->json(['ok' => true]);
    }
    /** Periodic profit & loss: revenue, commission, expenses, net profit per month (last 12). */
    public function profit()
    {
        $keys = Monarch::bucketKeys('monthly');
        $fromDt = new \DateTimeImmutable($keys[0] . '-01T00:00:00', new \DateTimeZone('+03:00'));
        $toDt = (new \DateTimeImmutable($keys[count($keys) - 1] . '-01T00:00:00', new \DateTimeZone('+03:00')))->modify('+1 month');
        $bk = Monarch::bucketExpr('created_at', 'monthly');
        $tx = [];
        foreach (DB::select("SELECT $bk k, COUNT(*) n, CAST(COALESCE(SUM(gross),0) AS SIGNED) gross, CAST(COALESCE(SUM(commission),0) AS SIGNED) commission FROM transactions WHERE created_at>=? AND created_at<? GROUP BY k", [$fromDt->getTimestamp() * 1000, $toDt->getTimestamp() * 1000]) as $r) $tx[$r->k] = $r;
        $ex = [];
        foreach (DB::select('SELECT DATE_FORMAT(spent_on, "%Y-%m") k, CAST(COALESCE(SUM(amount),0) AS SIGNED) expenses FROM expenses WHERE spent_on>=? AND spent_on<? GROUP BY k', [$fromDt->format('Y-m-d'), $toDt->format('Y-m-d')]) as $r) $ex[$r->k] = (int) $r->expenses;
        $rows = [];
        foreach ($keys as $k) {
            $n = (int) ($tx[$k]->n ?? 0);
            $gross = (int) ($tx[$k]->gross ?? 0);
            $commission = (int) ($tx[$k]->commission ?? 0);
            $expenses = $ex[$k] ?? 0;
            $rows[] = ['k' => $k, 'redemptions' => $n, 'revenue' => $gross, 'commission' => $commission, 'expenses' => $expenses, 'net' => $commission - $expenses];
        }
        return response()->json(array_reverse($rows));
    }

    // ───────── Notifications ─────────
    public function notifications()
    {
        return response()->json(array_map(function ($n) { $n->target_label = $n->target_type === 'geo' && $n->target_value ? Monarch::pathLabel((int) $n->target_value) : $n->target_value; return $n; },
            DB::select('SELECT n.*, u.name by_name, (SELECT COUNT(*) FROM notification_reads r WHERE r.notification_id=n.id AND r.read_at IS NOT NULL) `reads` FROM notifications n LEFT JOIN users u ON u.id=n.sent_by ORDER BY n.id DESC LIMIT 100')));
    }
    public static function sendNotification(Request $r, array $b): array
    {
        $tt = $b['target_type'] ?? 'all';
        $targetValue = ($b['target_value'] ?? null) === null ? null : (string) $b['target_value'];
        $ids = PushService::audience($tt, $targetValue);
        $offer = !empty($b['offer']) ? DB::selectOne('SELECT id FROM offers WHERE id=? OR slug=?', [is_numeric($b['offer']) ? (int) $b['offer'] : 0, (string) $b['offer']]) : null;
        $recipients = $ids !== null ? count($ids) : (int) Monarch::c("SELECT COUNT(*) FROM users WHERE role='customer' AND status='active'");
        $now = Monarch::now();
        $pushEnabled = PushService::enabled();
        $id = DB::transaction(function () use ($b, $tt, $targetValue, $ids, $offer, $recipients, $r, $now, $pushEnabled) {
            $id = DB::table('notifications')->insertGetId(['title_ar' => $b['title_ar'], 'title_en' => $b['title_en'] ?? null, 'body_ar' => $b['body_ar'], 'body_en' => $b['body_en'] ?? null, 'kind' => $b['kind'] ?? 'marketing', 'target_type' => $tt,
                'target_value' => $targetValue, 'offer_id' => $offer->id ?? null, 'sent_by' => $r->attributes->get('user')->id, 'recipients' => $recipients, 'created_at' => $now]);
            if ($ids) foreach (array_chunk($ids, 500) as $chunk) DB::table('notification_reads')->insertOrIgnore(array_map(fn ($u) => ['notification_id' => $id, 'user_id' => $u, 'read_at' => null], $chunk));
            if ($pushEnabled) DB::table('notification_outbox')->insert(['notification_id' => $id, 'created_at' => $now, 'dispatched_at' => null]);
            return $id;
        });
        $push = 'disabled';
        if ($pushEnabled) {
            try {
                PushService::enqueue($id, $ids);
                DB::table('notification_outbox')->where('notification_id', $id)->update(['dispatched_at' => Monarch::now()]);
                $push = config('queue.default') === 'sync' && $recipients > 0 ? 'queued_sync' : 'queued';
            } catch (\Throwable) {
                $push = 'queued_pending';
            }
        }
        Monarch::audit($r, 'notification.send', 'notification', $id, ['target' => $tt, 'value' => $b['target_value'] ?? null, 'recipients' => $recipients, 'push' => $push]);
        return ['id' => $id, 'recipients' => $recipients, 'push' => $push];
    }
    public function sendNotif(Request $r)
    {
        if (!$r->input('title_ar') || !$r->input('body_ar')) return $this->bad();
        return response()->json(self::sendNotification($r, $r->all()));
    }

    // ───────── Support ─────────
    public function tickets(Request $r)
    {
        $where = "t.channel='admin'"; $a = [];
        if ($v = $r->query('status')) { $where .= ' AND t.status=?'; $a[] = $v; }
        if ($v = $r->query('kind')) { $where .= ' AND t.kind=?'; $a[] = $v; }
        return response()->json(DB::select("SELECT t.*, u.name from_name, u.role from_role, m.name_ar m_ar, m.name_en m_en, (SELECT COUNT(*) FROM ticket_messages x WHERE x.ticket_id=t.id) msgs FROM tickets t LEFT JOIN users u ON u.id=t.from_user_id LEFT JOIN merchants m ON m.id=t.merchant_id WHERE $where ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'pending' THEN 1 ELSE 2 END, t.updated_at DESC LIMIT 300", $a));
    }
    public function ticket($id)
    {
        $t = DB::selectOne("SELECT t.*, u.name from_name, u.phone from_phone, u.role from_role, m.name_ar m_ar FROM tickets t LEFT JOIN users u ON u.id=t.from_user_id LEFT JOIN merchants m ON m.id=t.merchant_id WHERE t.id=? AND t.channel='admin'", [$id]);
        if (!$t) return $this->nf();
        return response()->json(['ticket' => $t, 'messages' => DB::select('SELECT x.*, u.name FROM ticket_messages x LEFT JOIN users u ON u.id=x.user_id WHERE ticket_id=? ORDER BY x.id', [$t->id])]);
    }
    public function ticketMessage(Request $r, $id)
    {
        $body = trim((string) $r->input('body', ''));
        if ($body === '') return $this->bad('empty');
        if (!DB::table('tickets')->where('id', $id)->where('channel', 'admin')->exists()) return $this->nf();
        DB::table('ticket_messages')->insert(['ticket_id' => $id, 'user_id' => $this->me($r)->id, 'author_role' => 'admin', 'body' => mb_substr($body, 0, 4000), 'created_at' => Monarch::now()]);
        DB::table('tickets')->where('id', $id)->update(['status' => 'pending', 'updated_at' => Monarch::now()]);
        Monarch::audit($r, 'ticket.reply', 'ticket', $id);
        return response()->json(['ok' => true]);
    }
    public function updateTicket(Request $r, $id)
    {
        $st = $r->input('status');
        if (!in_array($st, ['open', 'pending', 'closed'], true)) return $this->bad();
        DB::table('tickets')->where('id', $id)->update(['status' => $st, 'updated_at' => Monarch::now()]);
        Monarch::audit($r, 'ticket.' . $st, 'ticket', $id);
        return response()->json(['ok' => true]);
    }
    public function reviews() { return response()->json(DB::select('SELECT r.*, u.name uname, m.name_ar m_ar, m.name_en m_en FROM reviews r LEFT JOIN users u ON u.id=r.user_id JOIN merchants m ON m.id=r.merchant_id ORDER BY r.id DESC LIMIT 200')); }
    public function updateReview(Request $r, $id)
    {
        DB::table('reviews')->where('id', $id)->update(['hidden' => $r->input('hidden') ? 1 : 0]);
        $this->changed($r, 'review', $id, $r->all());
        return response()->json(['ok' => true]);
    }

    // ───────── Staff & permissions ─────────
    public function staff()
    {
        return response()->json(['permissions' => Access::PERMISSIONS, 'presets' => Access::ROLE_PRESETS, 'staff' => array_map(function ($u) { $u->permissions = $u->role === 'super_admin' ? Access::PERMISSIONS : (Monarch::J($u->permissions, []) ?: []); return $u; },
            DB::select("SELECT id, role, name, email, phone, status, is_owner, permissions, created_at, last_seen_at FROM users WHERE role IN ('super_admin','admin') ORDER BY is_owner DESC, id"))]);
    }
    private function capPerms($actor, $perms): array
    {
        return array_values(array_filter((array) ($perms ?: []), fn ($p) => in_array($p, Access::PERMISSIONS, true) && ($actor->role === 'super_admin' || in_array($p, $actor->perms, true))));
    }
    public function createStaff(Request $r)
    {
        $b = $r->all(); $me = $this->me($r);
        if (empty($b['name']) || empty($b['email']) || empty($b['password']) || mb_strlen((string) $b['password']) < 8 || !filter_var($b['email'], FILTER_VALIDATE_EMAIL)) return $this->bad();
        $email = mb_strtolower($b['email']);
        if (DB::table('users')->where('email', $email)->exists()) return $this->bad('email_exists', 409);
        $role = ($b['role'] ?? '') === 'super_admin' && $me->is_owner ? 'super_admin' : 'admin';
        $perms = $this->capPerms($me, $b['permissions'] ?? (Access::ROLE_PRESETS[$b['preset'] ?? ''] ?? []));
        $id = DB::table('users')->insertGetId(['role' => $role, 'name' => $b['name'], 'email' => $email, 'phone' => $b['phone'] ?? null, 'password_hash' => Passwords::hash($b['password']), 'permissions' => json_encode($perms), 'created_at' => Monarch::now()]);
        Monarch::audit($r, 'staff.create', 'user', $id, ['email' => $email, 'role' => $role, 'permissions' => $perms]);
        return response()->json(['id' => $id]);
    }
    public function updateStaff(Request $r, $id)
    {
        $me = $this->me($r);
        $u = DB::selectOne("SELECT * FROM users WHERE id=? AND role IN ('super_admin','admin')", [$id]);
        if (!$u) return $this->nf();
        if ($u->is_owner && $me->id !== $u->id) return $this->bad('owner_protected', 403);
        if ($u->role === 'super_admin' && !$me->is_owner && $me->id !== $u->id) return $this->bad('owner_only', 403);
        $b = $r->all(); $set = [];
        // B1: the owner's status, role and permissions are immutable — reject explicitly
        if ($u->is_owner && (array_key_exists('status', $b) || array_key_exists('role', $b) || array_key_exists('permissions', $b))) return $this->bad('owner_protected', 403);
        if (!empty($b['name'])) $set['name'] = $b['name'];
        if (array_key_exists('phone', $b)) $set['phone'] = $b['phone'] ?: null;
        if (!empty($b['password'])) { if (mb_strlen((string) $b['password']) < 8) return $this->bad('weak_password'); $set['password_hash'] = Passwords::hash($b['password']); }
        if (!$u->is_owner) {
            if (!empty($b['permissions'])) $set['permissions'] = json_encode($this->capPerms($me, $b['permissions']));
            if (!empty($b['status']) && in_array($b['status'], ['active', 'disabled'], true)) { if ($u->id === $me->id) return $this->bad('cannot_disable_self'); $set['status'] = $b['status']; }
            if (!empty($b['role']) && $me->is_owner && in_array($b['role'], ['admin', 'super_admin'], true)) $set['role'] = $b['role'];
        }
        if ($set) DB::table('users')->where('id', $u->id)->update($set);
        if (($b['status'] ?? null) === 'disabled' && !$u->is_owner) Access::destroyUserSessions($u->id);
        elseif (!empty($b['password'])) Access::destroyUserSessions($u->id, $u->id === $me->id ? $r->attributes->get('token') : null);
        Monarch::audit($r, 'staff.update', 'user', $u->id, ['fields' => array_values(array_filter(array_keys($b), fn ($k) => $k !== 'password')), 'permissions' => !empty($b['permissions']) ? $this->capPerms($me, $b['permissions']) : null]);
        return response()->json(['ok' => true]);
    }
    public function deleteStaff(Request $r, $id)
    {
        $me = $this->me($r);
        $u = DB::selectOne("SELECT * FROM users WHERE id=? AND role IN ('super_admin','admin')", [$id]);
        if (!$u) return $this->nf();
        if ($u->is_owner) return $this->bad('owner_protected', 403);
        if ($u->id === $me->id) return $this->bad('cannot_delete_self');
        if ($u->role === 'super_admin' && !$me->is_owner) return $this->bad('owner_only', 403);
        Access::destroyUserSessions($u->id);
        DB::table('users')->where('id', $u->id)->delete();
        Monarch::audit($r, 'staff.delete', 'user', $u->id, ['email' => $u->email]);
        return response()->json(['ok' => true]);
    }

    // ───────── Audit & logins ─────────
    public function audit(Request $r)
    {
        [$limit, $offset] = $this->page($r); $where = '1=1'; $a = [];
        if ($v = $r->query('user')) { $where .= ' AND a.user_id=?'; $a[] = $v; }
        if ($q = $r->query('q')) { $where .= ' AND (a.action LIKE ? OR a.entity LIKE ?)'; array_push($a, $this->like($q), $this->like($q)); }
        return response()->json(DB::select("SELECT a.*, u.name, u.email, u.role FROM audit_log a LEFT JOIN users u ON u.id=a.user_id WHERE $where ORDER BY a.id DESC LIMIT ? OFFSET ?", [...$a, $limit, $offset]));
    }
    public function logins(Request $r)
    {
        [$limit, $offset] = $this->page($r);
        return response()->json(DB::select('SELECT l.*, u.name, u.role FROM login_log l LEFT JOIN users u ON u.id=l.user_id ORDER BY l.id DESC LIMIT ? OFFSET ?', [$limit, $offset]));
    }

    // ───────── Settings, content pages & backup ─────────
    public function settings() { $s = Monarch::getSetting('general', []); return response()->json($s ?: Monarch::obj()); }
    public function updateSettings(Request $r)
    {
        $cur = Monarch::getSetting('general', []) ?: []; $b = $r->all(); $next = $cur;
        foreach (['appName', 'supportPhone', 'supportEmail', 'currency'] as $k) if (array_key_exists($k, $b)) $next[$k] = mb_substr((string) $b[$k], 0, 120);
        foreach (['defaultCommission', 'nearbyRadiusKm'] as $k) if (array_key_exists($k, $b)) $next[$k] = max(0, (float) $b[$k]);
        foreach (['maintenance', 'allowRegistration', 'otpEnabled'] as $k) if (array_key_exists($k, $b)) $next[$k] = (bool) $b[$k];
        Monarch::setSetting('general', $next); $this->changed($r, 'settings', 'general', $b);
        return response()->json($next ?: Monarch::obj());
    }
    public const PAGE_KEYS = ['terms', 'privacy', 'about', 'faq', 'merchant_terms'];
    public function pages() { return response()->json(Monarch::getSetting('pages', []) ?: Monarch::obj()); }
    public function updatePage(Request $r, string $key)
    {
        if (!in_array($key, self::PAGE_KEYS, true)) return $this->nf();
        $pages = Monarch::getSetting('pages', []) ?: [];
        $pages[$key] = ['ar' => mb_substr((string) $r->input('ar', ''), 0, 60000), 'en' => mb_substr((string) $r->input('en', ''), 0, 60000), 'updated_at' => Monarch::now()];
        Monarch::setSetting('pages', $pages); Monarch::audit($r, 'page.update', 'page', $key);
        return response()->json(['ok' => true]);
    }
    public function backups() { return response()->json(BackupService::list()); }
    public function createBackup(Request $r)
    {
        $f = BackupService::create();
        Monarch::audit($r, 'backup.create', 'backup', $f);
        return response()->json(['file' => $f]);
    }
    public function downloadBackup(Request $r, string $file)
    {
        $p = BackupService::path($file);
        if (!$p) return response('', 404);
        Monarch::audit($r, 'backup.download', 'backup', basename($p));
        return response()->download($p);
    }

    // ───────── Exports (Excel + printable PDF) ─────────
    public function export(Request $r, string $kind, string $fmt)
    {
        $perm = ['users' => 'users.view', 'merchants' => 'merchants.view', 'offers' => 'offers.view', 'transactions' => 'finance.view', 'daily' => 'finance.view', 'monthly' => 'finance.view', 'expenses' => 'finance.view', 'profit' => 'finance.view'][$kind] ?? null;
        if (!$perm) return response('', 404);
        if (!Access::can($this->me($r), $perm)) return response()->json(['error' => 'forbidden'], 403);
        $lang = $r->query('lang') === 'en' ? 'en' : 'ar';
        [$title, $cols, $rows] = $this->exportData($kind, $lang);
        Monarch::audit($r, 'export', $kind, $fmt);
        if ($fmt === 'xlsx') return Exporter::xlsx($title, $cols, $rows, $lang, 'monarch-' . $kind);
        $k = Monarch::adminKpis();
        $kp = $kind === 'users' ? [] : [['label' => $lang === 'ar' ? 'الإيرادات' : 'Revenue', 'value' => number_format($k['revenue'])], ['label' => $lang === 'ar' ? 'ربح المنصة' : 'Profit', 'value' => number_format($k['profit'])], ['label' => $lang === 'ar' ? 'الاستخدامات' : 'Redemptions', 'value' => number_format($k['redemptions'])], ['label' => $lang === 'ar' ? 'التجار النشطون' : 'Active merchants', 'value' => $k['activeMerchants']]];
        return Exporter::printable($title, 'MONARCH Super Admin', $cols, array_slice($rows, 0, 3000), $kp, $lang);
    }
    private function exportData(string $kind, string $lang): array
    {
        $T = fn ($ar, $en) => $lang === 'ar' ? $ar : $en;
        switch ($kind) {
            case 'users':
                $rows = array_map(function ($x) { $x = (array) $x; $x['city'] = $x['locality_id'] ? Monarch::pathLabel($x['locality_id']) : ''; return $x; }, DB::select("SELECT u.id,u.name,u.phone,u.email,u.age,u.gender,u.status,u.created_at,u.last_seen_at,u.locality_id,(SELECT COUNT(*) FROM claims c WHERE c.user_id=u.id) claims,(SELECT COUNT(*) FROM transactions t WHERE t.user_id=u.id) redemptions FROM users u WHERE role='customer' ORDER BY id DESC"));
                return [$T('المستخدمون', 'Users'), [['key' => 'id', 'ar' => '#', 'en' => '#', 'w' => 8], ['key' => 'name', 'ar' => 'الاسم', 'en' => 'Name', 'w' => 22], ['key' => 'phone', 'ar' => 'الهاتف', 'en' => 'Phone'], ['key' => 'age', 'ar' => 'العمر', 'en' => 'Age', 'type' => 'int'], ['key' => 'gender', 'ar' => 'الجنس', 'en' => 'Gender'], ['key' => 'email', 'ar' => 'البريد', 'en' => 'Email', 'w' => 24], ['key' => 'city', 'ar' => 'الموقع', 'en' => 'Location', 'w' => 36], ['key' => 'status', 'ar' => 'الحالة', 'en' => 'Status'], ['key' => 'claims', 'ar' => 'الحجوزات', 'en' => 'Claims', 'type' => 'int'], ['key' => 'redemptions', 'ar' => 'الاستخدامات', 'en' => 'Redemptions', 'type' => 'int'], ['key' => 'created_at', 'ar' => 'تاريخ التسجيل', 'en' => 'Joined', 'type' => 'date']], $rows];
            case 'merchants':
                return [$T('التجار', 'Merchants'), [['key' => 'id', 'ar' => '#', 'en' => '#', 'w' => 8], ['key' => 'name_ar', 'ar' => 'التاجر', 'en' => 'Merchant', 'w' => 26], ['key' => 'type', 'ar' => 'القسم', 'en' => 'Section'], ['key' => 'status', 'ar' => 'الحالة', 'en' => 'Status'], ['key' => 'redemptions', 'ar' => 'الاستخدامات', 'en' => 'Redemptions', 'type' => 'int'], ['key' => 'gross', 'ar' => 'المبيعات', 'en' => 'Sales', 'type' => 'money'], ['key' => 'commission_rate', 'ar' => 'العمولة %', 'en' => 'Rate %', 'type' => 'pct'], ['key' => 'commission', 'ar' => 'العمولة', 'en' => 'Commission', 'type' => 'money'], ['key' => 'paid', 'ar' => 'المسدَّد', 'en' => 'Paid', 'type' => 'money'], ['key' => 'due', 'ar' => 'المستحق', 'en' => 'Due', 'type' => 'money']], array_map(fn ($x) => (array) $x, Monarch::merchantFinance())];
            case 'offers':
                $names = []; foreach (DB::select('SELECT id, name_ar FROM merchants') as $m) $names[$m->id] = $m->name_ar;
                $rows = array_map(function ($o) use ($names) { $o = (array) $o; $o['merchant'] = $names[$o['merchant_id']] ?? ''; $o['pct'] = $o['old_price'] ? round((1 - $o['price'] / $o['old_price']) * 1000) / 10 : 0; return $o; }, Monarch::offerStats('1=1'));
                return [$T('العروض', 'Offers'), [['key' => 'slug', 'ar' => 'الرمز', 'en' => 'Code', 'w' => 8], ['key' => 'title_ar', 'ar' => 'العرض', 'en' => 'Offer', 'w' => 34], ['key' => 'merchant', 'ar' => 'التاجر', 'en' => 'Merchant', 'w' => 22], ['key' => 'status', 'ar' => 'الحالة', 'en' => 'Status'], ['key' => 'old_price', 'ar' => 'السعر الأصلي', 'en' => 'Original', 'type' => 'money', 'total' => false], ['key' => 'price', 'ar' => 'بعد الخصم', 'en' => 'Price', 'type' => 'money', 'total' => false], ['key' => 'pct', 'ar' => 'الخصم', 'en' => 'Discount', 'type' => 'pct'], ['key' => 'views', 'ar' => 'المشاهدات', 'en' => 'Views', 'type' => 'int'], ['key' => 'claims', 'ar' => 'الحجوزات', 'en' => 'Claims', 'type' => 'int'], ['key' => 'redemptions', 'ar' => 'الاستخدامات', 'en' => 'Redemptions', 'type' => 'int'], ['key' => 'revenue', 'ar' => 'الإيراد', 'en' => 'Revenue', 'type' => 'money'], ['key' => 'ends_at', 'ar' => 'ينتهي', 'en' => 'Ends', 'type' => 'date']], $rows];
            case 'transactions':
                return [$T('سجل العمليات المالية', 'Financial ledger'), [['key' => 'ref', 'ar' => '#', 'en' => '#', 'w' => 8], ['key' => 'kind', 'ar' => 'النوع', 'en' => 'Type'], ['key' => 'created_at', 'ar' => 'التاريخ', 'en' => 'Date', 'type' => 'date', 'w' => 18], ['key' => 'name_ar', 'ar' => 'التاجر', 'en' => 'Merchant', 'w' => 24], ['key' => 'offer', 'ar' => 'العرض', 'en' => 'Offer'], ['key' => 'gross', 'ar' => 'المبلغ', 'en' => 'Gross', 'type' => 'money'], ['key' => 'commission', 'ar' => 'العمولة', 'en' => 'Commission', 'type' => 'money'], ['key' => 'net', 'ar' => 'صافي التاجر', 'en' => 'Merchant net', 'type' => 'money'], ['key' => 'amount', 'ar' => 'تسوية', 'en' => 'Settlement', 'type' => 'money'], ['key' => 'note', 'ar' => 'مرجع', 'en' => 'Reference', 'w' => 22]], array_map(fn ($x) => (array) $x, Monarch::ledger(null, 20000))];
            case 'daily': case 'monthly':
                $s = Monarch::series($kind); $rows = [];
                foreach ($s['keys'] as $i => $k) $rows[] = ['k' => $k, 'claims' => $s['claims'][$i], 'redemptions' => $s['redemptions'][$i], 'revenue' => $s['revenue'][$i], 'profit' => $s['profit'][$i], 'users' => $s['newUsers'][$i]];
                return [$kind === 'daily' ? $T('التقرير المالي اليومي', 'Daily financial report') : $T('التقرير المالي الشهري', 'Monthly financial report'), [['key' => 'k', 'ar' => $kind === 'daily' ? 'اليوم' : 'الشهر', 'en' => $kind === 'daily' ? 'Day' : 'Month'], ['key' => 'users', 'ar' => 'مستخدمون جدد', 'en' => 'New users', 'type' => 'int'], ['key' => 'claims', 'ar' => 'الحجوزات', 'en' => 'Claims', 'type' => 'int'], ['key' => 'redemptions', 'ar' => 'الاستخدامات', 'en' => 'Redemptions', 'type' => 'int'], ['key' => 'revenue', 'ar' => 'الإيرادات', 'en' => 'Revenue', 'type' => 'money'], ['key' => 'profit', 'ar' => 'ربح المنصة', 'en' => 'Platform profit', 'type' => 'money']], array_reverse($rows)];
            case 'expenses':
                return [$T('المصاريف التشغيلية', 'Operating expenses'), [['key' => 'spent_on', 'ar' => 'التاريخ', 'en' => 'Date'], ['key' => 'category', 'ar' => 'البند', 'en' => 'Category'], ['key' => 'description', 'ar' => 'الوصف', 'en' => 'Description', 'w' => 30], ['key' => 'amount', 'ar' => 'المبلغ', 'en' => 'Amount', 'type' => 'money'], ['key' => 'reference', 'ar' => 'مرجع', 'en' => 'Reference']], array_map(fn ($x) => (array) $x, DB::select('SELECT * FROM expenses ORDER BY spent_on DESC, id DESC'))];
            default: // profit
                return [$T('الأرباح والخسائر الشهرية', 'Monthly profit & loss'), [['key' => 'k', 'ar' => 'الشهر', 'en' => 'Month'], ['key' => 'redemptions', 'ar' => 'الاستخدامات', 'en' => 'Redemptions', 'type' => 'int'], ['key' => 'revenue', 'ar' => 'المبيعات', 'en' => 'Sales', 'type' => 'money'], ['key' => 'commission', 'ar' => 'العمولات', 'en' => 'Commission', 'type' => 'money'], ['key' => 'expenses', 'ar' => 'المصاريف', 'en' => 'Expenses', 'type' => 'money'], ['key' => 'net', 'ar' => 'صافي الربح', 'en' => 'Net profit', 'type' => 'money']], json_decode($this->profit()->getContent(), true)];
        }
    }
}
