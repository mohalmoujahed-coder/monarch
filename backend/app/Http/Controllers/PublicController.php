<?php
namespace App\Http\Controllers;

use App\Services\OtpService;
use App\Support\Access;
use App\Support\Monarch;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** Customer app API (/api/public/*) — same paths and response shapes as the original platform, plus OTP & account deletion. */
class PublicController extends Controller
{
    private const EVENT_TYPES = ['app_open', 'offer_view', 'vendor_view', 'search', 'banner_imp', 'banner_click', 'share', 'section_view', 'set_location', 'call', 'directions'];
    private const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    private function cust(Request $r) { $u = $r->attributes->get('user'); return ($u && $u->role === 'customer') ? $u : null; }
    private function unauth() { return response()->json(['error' => 'unauthorized'], 401); }
    private function offerBySlug($s) { return DB::selectOne('SELECT * FROM offers WHERE slug=?', [(string) ($s ?? '')]); }
    private function merchantBySlug($s) { return DB::selectOne('SELECT * FROM merchants WHERE slug=?', [(string) ($s ?? '')]); }
    private function userDTO($u): array
    {
        return [
            'id' => $u->id, 'name' => $u->name, 'phone' => $u->phone, 'email' => $u->email,
            'age' => isset($u->age) ? ($u->age === null ? null : (int) $u->age) : null,
            'gender' => $u->gender ?? null,
            'registered' => $this->isComplete($u),
            'verified' => (bool) ($u->phone_verified_at ?? null),
            'locality' => $u->locality_id, 'since' => $u->created_at,
        ];
    }

    /** A finished account: verified phone plus name, age and gender. Password is not part of it. */
    private function isComplete($u): bool
    {
        return $u
            && !empty($u->phone_verified_at)
            && trim((string) ($u->name ?? '')) !== ''
            && isset($u->age) && $u->age !== null && (int) $u->age >= 13
            && in_array($u->gender ?? null, ['male', 'female'], true);
    }

    private function accountRequired($u)
    {
        return $this->isComplete($u) ? null : response()->json(['error' => 'account_required'], 403);
    }

    public function bootstrap() { return response()->json(Monarch::cachedCatalog()); }

    /** Anonymous device session → real customer row (counts toward users / DAU / MAU). */
    public function session(Request $r)
    {
        $device = mb_substr((string) $r->input('device', ''), 0, 64);
        if (!preg_match('/^[A-Za-z0-9_-]{8,64}$/', $device)) return response()->json(['error' => 'bad_device'], 400);
        $u = DB::selectOne('SELECT * FROM users WHERE device_id=?', [$device]);
        if (!$u) {
            $loc = $r->input('locality') ? DB::table('geo')->where('id', (int) $r->input('locality'))->value('id') : null;
            $id = DB::table('users')->insertGetId(['role' => 'customer', 'name' => null, 'device_id' => $device, 'locality_id' => $loc, 'lang' => $r->input('lang') === 'en' ? 'en' : 'ar', 'permissions' => '[]', 'created_at' => Monarch::now(), 'last_seen_at' => Monarch::now()]);
            $u = DB::selectOne('SELECT * FROM users WHERE id=?', [$id]);
        }
        if ($u->role !== 'customer') return response()->json(['error' => 'forbidden'], 403);
        if ($u->status !== 'active') return response()->json(['error' => $u->status], 403);
        return response()->json(['token' => Access::createSession($u, $r), 'user' => $this->userDTO($u)]);
    }

    /** Whether this phone already belongs to a live customer. The app branches to login or sign-up before the OTP. */
    public function authStart(Request $r)
    {
        $phone = OtpService::normalizePhone($r->input('phone'));
        if (!$phone) return response()->json(['error' => 'invalid'], 400);
        $exists = DB::table('users')->where('role', 'customer')->where('phone', $phone)->whereNull('deleted_at')->exists();
        return response()->json(['exists' => $exists, 'otp_enabled' => Monarch::otpEnabled()]);
    }

    /** Upgrade the device session after a verify-OTP. No password: name, age and gender finish the account. */
    public function register(Request $r)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        $name = trim((string) $r->input('name', ''));
        $phone = OtpService::normalizePhone($r->input('phone'));
        $age = (int) $r->input('age');
        $gender = (string) $r->input('gender', '');
        if ($name === '' || mb_strlen($name) > 80 || !$phone || $age < 13 || $age > 100 || !in_array($gender, ['male', 'female'], true)) return response()->json(['error' => 'invalid'], 400);
        if (Monarch::otpEnabled()) {
            $p = OtpService::consume($r->input('otp_token'), 'verify');
            if ($p !== $phone) return response()->json(['error' => 'otp_required'], 400);
        }
        $clash = DB::selectOne('SELECT id FROM users WHERE phone=? AND id!=? AND deleted_at IS NULL', [$phone, $u->id]);
        if ($clash) return response()->json(['error' => 'exists'], 409);
        DB::table('users')->where('id', $u->id)->update([
            'name' => mb_substr($name, 0, 80), 'phone' => $phone, 'age' => $age, 'gender' => $gender,
            'phone_verified_at' => Monarch::now(), 'password_hash' => null,
        ]);
        return response()->json(['user' => $this->userDTO(DB::selectOne('SELECT * FROM users WHERE id=?', [$u->id]))]);
    }

    public function login(Request $r)
    {
        $ident = trim((string) $r->input('phone', ''));
        $phone = OtpService::normalizePhone($ident) ?? $ident;
        $key = 'c:' . Monarch::ip($r) . $ident;
        if (Access::guardBlocked($key)) return response()->json(['error' => 'too_many'], 429);
        $u = DB::selectOne("SELECT * FROM users WHERE role='customer' AND deleted_at IS NULL AND (phone=? OR phone=? OR email=?)", [$phone, $ident, mb_strtolower($ident)]);
        $ok = $u && Access::checkPassword($u, (string) $r->input('password', ''));
        Access::logLogin($u, $ident, (bool) $ok, $r);
        if (!$ok) { Access::guardFail($key); return response()->json(['error' => 'invalid_credentials'], 401); }
        if ($u->status !== 'active') return response()->json(['error' => $u->status], 403);
        Access::guardOk($key);
        return $this->finishLogin($r, $u);
    }
    /** Password-less login with a verified OTP (purpose=login). */
    public function loginOtp(Request $r)
    {
        $phone = OtpService::normalizePhone($r->input('phone'));
        if (!$phone) return response()->json(['error' => 'invalid'], 400);
        if (Monarch::otpEnabled() && OtpService::consume($r->input('otp_token'), 'login') !== $phone) {
            return response()->json(['error' => 'otp_required'], 400);
        }
        $u = DB::selectOne("SELECT * FROM users WHERE role='customer' AND phone=? AND deleted_at IS NULL", [$phone]);
        Access::logLogin($u, $phone, (bool) $u, $r);
        if (!$u) return response()->json(['error' => 'invalid_credentials'], 401);
        if ($u->status !== 'active') return response()->json(['error' => $u->status], 403);
        if (!$u->phone_verified_at) DB::table('users')->where('id', $u->id)->update(['phone_verified_at' => Monarch::now()]);
        $u = DB::selectOne('SELECT * FROM users WHERE id=?', [$u->id]);
        return $this->finishLogin($r, $u);
    }
    private function finishLogin(Request $r, $u)
    {
        $cur = $this->cust($r);
        if ($cur && $cur->id !== $u->id) { // merge the anonymous device's favorites into the account
            DB::statement('INSERT IGNORE INTO favorites(user_id,offer_id,created_at) SELECT ?,offer_id,created_at FROM favorites WHERE user_id=?', [$u->id, $cur->id]);
            Access::destroySession($r->attributes->get('token'));
        }
        return response()->json(['token' => Access::createSession($u, $r), 'user' => $this->userDTO($u)]);
    }

    public function me(Request $r)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        $now = Monarch::now();
        $hidden = \App\Services\Monetization\VisibilityService::hiddenMerchantIds();
        $favs = [];
        foreach (DB::select("SELECT o.slug, o.merchant_id FROM favorites f JOIN offers o ON o.id=f.offer_id WHERE f.user_id=? AND o.status='active' AND o.starts_at<=? AND o.ends_at>? ORDER BY f.created_at DESC", [$u->id, $now, $now]) as $row) {
            if (!isset($hidden[(int) $row->merchant_id])) $favs[] = $row->slug;
        }
        $claims = DB::select('SELECT c.code, c.status, c.created_at, c.redeemed_at, o.ends_at expires, o.slug offer, CAST(o.old_price AS SIGNED)-CAST(o.price AS SIGNED) saved, m.name_ar, m.name_en, o.title_ar, o.title_en
            FROM claims c JOIN offers o ON o.id=c.offer_id JOIN merchants m ON m.id=c.merchant_id WHERE c.user_id=? ORDER BY c.created_at DESC LIMIT 100', [$u->id]);
        $saved = 0;
        foreach ($claims as $c) if ($c->status === 'redeemed') $saved += $c->saved;
        $unread = count(array_filter($this->userNotifs($u), fn ($n) => !$n->read_at));
        return response()->json(['user' => $this->userDTO($u), 'favs' => $favs, 'claims' => $claims, 'saved' => $saved, 'unread' => $unread]);
    }
    public function updateMe(Request $r)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        if ($r->exists('locality')) {
            $g = $r->input('locality') ? DB::table('geo')->where('id', (int) $r->input('locality'))->value('id') : null;
            DB::table('users')->where('id', $u->id)->update(['locality_id' => $g]);
        }
        if ($r->input('name')) DB::table('users')->where('id', $u->id)->update(['name' => mb_substr((string) $r->input('name'), 0, 80)]);
        if ($r->exists('age')) {
            $age = (int) $r->input('age');
            if ($age < 13 || $age > 100) return response()->json(['error' => 'invalid'], 400);
            DB::table('users')->where('id', $u->id)->update(['age' => $age]);
        }
        if ($r->exists('gender')) {
            $gender = (string) $r->input('gender');
            if (!in_array($gender, ['male', 'female'], true)) return response()->json(['error' => 'invalid'], 400);
            DB::table('users')->where('id', $u->id)->update(['gender' => $gender]);
        }
        if ($r->input('lang')) DB::table('users')->where('id', $u->id)->update(['lang' => $r->input('lang') === 'en' ? 'en' : 'ar']);
        return response()->json(['ok' => true, 'user' => $this->userDTO(DB::selectOne('SELECT * FROM users WHERE id=?', [$u->id]))]);
    }
    /**
     * Account deletion. A complete account confirms by typing the word حذف.
     * Personal data is erased; coupons/financial records stay (anonymised) so merchant ledgers remain correct.
     */
    public function deleteMe(Request $r)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        if ($g = $this->accountRequired($u)) return $g;
        if ((string) $r->input('confirm') !== 'حذف') return response()->json(['error' => 'confirm_required'], 400);
        DB::transaction(function () use ($u) {
            DB::table('favorites')->where('user_id', $u->id)->delete();
            DB::table('device_tokens')->where('user_id', $u->id)->delete();
            DB::table('notification_reads')->where('user_id', $u->id)->delete();
            DB::table('users')->where('id', $u->id)->update(['name' => null, 'email' => null, 'phone' => null, 'age' => null, 'gender' => null, 'password_hash' => null, 'phone_verified_at' => null, 'device_id' => null, 'locality_id' => null, 'status' => 'disabled', 'deleted_at' => Monarch::now()]);
        });
        Access::destroyUserSessions($u->id);
        DB::table('audit_log')->insert(['user_id' => $u->id, 'action' => 'account.delete', 'entity' => 'user', 'entity_id' => (string) $u->id, 'details' => null, 'ip' => Monarch::ip($r), 'created_at' => Monarch::now()]);
        return response()->json(['ok' => true]);
    }

    /** Behavioural events → analytics (views, searches, banner impressions…). */
    public function events(Request $r)
    {
        $list = array_slice(is_array($r->input('events')) ? $r->input('events') : [], 0, 50);
        $u = $this->cust($r); $uid = $u->id ?? null; $loc = $u->locality_id ?? null; $t = Monarch::now(); $rows = [];
        foreach ($list as $e) {
            if (!is_array($e) || !in_array($e['type'] ?? null, self::EVENT_TYPES, true)) continue;
            $oid = null; $mid = null;
            if (!empty($e['offer']) && ($o = $this->offerBySlug($e['offer']))) { $oid = $o->id; $mid = $o->merchant_id; }
            if (!empty($e['vendor']) && !$mid && ($m = $this->merchantBySlug($e['vendor']))) $mid = $m->id;
            $rows[] = ['type' => $e['type'], 'user_id' => $uid, 'offer_id' => $oid, 'merchant_id' => $mid, 'banner_id' => !empty($e['banner']) ? ((int) $e['banner'] ?: null) : null, 'locality_id' => $loc, 'meta' => !empty($e['meta']) ? mb_substr(json_encode($e['meta'], JSON_UNESCAPED_UNICODE), 0, 300) : null, 'created_at' => $t];
        }
        if ($rows) DB::table('events')->insert($rows);
        return response()->json(['ok' => true]);
    }

    public function favorites(Request $r)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        if ($g = $this->accountRequired($u)) return $g;
        $o = $this->offerBySlug($r->input('offer'));
        if (!$o) return response()->json(['error' => 'not_found'], 404);
        if ($r->input('on')) DB::statement('INSERT IGNORE INTO favorites(user_id,offer_id,created_at) VALUES(?,?,?)', [$u->id, $o->id, Monarch::now()]);
        else DB::table('favorites')->where('user_id', $u->id)->where('offer_id', $o->id)->delete();
        return response()->json(['ok' => true]);
    }

    private function genCode(): string
    {
        $b = random_bytes(8); $s = 'MON-';
        for ($i = 0; $i < 8; $i++) $s .= ($i === 4 ? '-' : '') . self::ALPH[ord($b[$i]) % 32];
        return $s;
    }
    /** Claim an offer → unique server-generated coupon code (redeemed later by the merchant, once). */
    public function claim(Request $r)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        if ($g = $this->accountRequired($u)) return $g;
        $t = Monarch::now();
        $o = $this->offerBySlug($r->input('offer'));
        if (!$o || $o->status !== 'active' || $o->starts_at > $t || $o->ends_at <= $t) return response()->json(['error' => 'unavailable'], 404);
        $m = DB::selectOne('SELECT * FROM merchants WHERE id=?', [$o->merchant_id]);
        if (!$m || $m->status !== 'active') return response()->json(['error' => 'unavailable'], 404);
        if (!\App\Services\Monetization\VisibilityService::isPublic((int) $m->id)) return response()->json(['error' => 'unavailable'], 404);
        try {
        $res = DB::transaction(function () use ($o, $u, $t) {
            DB::selectOne('SELECT id FROM offers WHERE id=? FOR UPDATE', [$o->id]); // serialise claims per offer (max_claims cannot be exceeded)
            $prior = DB::selectOne('SELECT id, code, status FROM claims WHERE offer_id=? AND user_id=? LIMIT 1', [$o->id, $u->id]);
            if ($prior) throw new \RuntimeException('already_claimed');
            if ($o->max_claims && DB::table('claims')->where('offer_id', $o->id)->count() >= $o->max_claims) return null;
            do { $code = $this->genCode(); } while (DB::table('claims')->where('code', $code)->exists());
            $branch = DB::table('branches')->where('merchant_id', $o->merchant_id)->orderBy('id')->value('id');
            $cid = DB::table('claims')->insertGetId(['code' => $code, 'offer_id' => $o->id, 'user_id' => $u->id, 'merchant_id' => $o->merchant_id, 'branch_id' => $o->branch_id ?: $branch, 'status' => 'claimed', 'created_at' => $t]);
            try {
                DB::table('offer_user_claim_locks')->insert(['offer_id' => $o->id, 'user_id' => $u->id, 'canonical_claim_id' => $cid, 'created_at' => $t]);
            } catch (\Illuminate\Database\UniqueConstraintViolationException $e) {
                throw new \RuntimeException('already_claimed');
            }
            $soldOut = (bool) ($o->max_claims && DB::table('claims')->where('offer_id', $o->id)->count() >= $o->max_claims);
            return ['code' => $code, 'expires' => $o->ends_at, 'sold_out' => $soldOut];
        });
        } catch (\RuntimeException $e) {
            if ($e->getMessage() === 'already_claimed') return response()->json(['error' => 'already_claimed'], 409);
            throw $e;
        }
        if (!$res) return response()->json(['error' => 'sold_out'], 409);
        $soldOut = !empty($res['sold_out']);
        unset($res['sold_out']);
        if ($soldOut) Monarch::bustAvailability();
        return response()->json($res);
    }
    /** The customer's own coupon (for the QR screen): live status straight from the server. */
    public function claimShow(Request $r, string $code)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        if ($g = $this->accountRequired($u)) return $g;
        $c = DB::selectOne('SELECT c.code, c.status, c.created_at, c.redeemed_at, c.cancel_reason, o.slug offer, o.title_ar, o.title_en, o.price, o.old_price, o.ends_at expires, m.slug vendor, m.name_ar, m.name_en, b.name_ar branch_ar, b.name_en branch_en
            FROM claims c JOIN offers o ON o.id=c.offer_id JOIN merchants m ON m.id=c.merchant_id LEFT JOIN branches b ON b.id=c.branch_id WHERE c.code=? AND c.user_id=?', [strtoupper(trim($code)), $u->id]);
        if (!$c) return response()->json(['error' => 'not_found'], 404);
        return response()->json($c);
    }

    /** Notifications targeted at this user (all / their city / their interests / direct). */
    private function userNotifs($u): array
    {
        $rows = DB::select('SELECT n.*, (SELECT read_at FROM notification_reads r WHERE r.notification_id=n.id AND r.user_id=?) read_at,
              EXISTS(SELECT 1 FROM notification_reads r WHERE r.notification_id=n.id AND r.user_id=?) targeted
            FROM notifications n WHERE n.created_at>=? ORDER BY n.created_at DESC LIMIT 60', [$u->id, $u->id, min($u->created_at, Monarch::now()) - 30 * 86400000]);
        return array_slice(array_values(array_filter($rows, fn ($n) => $n->target_type === 'all' || $n->targeted)), 0, 30);
    }
    public function notifications(Request $r)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        $now = Monarch::now();
        $hidden = \App\Services\Monetization\VisibilityService::hiddenMerchantIds();
        $notes = $this->userNotifs($u);
        $offers = [];
        $ids = array_values(array_unique(array_filter(array_map(fn ($n) => (int) ($n->offer_id ?? 0), $notes))));
        if ($ids) {
            $ph = implode(',', array_fill(0, count($ids), '?'));
            foreach (DB::select("SELECT id, slug, merchant_id, status, starts_at, ends_at FROM offers WHERE id IN ($ph)", $ids) as $o) {
                $live = $o->status === 'active' && (int) $o->starts_at <= $now && (int) $o->ends_at > $now && !isset($hidden[(int) $o->merchant_id]);
                $offers[(int) $o->id] = $live ? $o->slug : null;
            }
        }
        return response()->json(array_map(fn ($n) => ['id' => $n->id, 'kind' => $n->kind, 'title' => ['ar' => $n->title_ar, 'en' => $n->title_en ?: $n->title_ar], 'body' => ['ar' => $n->body_ar, 'en' => $n->body_en ?: $n->body_ar], 'offer' => $offers[$n->offer_id] ?? null, 'at' => $n->created_at, 'read' => (bool) $n->read_at], $notes));
    }
    public function notificationsRead(Request $r)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        $ids = array_filter(array_map('intval', (array) $r->input('ids', [])));
        foreach ($ids as $id) DB::statement('INSERT INTO notification_reads(notification_id,user_id,read_at) VALUES(?,?,?) ON DUPLICATE KEY UPDATE read_at=VALUES(read_at)', [$id, $u->id, Monarch::now()]);
        return response()->json(['ok' => true]);
    }
    /** Push registration (FCM) — the token is stored so notifications can also be delivered as push messages. */
    public function deviceToken(Request $r)
    {
        $u = $r->attributes->get('user');
        if (!$u) return $this->unauth();
        $tok = (string) $r->input('token', '');
        $pf = in_array($r->input('platform'), ['android', 'ios', 'web'], true) ? $r->input('platform') : 'android';
        if (strlen($tok) < 20 || strlen($tok) > 255) return response()->json(['error' => 'invalid'], 400);
        DB::statement('INSERT INTO device_tokens(user_id,token,platform,created_at,last_used_at) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE user_id=VALUES(user_id), platform=VALUES(platform), last_used_at=VALUES(last_used_at)', [$u->id, $tok, $pf, Monarch::now(), Monarch::now()]);
        return response()->json(['ok' => true]);
    }

    public function review(Request $r)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        $m = $this->merchantBySlug($r->input('vendor')); $rating = (int) round((float) $r->input('rating'));
        if (!$m || $rating < 1 || $rating > 5) return response()->json(['error' => 'invalid'], 400);
        if (!\App\Services\Monetization\VisibilityService::isPublic((int) $m->id)) return response()->json(['error' => 'unavailable'], 404);
        // genuine reviews only: the customer must have redeemed at least one coupon at this store
        if (!DB::table('claims')->where('merchant_id', $m->id)->where('user_id', $u->id)->where('status', 'redeemed')->exists()) return response()->json(['error' => 'not_eligible'], 403);
        if (DB::table('reviews')->where('merchant_id', $m->id)->where('user_id', $u->id)->where('created_at', '>', Monarch::now() - 86400000)->exists()) return response()->json(['error' => 'too_many'], 429);
        DB::table('reviews')->insert(['merchant_id' => $m->id, 'user_id' => $u->id, 'rating' => $rating, 'text' => mb_substr((string) $r->input('text', ''), 0, 600), 'created_at' => Monarch::now()]);
        return response()->json(['ok' => true]);
    }
    public function reviews(string $vendor)
    {
        $m = $this->merchantBySlug($vendor);
        if (!$m || !\App\Services\Monetization\VisibilityService::isPublic((int) $m->id)) return response()->json([]);
        return response()->json(DB::select('SELECT r.id, r.rating, r.text, r.reply, r.created_at, u.name FROM reviews r LEFT JOIN users u ON u.id=r.user_id WHERE r.merchant_id=? AND r.hidden=0 ORDER BY r.created_at DESC LIMIT 20', [$m->id]));
    }

    /** Support / complaints / inquiries (to the platform or to a merchant). */
    public function ticket(Request $r)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        $kind = in_array($r->input('kind'), ['complaint', 'support', 'inquiry', 'report'], true) ? $r->input('kind') : 'support';
        $m = $r->input('vendor') ? $this->merchantBySlug($r->input('vendor')) : null;
        $channel = $r->input('channel') === 'merchant' && $m ? 'merchant' : 'admin';
        $body = mb_substr(trim((string) $r->input('body', '')), 0, 2000);
        if ($body === '') return response()->json(['error' => 'empty'], 400);
        $t = Monarch::now();
        $id = DB::table('tickets')->insertGetId(['kind' => $kind, 'channel' => $channel, 'from_user_id' => $u->id, 'merchant_id' => $m->id ?? null, 'subject' => mb_substr((string) $r->input('subject', ''), 0, 140) ?: mb_substr($body, 0, 60), 'status' => 'open', 'priority' => $kind === 'complaint' ? 'high' : 'normal', 'created_at' => $t, 'updated_at' => $t]);
        DB::table('ticket_messages')->insert(['ticket_id' => $id, 'user_id' => $u->id, 'author_role' => 'customer', 'body' => $body, 'created_at' => $t]);
        return response()->json(['id' => $id]);
    }
    public function tickets(Request $r)
    {
        if (!($u = $this->cust($r))) return $this->unauth();
        $ts = DB::select('SELECT * FROM tickets WHERE from_user_id=? ORDER BY updated_at DESC LIMIT 30', [$u->id]);
        return response()->json(array_map(function ($t) {
            $t->messages = array_map(fn ($m) => ['role' => $m->author_role, 'body' => $m->body, 'at' => $m->created_at], DB::select('SELECT * FROM ticket_messages WHERE ticket_id=? ORDER BY id', [$t->id]));
            return $t;
        }, $ts));
    }
}
