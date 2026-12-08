<?php
namespace App\Http\Controllers;

use App\Services\Monetization\CommissionService;
use App\Services\Monetization\EntitlementService;
use App\Services\Monetization\LoyaltyService;
use App\Services\Monetization\OutboxService;
use App\Services\Monetization\UsageService;
use App\Support\Access;
use App\Support\Exporter;
use App\Support\Monarch;
use App\Support\Monetization;
use App\Support\Passwords;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Merchant API (/api/merchant/*). Every query is scoped to the merchant the logged-in account belongs to;
 * no route accepts a merchant id from the client. Employees (merchant_employees) are additionally limited
 * to their granted permissions and, when set, to their branch.
 */
class MerchantController extends Controller
{
    private function ctx(Request $r): array { return $r->attributes->get('mctx'); }
    private function mid(Request $r): int { return $this->ctx($r)['mid']; }
    private function nf() { return response()->json(['error' => 'not_found'], 404); }
    private function bad(string $e = 'invalid', int $s = 400) { return response()->json(['error' => $e], $s); }
    private function own(string $table, $id, int $mid) { return DB::selectOne("SELECT * FROM $table WHERE id=? AND merchant_id=?", [$id, $mid]); }
    /** Employee permission gate (store owners pass every gate). */
    private function gate(Request $r, string $perm)
    {
        $e = $this->ctx($r)['employee'];
        if ($e && !in_array($perm, $e['permissions'], true)) return response()->json(['error' => 'no_permission', 'need' => $perm], 403);
        return null;
    }
    private function ownerOnly(Request $r) { return $this->ctx($r)['employee'] ? response()->json(['error' => 'owner_only'], 403) : null; }

    /** Middleware body: resolves the store, permissions and employee scope. */
    public static function resolve(Request $r): ?\Illuminate\Http\JsonResponse
    {
        $u = $r->attributes->get('user');
        $m = DB::selectOne('SELECT * FROM merchants WHERE id=?', [$u->merchant_id]);
        if (!$m) return response()->json(['error' => 'no_store'], 403);
        $e = DB::selectOne('SELECT * FROM merchant_employees WHERE user_id=?', [$u->id]);
        if ($e && !$e->active) return response()->json(['error' => 'account_disabled'], 403);
        $path = '/' . preg_replace('#^api/merchant/?#', '', $r->path());
        $path = rtrim($path, '/') ?: '/';
        $readOnly = $r->isMethod('GET') && in_array($path, ['/store', '/me', '/documents'], true);
        $pendingOk = $m->status === 'pending' && ($path === '/store' || str_starts_with($path, '/documents'));
        if ($m->status !== 'active' && !$readOnly && !$pendingOk) return response()->json(['error' => 'store_' . $m->status], 403);
        $perms = Monarch::J($m->permissions, Monarch::obj());
        $r->attributes->set('mctx', ['mid' => (int) $m->id, 'store' => $m, 'perms' => (array) $perms,
            'employee' => $e ? ['id' => $e->id, 'branch_id' => $e->branch_id, 'permissions' => (array) (Monarch::J($e->permissions, []) ?: [])] : null]);
        return null;
    }

    public function me(Request $r)
    {
        $c = $this->ctx($r); $s = $c['store'];
        return response()->json(['store' => ['id' => $s->id, 'name_ar' => $s->name_ar, 'name_en' => $s->name_en, 'status' => $s->status, 'type' => $s->type, 'logo_text' => $s->logo_text, 'logo_color' => $s->logo_color, 'logo_img' => $s->logo_img],
            'permissions' => $c['perms'] ?: Monarch::obj(), 'employee' => $c['employee']]);
    }

    public function overview(Request $r)
    {
        if ($g = $this->gate($r, 'reports.view')) return $g;
        $mid = $this->mid($r); $period = $r->query('period', 'daily');
        $from = $r->query('range') === 'all' ? 0 : Monarch::periodStart($period);
        return response()->json(['kpis' => Monarch::merchantKpis($mid, $from), 'all' => Monarch::merchantKpis($mid, 0), 'series' => Monarch::series($period, $mid), 'top' => array_slice(Monarch::offerStats('o.merchant_id=?', [$mid]), 0, 6),
            'recent' => DB::select('SELECT c.code, c.status, c.created_at, c.redeemed_at, o.title_ar, o.title_en, u.name FROM claims c JOIN offers o ON o.id=c.offer_id LEFT JOIN users u ON u.id=c.user_id WHERE c.merchant_id=? ORDER BY c.id DESC LIMIT 8', [$mid]),
            'branches' => DB::select('SELECT b.id, b.name_ar, b.name_en, (SELECT COUNT(*) FROM claims c WHERE c.branch_id=b.id) claims, (SELECT COUNT(*) FROM transactions t WHERE t.branch_id=b.id) redemptions, (SELECT CAST(COALESCE(SUM(gross),0) AS SIGNED) FROM transactions t WHERE t.branch_id=b.id) revenue FROM branches b WHERE b.merchant_id=?', [$mid])]);
    }

    // ───────── Store profile ─────────
    private const S_FIELDS = ['name_ar', 'name_en', 'tagline_ar', 'tagline_en', 'desc_ar', 'desc_en', 'logo_text', 'logo_text_en', 'logo_color', 'logo_img', 'cover', 'video', 'phone', 'address_ar', 'address_en', 'locality_id', 'lat', 'lng', 'hours'];
    public function store(Request $r)
    {
        $c = $this->ctx($r); $m = clone $c['store'];
        foreach (['gallery', 'services', 'operating_areas'] as $k) $m->$k = Monarch::J($m->$k, []) ?: [];
        $so = Monarch::J($m->socials, Monarch::obj()); $m->socials = (is_array($so) && !$so) ? Monarch::obj() : $so;
        $m->permissions = $c['perms'] ?: Monarch::obj();
        $m->path = $m->locality_id ? array_map(fn ($g) => ['id' => $g->id, 'ar' => $g->ar, 'en' => $g->en, 'level' => $g->level], Monarch::geoPath($m->locality_id)) : [];
        return response()->json($m);
    }
    public function updateStore(Request $r)
    {
        if ($g = $this->gate($r, 'store.edit')) return $g;
        $b = $r->all(); $set = [];
        foreach (self::S_FIELDS as $k) if (array_key_exists($k, $b)) $set[$k] = $b[$k] === '' ? null : $b[$k];
        foreach (['gallery', 'services', 'socials'] as $k) if (array_key_exists($k, $b)) $set[$k] = json_encode($b[$k], JSON_UNESCAPED_UNICODE);
        if (!empty($b['locality_id']) && !DB::selectOne("SELECT 1 x FROM geo WHERE id=? AND level='locality'", [$b['locality_id']])) return $this->bad('locality_invalid');
        if ($set) DB::table('merchants')->where('id', $this->mid($r))->update($set);
        Monarch::audit($r, 'store.update', 'merchant', $this->mid($r), ['fields' => array_keys($b)]); Monarch::bustCatalog();
        return response()->json(['ok' => true]);
    }

    // ───────── Branches ─────────
    public function branches(Request $r)
    {
        return response()->json(array_map(function ($b) { $b->city = $b->locality_id ? Monarch::pathLabel($b->locality_id) : null; return $b; },
            DB::select('SELECT b.*, (SELECT COUNT(*) FROM claims c WHERE c.branch_id=b.id) claims, (SELECT COUNT(*) FROM transactions t WHERE t.branch_id=b.id) redemptions,
            (SELECT CAST(COALESCE(SUM(gross),0) AS SIGNED) FROM transactions t WHERE t.branch_id=b.id) revenue, (SELECT COUNT(*) FROM offers o WHERE o.branch_id=b.id) offers FROM branches b WHERE merchant_id=? ORDER BY id', [$this->mid($r)])));
    }
    private const B_FIELDS = ['name_ar', 'name_en', 'locality_id', 'address', 'lat', 'lng', 'hours', 'phone', 'active'];
    public function createBranch(Request $r)
    {
        if ($g = $this->gate($r, 'branches.manage')) return $g;
        if (($this->ctx($r)['perms']['manage_branches'] ?? true) === false) return $this->bad('no_permission', 403);
        $b = $r->all();
        if (empty($b['name_ar'])) return $this->bad();
        $activeN = (int) DB::table('branches')->where('merchant_id', $this->mid($r))->where('active', 1)->count();
        try { UsageService::assertActive($this->mid($r), 'store.branches.limit', $activeN + 1); }
        catch (\RuntimeException $e) { return response()->json(['error' => 'subscription_limit_exceeded', 'feature' => 'store.branches.limit'], 409); }
        $geo = !empty($b['locality_id']) ? DB::selectOne('SELECT * FROM geo WHERE id=?', [$b['locality_id']]) : null;
        $id = DB::table('branches')->insertGetId(['merchant_id' => $this->mid($r), 'name_ar' => $b['name_ar'], 'name_en' => $b['name_en'] ?? null, 'locality_id' => $geo->id ?? null, 'address' => $b['address'] ?? null,
            'lat' => $b['lat'] ?? ($geo->lat ?? null), 'lng' => $b['lng'] ?? ($geo->lng ?? null), 'hours' => $b['hours'] ?? null, 'phone' => $b['phone'] ?? null, 'active' => 1, 'created_at' => Monarch::now()]);
        Monarch::audit($r, 'branch.create', 'branch', $id, ['name' => $b['name_ar']]); Monarch::bustCatalog();
        return response()->json(['id' => $id]);
    }
    public function updateBranch(Request $r, $id)
    {
        if ($g = $this->gate($r, 'branches.manage')) return $g;
        $br = $this->own('branches', $id, $this->mid($r));
        if (!$br) return $this->nf();
        $b = $r->all(); $set = [];
        foreach (self::B_FIELDS as $k) if (array_key_exists($k, $b)) $set[$k] = $k === 'active' ? (empty($b[$k]) ? 0 : 1) : ($b[$k] === '' ? null : $b[$k]);
        if (!empty($b['locality_id']) && !array_key_exists('lat', $b)) { $geo = DB::selectOne('SELECT lat,lng FROM geo WHERE id=?', [$b['locality_id']]); if ($geo) { $set['lat'] = $geo->lat; $set['lng'] = $geo->lng; } }
        if ($set) DB::table('branches')->where('id', $br->id)->update($set);
        Monarch::audit($r, 'branch.update', 'branch', $br->id, ['fields' => array_keys($b)]); Monarch::bustCatalog();
        return response()->json(['ok' => true]);
    }
    public function deleteBranch(Request $r, $id)
    {
        if ($g = $this->gate($r, 'branches.manage')) return $g;
        $br = $this->own('branches', $id, $this->mid($r));
        if (!$br) return $this->nf();
        if (DB::table('branches')->where('merchant_id', $this->mid($r))->count() <= 1) return $this->bad('last_branch', 409);
        DB::table('branches')->where('id', $br->id)->delete();
        Monarch::audit($r, 'branch.delete', 'branch', $br->id); Monarch::bustCatalog();
        return response()->json(['ok' => true]);
    }

    // ───────── Offers (submitted for admin review) ─────────
    public function offers(Request $r)
    {
        $t = Monarch::now(); $mid = $this->mid($r);
        $stats = []; foreach (Monarch::offerStats('o.merchant_id=?', [$mid]) as $s) $stats[$s->id] = $s;
        $ob = []; foreach (DB::select('SELECT ob.offer_id, ob.branch_id FROM offer_branches ob JOIN offers o ON o.id=ob.offer_id WHERE o.merchant_id=?', [$mid]) as $x) $ob[$x->offer_id][] = (int) $x->branch_id;
        return response()->json(array_map(function ($o) use ($t, $stats, $ob) {
            $o->gallery = Monarch::J($o->gallery, []) ?: []; $o->terms_ar = Monarch::J($o->terms_ar, []) ?: []; $o->terms_en = Monarch::J($o->terms_en, []) ?: [];
            $o->expired = $o->ends_at <= $t; $o->live = $o->status === 'active' && $o->starts_at <= $t && $o->ends_at > $t;
            $s = $stats[$o->id] ?? null; $o->views = $s->views ?? 0; $o->claims = $s->claims ?? 0; $o->redemptions = $s->redemptions ?? 0; $o->revenue = $s->revenue ?? 0;
            $o->branch_ids = $ob[$o->id] ?? ($o->branch_id ? [(int) $o->branch_id] : []);
            return $o;
        }, DB::select('SELECT * FROM offers WHERE merchant_id=? ORDER BY updated_at DESC, id DESC', [$mid])));
    }
    private const MO_FIELDS = ['title_ar', 'title_en', 'desc_ar', 'desc_en', 'img', 'old_price', 'price', 'starts_at', 'ends_at', 'max_claims', 'branch_id'];
    /** @return array|null list of valid branch ids, or null if any id is foreign */
    private function branchIds(Request $r, $ids): ?array
    {
        $ids = array_values(array_unique(array_map('intval', (array) $ids)));
        if (!$ids) return [];
        $n = DB::table('branches')->where('merchant_id', $this->mid($r))->whereIn('id', $ids)->count();
        return $n === count($ids) ? $ids : null;
    }
    private function syncBranches(int $offerId, array $ids): void
    {
        DB::table('offer_branches')->where('offer_id', $offerId)->delete();
        if ($ids) DB::table('offer_branches')->insert(array_map(fn ($b) => ['offer_id' => $offerId, 'branch_id' => $b], $ids));
    }
    public function createOffer(Request $r)
    {
        if ($g = $this->gate($r, 'offers.manage')) return $g;
        $c = $this->ctx($r); $mid = $c['mid']; $perms = $c['perms'];
        if (($perms['create_offers'] ?? true) === false) return $this->bad('no_permission', 403);
        $b = $r->all();
        $draft = !empty($b['draft']);
        $activeN = Monarch::c("SELECT COUNT(*) FROM offers WHERE merchant_id=? AND status IN ('active','pending','paused') AND ends_at>?", [$mid, Monarch::now()]);
        if (Monetization::isEnforced($mid)) {
            try {
                UsageService::assertMonthlyCreationQuota($mid);
                if (!$draft) UsageService::assertActiveOfferSlot($mid);
            } catch (\RuntimeException $e) {
                $feat = $draft ? 'offers.monthly.created.limit' : 'offers.active.limit';
                return response()->json(UsageService::limitPayload($mid, $feat), 409);
            }
        } elseif (!$draft) {
            $max = (int) ($perms['max_offers'] ?? 50) ?: 50;
            if ($activeN >= $max) return response()->json(['error' => 'offer_limit', 'max' => $max], 409);
        }
        if ($e = AdminController::validateOffer($b)) return $this->bad($e);
        if (!empty($b['branch_id']) && !$this->own('branches', $b['branch_id'], $mid)) return $this->bad('branch_invalid');
        // legacy single-branch clients send branch_id only → treat it as a one-branch restriction
        $bids = $this->branchIds($r, $b['branch_ids'] ?? (!empty($b['branch_id']) ? [$b['branch_id']] : []));
        if ($bids === null) return $this->bad('branch_invalid');
        $t = Monarch::now(); $status = !empty($b['draft']) ? 'draft' : (!empty($perms['auto_publish']) ? 'active' : 'pending');
        try {
        $id = DB::transaction(function () use ($b, $mid, $t, $status, $r, $bids) {
            $id = DB::table('offers')->insertGetId(['slug' => 'tmp' . $t . random_int(1000, 9999), 'merchant_id' => $mid, 'branch_id' => ($b['branch_id'] ?? null) ?: (count($bids) === 1 ? $bids[0] : null), 'title_ar' => $b['title_ar'], 'title_en' => $b['title_en'] ?? null, 'desc_ar' => $b['desc_ar'] ?? null, 'desc_en' => $b['desc_en'] ?? null,
                'img' => $b['img'] ?? null, 'gallery' => json_encode($b['gallery'] ?? [], JSON_UNESCAPED_UNICODE), 'old_price' => (int) round((float) $b['old_price']), 'price' => (int) round((float) $b['price']),
                'terms_ar' => json_encode($b['terms_ar'] ?? [], JSON_UNESCAPED_UNICODE), 'terms_en' => json_encode($b['terms_en'] ?? [], JSON_UNESCAPED_UNICODE),
                'starts_at' => (int) ($b['starts_at'] ?? 0) ?: $t, 'ends_at' => (int) ($b['ends_at'] ?? 0) ?: $t + 14 * 86400000, 'max_claims' => !empty($b['max_claims']) ? (int) round((float) $b['max_claims']) : null,
                'status' => $status, 'created_by' => $r->attributes->get('user')->id, 'created_at' => $t, 'updated_at' => $t]);
            DB::table('offers')->where('id', $id)->update(['slug' => 'm' . $id]);
            $this->syncBranches($id, $bids);
            UsageService::consume($mid, 'offers.monthly.created.limit', 1, 'offer', $id, 'offer.create:' . $id);
            return $id;
        });
        } catch (\RuntimeException $e) {
            if ($e->getMessage() === 'subscription_limit_exceeded') {
                $u = UsageService::snapshot($mid)['offers.monthly.created.limit'] ?? [];
                return response()->json(['error' => 'subscription_limit_exceeded', 'feature' => 'offers.monthly.created.limit', 'used' => $u['used'] ?? 0, 'limit' => $u['limit'] ?? 0, 'remaining' => 0], 409);
            }
            throw $e;
        }
        Monarch::audit($r, 'offer.submit', 'offer', $id, ['title' => $b['title_ar'], 'status' => $status]); Monarch::bustCatalog();
        return response()->json(['id' => $id, 'status' => $status]);
    }
    public function updateOffer(Request $r, $id)
    {
        if ($g = $this->gate($r, 'offers.manage')) return $g;
        $c = $this->ctx($r); $mid = $c['mid'];
        $o = $this->own('offers', $id, $mid);
        if (!$o) return $this->nf();
        $b = $r->all(); $set = [];
        if ($e = AdminController::validateOffer(array_merge((array) $o, $b), true)) return $this->bad($e);
        if (!empty($b['branch_id']) && !$this->own('branches', $b['branch_id'], $mid)) return $this->bad('branch_invalid');
        $bids = array_key_exists('branch_ids', $b) ? $this->branchIds($r, $b['branch_ids']) : false;
        if ($bids === null) return $this->bad('branch_invalid');
        $content = (bool) array_intersect(array_keys($b), [...self::MO_FIELDS, 'gallery', 'terms_ar', 'branch_ids']);
        foreach (self::MO_FIELDS as $k) if (array_key_exists($k, $b)) $set[$k] = $b[$k] === '' ? null : $b[$k];
        foreach (['gallery', 'terms_ar', 'terms_en'] as $k) if (array_key_exists($k, $b)) $set[$k] = json_encode($b[$k] ?: [], JSON_UNESCAPED_UNICODE);
        $auto = !empty($c['perms']['auto_publish']); $status = $o->status; $act = $b['action'] ?? null;
        if ($act === 'pause' && $o->status === 'active') $status = 'paused';
        elseif ($act === 'resume' && $o->status === 'paused') $status = 'active';
        elseif ($act === 'submit' && in_array($o->status, ['draft', 'rejected'], true)) $status = $auto ? 'active' : 'pending';
        // material edits to a live offer go back to review (unless the store is trusted with auto-publish)
        if ($content && in_array($o->status, ['active', 'paused', 'rejected'], true) && !$auto) $status = 'pending';
        $activates = in_array($status, ['active', 'pending', 'paused'], true) && !in_array($o->status, ['active', 'pending', 'paused'], true);
        $resumes = $act === 'resume' && $status === 'active';
        try {
            if ($act === 'pause') EntitlementService::assertCan($mid, 'offers.pause');
            elseif ($act === 'resume') EntitlementService::assertCan($mid, 'offers.resume');
            elseif ($act === 'submit') EntitlementService::assertCan($mid, 'offers.submit');
            elseif ($content) EntitlementService::assertCan($mid, 'offers.edit_existing');
            if ($activates || $resumes) {
                if (Monetization::isEnforced($mid)) UsageService::assertActiveOfferSlot($mid, $resumes);
                else UsageService::assertLegacyOfferSlot($mid, $resumes);
            }
        } catch (\RuntimeException $e) {
            if ($e->getMessage() === 'offer_limit') {
                $max = (int) ($c['perms']['max_offers'] ?? 50) ?: 50;
                return response()->json(['error' => 'offer_limit', 'max' => $max], 409);
            }
            return response()->json(UsageService::limitPayload($mid, 'offers.active.limit'), 409);
        }
        $set['status'] = $status; $set['updated_at'] = Monarch::now();
        DB::transaction(function () use ($o, $set, $bids) {
            DB::table('offers')->where('id', $o->id)->update($set);
            if ($bids !== false) $this->syncBranches($o->id, $bids);
        });
        Monarch::audit($r, 'offer.' . ($act ?: 'update'), 'offer', $o->id, ['fields' => array_keys($b), 'status' => $status]); Monarch::bustCatalog();
        return response()->json(['ok' => true, 'status' => $status]);
    }
    public function deleteOffer(Request $r, $id)
    {
        if ($g = $this->gate($r, 'offers.manage')) return $g;
        $o = $this->own('offers', $id, $this->mid($r));
        if (!$o) return $this->nf();
        if (DB::table('claims')->where('offer_id', $o->id)->exists()) return $this->bad('has_claims', 409);
        DB::table('offers')->where('id', $o->id)->delete();
        Monarch::audit($r, 'offer.delete', 'offer', $o->id); Monarch::bustCatalog();
        return response()->json(['ok' => true]);
    }

    // ───────── Coupon verification & redemption (creates the financial transaction) ─────────
    public function claimLookup(Request $r, string $code)
    {
        if ($g = $this->gate($r, 'redeem')) return $g;
        $c = DB::selectOne('SELECT c.*, o.title_ar, o.title_en, o.price, o.old_price, o.ends_at, u.name, u.phone FROM claims c JOIN offers o ON o.id=c.offer_id LEFT JOIN users u ON u.id=c.user_id WHERE c.code=? AND c.merchant_id=?', [strtoupper(trim($code)), $this->mid($r)]);
        if (!$c) return $this->nf();
        return response()->json($c);
    }
    public function redeem(Request $r)
    {
        if ($g = $this->gate($r, 'redeem')) return $g;
        $ctx = $this->ctx($r); $mid = $ctx['mid']; $me = $r->attributes->get('user');
        $code = strtoupper(trim((string) $r->input('code', '')));
        $empBranch = $ctx['employee']['branch_id'] ?? null;
        $sentBranch = $r->input('branch_id');
        if ($empBranch) {
            if ($sentBranch !== null && $sentBranch !== '' && (int) $sentBranch !== (int) $empBranch) {
                return response()->json(['error' => 'wrong_branch'], 409);
            }
            $reqBranch = (int) $empBranch;
        } else {
            if ($sentBranch === null || $sentBranch === '') return response()->json(['error' => 'branch_required'], 400);
            $reqBranch = (int) $sentBranch;
        }
        $rate = (float) $ctx['store']->commission_rate;
        // B9: row lock + status re-check inside one transaction → a coupon can be redeemed exactly once, even under concurrent scans
        $res = DB::transaction(function () use ($code, $mid, $me, $reqBranch, $rate) {
            $c = DB::selectOne('SELECT * FROM claims WHERE code=? FOR UPDATE', [$code]);
            if (!$c || (int) $c->merchant_id !== $mid) return [404, ['error' => 'not_found']];
            if ($c->status === 'redeemed') return [409, ['error' => 'already_redeemed', 'at' => $c->redeemed_at]];
            if ($c->status !== 'claimed') return [409, ['error' => 'invalid_status']];
            $o = DB::selectOne('SELECT * FROM offers WHERE id=?', [$c->offer_id]);
            if ($o->ends_at + 48 * 3600000 < Monarch::now()) return [409, ['error' => 'expired']];
            $br = DB::selectOne('SELECT * FROM branches WHERE id=? FOR UPDATE', [$reqBranch]);
            if (!$br || (int) $br->merchant_id !== $mid || !(int) $br->active) return [400, ['error' => 'branch_invalid']];
            $allowed = array_map(fn ($x) => (int) $x->branch_id, DB::select('SELECT branch_id FROM offer_branches WHERE offer_id=?', [$o->id]));
            $branch = $reqBranch;
            if ($allowed && !in_array($reqBranch, $allowed, true)) return [409, ['error' => 'wrong_branch']];
            $t = Monarch::now();
            $q = CommissionService::quote($mid, (int) $o->price);
            $com = (int) $q['commission'];
            $n = DB::update("UPDATE claims SET status='redeemed', redeemed_at=?, redeemed_by=?, branch_id=? WHERE id=? AND status='claimed'", [$t, $me->id, $branch, $c->id]);
            if ($n !== 1) return [409, ['error' => 'already_redeemed']];
            $tid = DB::table('transactions')->insertGetId(['claim_id' => $c->id, 'merchant_id' => $mid, 'offer_id' => $o->id, 'user_id' => $c->user_id, 'branch_id' => $branch, 'gross' => $o->price, 'discount' => $o->old_price - $o->price, 'commission_rate' => $q['commission_rate'], 'commission_model' => $q['commission_model'], 'commission_fixed_amount' => $q['commission_fixed_amount'], 'commission_rule_id' => $q['commission_rule_id'], 'commission' => $com, 'merchant_net' => $q['merchant_net'], 'created_at' => $t]);
            if ($c->user_id && ($snap = LoyaltyService::snapshotForRedeem($mid, (int) $c->user_id, (int) $c->id, $tid, (int) $o->price))) {
                OutboxService::insert('loyalty.earn', 'claim', $c->id, 'loyalty_earn:' . $c->id, $snap);
                LoyaltyService::markPending($mid, (int) $c->user_id, (int) $snap['points']);
            }
            return [200, ['ok' => true, 'gross' => $o->price, 'discount' => $o->old_price - $o->price, 'commission' => $com, 'title' => $o->title_ar, '_cid' => $c->id, '_tid' => $tid]];
        });
        [$status, $body] = $res;
        if ($status === 200) { Monarch::audit($r, 'claim.redeem', 'claim', $body['_cid'], ['code' => $code, 'gross' => $body['gross']]); unset($body['_cid'], $body['_tid']); }
        elseif ($status === 409) Monarch::audit($r, 'claim.redeem_rejected', 'claim', null, ['code' => $code, 'reason' => $body['error']]);
        return response()->json($body, $status);
    }
    public function claims(Request $r)
    {
        if ($g = $this->gate($r, 'claims.view')) return $g;
        $st = $r->query('status'); $limit = min(200, max(1, (int) $r->query('limit') ?: 200)); $before = (int) $r->query('before');
        $args = [$this->mid($r)]; $w = '';
        if ($st) { $w .= ' AND c.status=?'; $args[] = $st; }
        if ($before) { $w .= ' AND c.id<?'; $args[] = $before; }
        if ($q = strtoupper(trim((string) $r->query('q', '')))) { $w .= ' AND c.code LIKE ?'; $args[] = '%' . str_replace(['%', '_'], ['\\%', '\\_'], mb_substr($q, 0, 20)) . '%'; }
        if ($eb = $this->ctx($r)['employee']['branch_id'] ?? null) { $w .= ' AND c.branch_id=?'; $args[] = $eb; }
        return response()->json(DB::select("SELECT c.id, c.code, c.status, c.created_at, c.redeemed_at, o.title_ar, o.title_en, o.price, u.name, b.name_ar branch FROM claims c JOIN offers o ON o.id=c.offer_id LEFT JOIN users u ON u.id=c.user_id LEFT JOIN branches b ON b.id=c.branch_id
            WHERE c.merchant_id=? $w ORDER BY c.id DESC LIMIT $limit", $args));
    }

    // ───────── Reports ─────────
    public function reports(Request $r)
    {
        if ($g = $this->gate($r, 'reports.view')) return $g;
        $mid = $this->mid($r);
        return response()->json(['series' => Monarch::series($r->query('period', 'daily'), $mid), 'offers' => Monarch::offerStats('o.merchant_id=?', [$mid]),
            'customers' => DB::select("SELECT u.id, u.name, COUNT(c.id) claims, CAST(SUM(c.status='redeemed') AS SIGNED) redemptions, MAX(c.created_at) last FROM claims c LEFT JOIN users u ON u.id=c.user_id WHERE c.merchant_id=? GROUP BY u.id, u.name ORDER BY claims DESC LIMIT 20", [$mid]),
            'finance' => Monarch::merchantFinance($mid)[0] ?? null]);
    }
    public function export(Request $r, string $kind, string $fmt)
    {
        if ($g = $this->gate($r, 'reports.view')) return $g;
        $c = $this->ctx($r); $mid = $c['mid'];
        if (($c['perms']['export_reports'] ?? true) === false) return $this->bad('no_permission', 403);
        $lang = $r->query('lang') === 'en' ? 'en' : 'ar'; $name = $lang === 'ar' ? $c['store']->name_ar : $c['store']->name_en;
        if ($kind === 'offers') {
            $title = ($lang === 'ar' ? 'أداء العروض — ' : 'Offer performance — ') . $name;
            $rows = array_map(fn ($x) => (array) $x, Monarch::offerStats('o.merchant_id=?', [$mid]));
            $cols = [['key' => 'title_ar', 'ar' => 'العرض', 'en' => 'Offer', 'w' => 34], ['key' => 'status', 'ar' => 'الحالة', 'en' => 'Status'], ['key' => 'price', 'ar' => 'السعر', 'en' => 'Price', 'type' => 'money', 'total' => false], ['key' => 'views', 'ar' => 'المشاهدات', 'en' => 'Views', 'type' => 'int'], ['key' => 'claims', 'ar' => 'الحجوزات', 'en' => 'Claims', 'type' => 'int'], ['key' => 'redemptions', 'ar' => 'الاستخدامات', 'en' => 'Redemptions', 'type' => 'int'], ['key' => 'revenue', 'ar' => 'الإيراد', 'en' => 'Revenue', 'type' => 'money']];
        } elseif ($kind === 'ledger') {
            $title = ($lang === 'ar' ? 'كشف الحساب — ' : 'Statement — ') . $name;
            $rows = array_map(fn ($x) => (array) $x, Monarch::ledger($mid, 10000));
            $cols = [['key' => 'kind', 'ar' => 'النوع', 'en' => 'Type'], ['key' => 'created_at', 'ar' => 'التاريخ', 'en' => 'Date', 'type' => 'date', 'w' => 18], ['key' => 'offer', 'ar' => 'العرض', 'en' => 'Offer'], ['key' => 'gross', 'ar' => 'المبلغ', 'en' => 'Gross', 'type' => 'money'], ['key' => 'commission', 'ar' => 'العمولة', 'en' => 'Commission', 'type' => 'money'], ['key' => 'net', 'ar' => 'الصافي', 'en' => 'Net', 'type' => 'money'], ['key' => 'amount', 'ar' => 'تسوية', 'en' => 'Settlement', 'type' => 'money'], ['key' => 'note', 'ar' => 'مرجع', 'en' => 'Reference', 'w' => 20]];
        } else {
            $period = in_array($kind, ['daily', 'weekly', 'monthly'], true) ? $kind : 'daily';
            $s = Monarch::series($period, $mid);
            $title = ['daily' => ['تقرير يومي', 'Daily report'], 'weekly' => ['تقرير أسبوعي', 'Weekly report'], 'monthly' => ['تقرير شهري', 'Monthly report']][$period][$lang === 'ar' ? 0 : 1] . ' — ' . $name;
            $rows = [];
            foreach ($s['keys'] as $i => $k) $rows[] = ['k' => $k, 'sv' => $s['storeViews'][$i], 'ov' => $s['offerViews'][$i], 'claims' => $s['claims'][$i], 'red' => $s['redemptions'][$i], 'revenue' => $s['revenue'][$i], 'discounts' => $s['discounts'][$i]];
            $rows = array_reverse($rows);
            $cols = [['key' => 'k', 'ar' => 'الفترة', 'en' => 'Period'], ['key' => 'sv', 'ar' => 'زيارات المتجر', 'en' => 'Store views', 'type' => 'int'], ['key' => 'ov', 'ar' => 'مشاهدات العروض', 'en' => 'Offer views', 'type' => 'int'], ['key' => 'claims', 'ar' => 'الحجوزات', 'en' => 'Claims', 'type' => 'int'], ['key' => 'red', 'ar' => 'الاستخدامات', 'en' => 'Redemptions', 'type' => 'int'], ['key' => 'revenue', 'ar' => 'المبيعات', 'en' => 'Sales', 'type' => 'money'], ['key' => 'discounts', 'ar' => 'الخصومات الممنوحة', 'en' => 'Discounts given', 'type' => 'money']];
        }
        Monarch::audit($r, 'export', $kind, $fmt);
        if ($fmt === 'xlsx') return Exporter::xlsx($title, $cols, $rows, $lang, 'monarch-' . $c['store']->slug . '-' . $kind);
        $k = Monarch::merchantKpis($mid);
        return Exporter::printable($title, 'MONARCH Merchant', $cols, $rows, [['label' => $lang === 'ar' ? 'المبيعات' : 'Sales', 'value' => number_format($k['revenue'])], ['label' => $lang === 'ar' ? 'الاستخدامات' : 'Redemptions', 'value' => $k['redemptions']], ['label' => $lang === 'ar' ? 'الخصومات' : 'Discounts', 'value' => number_format($k['discounts'])], ['label' => $lang === 'ar' ? 'التقييم' : 'Rating', 'value' => $k['rating']]], $lang);
    }
    public function ledger(Request $r)
    {
        if ($g = $this->gate($r, 'reports.view')) return $g;
        $limit = min(200, (int) $r->query('limit') ?: 50); $offset = max(0, (int) $r->query('offset'));
        return response()->json(['rows' => Monarch::ledger($this->mid($r), $limit, $offset), 'finance' => Monarch::merchantFinance($this->mid($r))[0] ?? null]);
    }

    // ───────── Reviews & communication ─────────
    public function reviews(Request $r)
    {
        if ($g = $this->gate($r, 'reviews.reply')) return $g;
        return response()->json(DB::select('SELECT r.*, u.name FROM reviews r LEFT JOIN users u ON u.id=r.user_id WHERE r.merchant_id=? ORDER BY r.id DESC LIMIT 200', [$this->mid($r)]));
    }
    public function replyReview(Request $r, $id)
    {
        if ($g = $this->gate($r, 'reviews.reply')) return $g;
        $rv = $this->own('reviews', $id, $this->mid($r));
        if (!$rv) return $this->nf();
        DB::table('reviews')->where('id', $rv->id)->update(['reply' => mb_substr((string) $r->input('reply', ''), 0, 800) ?: null, 'replied_at' => Monarch::now()]);
        Monarch::audit($r, 'review.reply', 'review', $rv->id);
        return response()->json(['ok' => true]);
    }
    private function ownTicket($id, int $mid)
    {
        return DB::selectOne("SELECT * FROM tickets WHERE id=? AND ((channel='merchant' AND merchant_id=?) OR (channel='admin' AND from_user_id IN (SELECT id FROM users WHERE merchant_id=?)))", [$id, $mid, $mid]);
    }
    public function tickets(Request $r)
    {
        if ($g = $this->gate($r, 'support')) return $g;
        $mid = $this->mid($r);
        return response()->json(DB::select("SELECT t.*, u.name from_name, (SELECT COUNT(*) FROM ticket_messages x WHERE x.ticket_id=t.id) msgs FROM tickets t LEFT JOIN users u ON u.id=t.from_user_id
            WHERE (t.channel='merchant' AND t.merchant_id=?) OR (t.channel='admin' AND t.from_user_id IN (SELECT id FROM users WHERE merchant_id=?)) ORDER BY CASE t.status WHEN 'open' THEN 0 ELSE 1 END, t.updated_at DESC", [$mid, $mid]));
    }
    public function ticket(Request $r, $id)
    {
        if ($g = $this->gate($r, 'support')) return $g;
        $t = $this->ownTicket($id, $this->mid($r));
        if (!$t) return $this->nf();
        return response()->json(['ticket' => $t, 'messages' => DB::select('SELECT x.*, u.name FROM ticket_messages x LEFT JOIN users u ON u.id=x.user_id WHERE ticket_id=? ORDER BY x.id', [$t->id])]);
    }
    public function createTicket(Request $r)
    {
        if ($g = $this->gate($r, 'support')) return $g;
        $body = trim((string) $r->input('body', ''));
        if ($body === '') return $this->bad('empty');
        $t = Monarch::now(); $kind = in_array($r->input('kind'), ['support', 'complaint', 'report'], true) ? $r->input('kind') : 'support';
        $me = $r->attributes->get('user');
        $id = DB::table('tickets')->insertGetId(['kind' => $kind, 'channel' => 'admin', 'from_user_id' => $me->id, 'merchant_id' => $this->mid($r), 'subject' => mb_substr((string) ($r->input('subject') ?: mb_substr($body, 0, 60)), 0, 140), 'status' => 'open', 'priority' => $kind === 'complaint' ? 'high' : 'normal', 'created_at' => $t, 'updated_at' => $t]);
        DB::table('ticket_messages')->insert(['ticket_id' => $id, 'user_id' => $me->id, 'author_role' => 'merchant', 'body' => mb_substr($body, 0, 4000), 'created_at' => $t]);
        Monarch::audit($r, 'ticket.create', 'ticket', $id);
        return response()->json(['id' => $id]);
    }
    public function ticketMessage(Request $r, $id)
    {
        if ($g = $this->gate($r, 'support')) return $g;
        $tk = $this->ownTicket($id, $this->mid($r));
        if (!$tk) return $this->nf();
        $body = trim((string) $r->input('body', ''));
        if ($body === '') return $this->bad('empty');
        DB::table('ticket_messages')->insert(['ticket_id' => $tk->id, 'user_id' => $r->attributes->get('user')->id, 'author_role' => 'merchant', 'body' => mb_substr($body, 0, 4000), 'created_at' => Monarch::now()]);
        DB::table('tickets')->where('id', $tk->id)->update(['status' => $tk->channel === 'merchant' ? 'pending' : 'open', 'updated_at' => Monarch::now()]);
        return response()->json(['ok' => true]);
    }
    public function updateTicket(Request $r, $id)
    {
        if ($g = $this->gate($r, 'support')) return $g;
        $tk = $this->ownTicket($id, $this->mid($r));
        if (!$tk || $tk->channel !== 'merchant') return $this->nf();
        $st = in_array($r->input('status'), ['open', 'pending', 'closed'], true) ? $r->input('status') : 'closed';
        DB::table('tickets')->where('id', $tk->id)->update(['status' => $st, 'updated_at' => Monarch::now()]);
        return response()->json(['ok' => true]);
    }

    // ───────── Employees (store owner only) ─────────
    public function employees(Request $r)
    {
        if ($g = $this->ownerOnly($r)) return $g;
        return response()->json(['permissions' => Access::EMPLOYEE_PERMS, 'rows' => array_map(function ($e) { $e->permissions = Monarch::J($e->permissions, []) ?: []; return $e; },
            DB::select('SELECT e.id, e.user_id, e.branch_id, e.permissions, e.active, e.created_at, u.name, u.email, u.phone, u.last_seen_at, b.name_ar branch FROM merchant_employees e JOIN users u ON u.id=e.user_id LEFT JOIN branches b ON b.id=e.branch_id WHERE e.merchant_id=? ORDER BY e.id', [$this->mid($r)]))]);
    }
    public function createEmployee(Request $r)
    {
        if ($g = $this->ownerOnly($r)) return $g;
        $mid = $this->mid($r); $b = $r->all();
        $email = mb_strtolower(trim((string) ($b['email'] ?? '')));
        if (empty($b['name']) || !filter_var($email, FILTER_VALIDATE_EMAIL) || mb_strlen((string) ($b['password'] ?? '')) < 8) return $this->bad();
        if (DB::table('users')->where('email', $email)->exists() || (!empty($b['phone']) && DB::table('users')->where('phone', $b['phone'])->exists())) return $this->bad('exists', 409);
        if (!empty($b['branch_id']) && !$this->own('branches', $b['branch_id'], $mid)) return $this->bad('branch_invalid');
        try { UsageService::assertActive($mid, 'staff.accounts.limit', (int) DB::table('merchant_employees')->where('merchant_id', $mid)->where('active', 1)->count() + 1); }
        catch (\RuntimeException $e) { return response()->json(['error' => 'subscription_limit_exceeded', 'feature' => 'staff.accounts.limit'], 409); }
        $perms = array_values(array_intersect((array) ($b['permissions'] ?? ['redeem']), Access::EMPLOYEE_PERMS));
        $t = Monarch::now();
        $id = DB::transaction(function () use ($b, $email, $mid, $perms, $t) {
            $uid = DB::table('users')->insertGetId(['role' => 'merchant', 'name' => mb_substr($b['name'], 0, 80), 'email' => $email, 'phone' => ($b['phone'] ?? null) ?: null, 'password_hash' => Passwords::hash($b['password']), 'merchant_id' => $mid, 'permissions' => '[]', 'employee_branch_id' => ($b['branch_id'] ?? null) ?: null, 'created_at' => $t]);
            return DB::table('merchant_employees')->insertGetId(['merchant_id' => $mid, 'user_id' => $uid, 'branch_id' => ($b['branch_id'] ?? null) ?: null, 'permissions' => json_encode($perms), 'active' => 1, 'created_at' => $t]);
        });
        Monarch::audit($r, 'employee.create', 'merchant_employee', $id, ['email' => $email, 'permissions' => $perms]);
        return response()->json(['id' => $id]);
    }
    public function updateEmployee(Request $r, $id)
    {
        if ($g = $this->ownerOnly($r)) return $g;
        $mid = $this->mid($r);
        $e = DB::selectOne('SELECT * FROM merchant_employees WHERE id=? AND merchant_id=?', [$id, $mid]);
        if (!$e) return $this->nf();
        $b = $r->all(); $set = []; $uset = [];
        if (array_key_exists('permissions', $b)) $set['permissions'] = json_encode(array_values(array_intersect((array) $b['permissions'], Access::EMPLOYEE_PERMS)));
        if (array_key_exists('branch_id', $b)) { if ($b['branch_id'] && !$this->own('branches', $b['branch_id'], $mid)) return $this->bad('branch_invalid'); $set['branch_id'] = $b['branch_id'] ?: null; $uset['employee_branch_id'] = $set['branch_id']; }
        if (array_key_exists('active', $b)) $set['active'] = empty($b['active']) ? 0 : 1;
        if (!empty($b['name'])) $uset['name'] = mb_substr($b['name'], 0, 80);
        if (array_key_exists('phone', $b)) {
            $ph = trim((string) $b['phone']) ?: null;
            if ($ph && DB::table('users')->where('phone', $ph)->where('id', '!=', $e->user_id)->exists()) return $this->bad('exists', 409);
            $uset['phone'] = $ph;
        }
        if (!empty($b['password'])) { if (mb_strlen((string) $b['password']) < 8) return $this->bad('weak_password'); $uset['password_hash'] = Passwords::hash($b['password']); }
        if ($set) DB::table('merchant_employees')->where('id', $e->id)->update($set);
        if ($uset) DB::table('users')->where('id', $e->user_id)->update($uset);
        if (isset($set['active']) && !$set['active'] || !empty($b['password']) || isset($set['permissions'])) Access::destroyUserSessions($e->user_id);
        Monarch::audit($r, 'employee.update', 'merchant_employee', $e->id, ['fields' => array_values(array_filter(array_keys($b), fn ($k) => $k !== 'password'))]);
        return response()->json(['ok' => true]);
    }
    public function deleteEmployee(Request $r, $id)
    {
        if ($g = $this->ownerOnly($r)) return $g;
        $e = DB::selectOne('SELECT * FROM merchant_employees WHERE id=? AND merchant_id=?', [$id, $this->mid($r)]);
        if (!$e) return $this->nf();
        Access::destroyUserSessions($e->user_id);
        // keep the user row (redemptions reference it as redeemed_by) but disable it permanently
        DB::transaction(function () use ($e) {
            DB::table('merchant_employees')->where('id', $e->id)->delete();
            DB::table('users')->where('id', $e->user_id)->update(['status' => 'disabled', 'email' => null, 'phone' => null, 'password_hash' => null, 'deleted_at' => Monarch::now()]);
        });
        Monarch::audit($r, 'employee.delete', 'merchant_employee', $e->id);
        return response()->json(['ok' => true]);
    }

    // ───────── Registration documents (store owner) ─────────
    public function documents(Request $r)
    {
        if ($g = $this->ownerOnly($r)) return $g;
        return response()->json(DB::select('SELECT id, kind, original_name, status, review_note, reviewed_at, created_at FROM merchant_documents WHERE merchant_id=? ORDER BY id DESC', [$this->mid($r)]));
    }
    public function uploadDocument(Request $r)
    {
        if ($g = $this->ownerOnly($r)) return $g;
        $f = $r->file('file'); $kind = (string) $r->input('kind', 'other');
        if (!in_array($kind, ['commercial_register', 'license', 'id', 'other'], true) || !$f || !$f->isValid()) return $this->bad('invalid_file');
        if ($f->getSize() > 10 * 1024 * 1024) return $this->bad('file_too_large', 413);
        $mime = (string) $f->getMimeType();
        $ext = ['application/pdf' => 'pdf', 'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'][$mime] ?? null;
        if (!$ext) return $this->bad('invalid_file');
        if (DB::table('merchant_documents')->where('merchant_id', $this->mid($r))->count() >= 20) return $this->bad('too_many', 409);
        $name = bin2hex(random_bytes(12)) . '.' . $ext; $orig = mb_substr($f->getClientOriginalName(), 0, 120);
        $f->move(storage_path('app/private/documents'), $name);
        $id = DB::table('merchant_documents')->insertGetId(['merchant_id' => $this->mid($r), 'kind' => $kind, 'file' => $name, 'original_name' => $orig, 'status' => 'pending', 'created_at' => Monarch::now()]);
        Monarch::audit($r, 'document.upload', 'merchant_document', $id, ['kind' => $kind]);
        return response()->json(['id' => $id]);
    }
    public function documentFile(Request $r, $id)
    {
        if ($g = $this->ownerOnly($r)) return $g;
        $d = DB::selectOne('SELECT * FROM merchant_documents WHERE id=? AND merchant_id=?', [$id, $this->mid($r)]);
        $p = $d ? storage_path('app/private/documents/' . basename($d->file)) : null;
        if (!$p || !is_file($p)) return $this->nf();
        return response()->file($p);
    }
    public function deleteDocument(Request $r, $id)
    {
        if ($g = $this->ownerOnly($r)) return $g;
        $d = DB::selectOne("SELECT * FROM merchant_documents WHERE id=? AND merchant_id=? AND status!='approved'", [$id, $this->mid($r)]);
        if (!$d) return $this->nf();
        @unlink(storage_path('app/private/documents/' . basename($d->file)));
        DB::table('merchant_documents')->where('id', $d->id)->delete();
        Monarch::audit($r, 'document.delete', 'merchant_document', $d->id);
        return response()->json(['ok' => true]);
    }
}
