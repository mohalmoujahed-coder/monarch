<?php
namespace App\Http\Controllers;

use App\Services\OtpService;
use App\Support\Access;
use App\Support\Monarch;
use App\Support\Passwords;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/** Dashboard/merchant-app authentication, OTP, password reset, shared geography/category lists and uploads. */
class AuthController extends Controller
{
    private const PORTAL_ROLES = ['admin' => ['super_admin', 'admin'], 'merchant' => ['merchant']];

    public function login(Request $r)
    {
        $id = mb_strtolower(trim((string) $r->input('identifier', '')));
        $portal = (string) $r->input('portal', '');
        $key = Monarch::ip($r) . ':' . $id;
        if (Access::guardBlocked($key)) return response()->json(['error' => 'too_many_attempts'], 429);
        $u = DB::selectOne('SELECT * FROM users WHERE (LOWER(email)=? OR phone=?) AND deleted_at IS NULL', [$id, $id]);
        $ok = $u && in_array($u->role, self::PORTAL_ROLES[$portal] ?? [], true) && Access::checkPassword($u, (string) $r->input('password', ''));
        if (!$ok) { Access::guardFail($key); Access::logLogin($u, $id, false, $r); return response()->json(['error' => 'invalid_credentials'], 401); }
        if ($u->status !== 'active') { Access::logLogin($u, $id, false, $r); return response()->json(['error' => 'account_' . $u->status], 403); }
        if ($u->role === 'merchant') {
            $m = DB::selectOne('SELECT status FROM merchants WHERE id=?', [$u->merchant_id]);
            if ($m && in_array($m->status, ['suspended', 'rejected'], true)) { Access::logLogin($u, $id, false, $r); return response()->json(['error' => 'store_' . $m->status], 403); }
            $emp = DB::selectOne('SELECT active FROM merchant_employees WHERE user_id=?', [$u->id]);
            if ($emp && !$emp->active) { Access::logLogin($u, $id, false, $r); return response()->json(['error' => 'account_disabled'], 403); }
        }
        Access::guardOk($key); Access::logLogin($u, $id, true, $r);
        return response()->json(['token' => Access::createSession($u, $r), 'user' => ['id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'role' => $u->role, 'is_owner' => (bool) $u->is_owner]]);
    }

    public function logout(Request $r)
    {
        $u = $r->attributes->get('user');
        // Drop the device link so the next anonymous session is a guest, not this account again.
        if ($u && ($u->role ?? null) === 'customer') {
            DB::table('users')->where('id', $u->id)->update(['device_id' => null]);
        }
        Access::destroySession($r->attributes->get('token'));
        return response()->json(['ok' => true]);
    }

    public function me(Request $r)
    {
        $u = $r->attributes->get('user');
        if (!$u || $u->role === 'customer') return response()->json(['error' => 'unauthorized'], 401);
        $out = ['id' => $u->id, 'name' => $u->name, 'email' => $u->email, 'phone' => $u->phone, 'role' => $u->role, 'is_owner' => (bool) $u->is_owner, 'permissions' => $u->perms, 'merchant_id' => $u->merchant_id];
        if ($u->role === 'merchant') {
            $e = DB::selectOne('SELECT branch_id, permissions FROM merchant_employees WHERE user_id=?', [$u->id]);
            $out['employee'] = $e ? ['branch_id' => $e->branch_id, 'permissions' => Monarch::J($e->permissions, [])] : null;
        }
        return response()->json($out);
    }

    public function password(Request $r)
    {
        $u = $r->attributes->get('user');
        if (!$u) return response()->json(['error' => 'unauthorized'], 401);
        if (!Passwords::verify((string) $r->input('current', ''), $u->password_hash)) return response()->json(['error' => 'wrong_password'], 400);
        $next = (string) $r->input('next', '');
        if (mb_strlen($next) < 8) return response()->json(['error' => 'weak_password'], 400);
        DB::table('users')->where('id', $u->id)->update(['password_hash' => Passwords::hash($next)]);
        Access::destroyUserSessions($u->id, $r->attributes->get('token'));
        Monarch::audit($r, 'password.change', 'user', $u->id);
        return response()->json(['ok' => true]);
    }

    /** Merchant self-registration → pending approval by an admin. */
    public function registerMerchant(Request $r)
    {
        $b = $r->all();
        if ((Monarch::getSetting('general', [])['allowRegistration'] ?? true) === false) return response()->json(['error' => 'registration_closed'], 403);
        if (empty($b['name_ar']) || empty($b['type']) || empty($b['email']) || empty($b['password']) || mb_strlen((string) $b['password']) < 8 || empty($b['locality_id'])) return response()->json(['error' => 'invalid'], 400);
        if (!in_array($b['type'], ['restaurant', 'cafe', 'store', 'tourism'], true) || !filter_var($b['email'], FILTER_VALIDATE_EMAIL)) return response()->json(['error' => 'invalid'], 400);
        $email = mb_strtolower((string) $b['email']);
        $phone = !empty($b['phone']) ? OtpService::normalizePhone($b['phone']) : null;
        if (DB::selectOne('SELECT 1 x FROM users WHERE LOWER(email)=? OR (phone IS NOT NULL AND phone=?)', [$email, $phone ?? ''])) return response()->json(['error' => 'exists'], 409);
        $loc = DB::selectOne("SELECT * FROM geo WHERE id=? AND level='locality'", [(int) $b['locality_id']]);
        if (!$loc) return response()->json(['error' => 'locality_invalid'], 400);
        $slug = trim(preg_replace('/[^a-z0-9]+/', '-', mb_strtolower((string) ($b['name_en'] ?? 'store'))), '-');
        $slug = substr($slug, 0, 24) ?: 'store';
        while (DB::table('merchants')->where('slug', $slug)->exists()) $slug .= random_int(0, 9);
        $t = Monarch::now(); $st = Monarch::getSetting('general', []);
        $mid = DB::transaction(function () use ($b, $slug, $loc, $t, $st, $email, $phone) {
            $mid = DB::table('merchants')->insertGetId([
                'slug' => $slug, 'type' => $b['type'], 'category' => $b['category'] ?? null, 'sub' => $b['sub'] ?? null, 'name_ar' => mb_substr($b['name_ar'], 0, 120), 'name_en' => mb_substr($b['name_en'] ?? $b['name_ar'], 0, 120),
                'phone' => $phone, 'email' => $email, 'address_ar' => $b['address_ar'] ?? null, 'locality_id' => $loc->id, 'lat' => $loc->lat, 'lng' => $loc->lng, 'hours' => '10:00 – 22:00',
                'logo_text' => mb_substr($b['name_ar'], 0, 1), 'logo_text_en' => mb_substr($b['name_en'] ?? 'M', 0, 1), 'logo_color' => '#2A1458', 'status' => 'pending',
                'commission_rate' => $st['defaultCommission'] ?? 10, 'permissions' => json_encode(Access::MERCHANT_PERMS), 'gallery' => '[]', 'socials' => '{}', 'services' => '[]', 'operating_areas' => '[]', 'created_at' => $t,
            ]);
            DB::table('branches')->insert(['merchant_id' => $mid, 'name_ar' => 'الفرع الرئيسي', 'name_en' => 'Main branch', 'locality_id' => $loc->id, 'address' => $b['address_ar'] ?? null, 'lat' => $loc->lat, 'lng' => $loc->lng, 'active' => 1, 'created_at' => $t]);
            DB::table('users')->insert(['role' => 'merchant', 'name' => $b['contact_name'] ?? $b['name_ar'], 'email' => $email, 'phone' => $phone, 'password_hash' => Passwords::hash($b['password']), 'merchant_id' => $mid, 'permissions' => '[]', 'created_at' => $t]);
            return $mid;
        });
        DB::table('audit_log')->insert(['user_id' => null, 'action' => 'merchant.register', 'entity' => 'merchant', 'entity_id' => (string) $mid, 'details' => json_encode(['name' => $b['name_ar']], JSON_UNESCAPED_UNICODE), 'ip' => Monarch::ip($r), 'created_at' => $t]);
        return response()->json(['ok' => true, 'status' => 'pending']);
    }

    // ───────── OTP ─────────
    public function otpRequest(Request $r)
    {
        $phone = OtpService::normalizePhone($r->input('phone'));
        $purpose = (string) $r->input('purpose', 'verify');
        if (!$phone || !in_array($purpose, OtpService::PURPOSES, true)) return response()->json(['error' => 'invalid'], 400);
        if (!Monarch::otpEnabled()) return response()->json(['ok' => true, 'skipped' => true, 'otp_enabled' => false]);
        // reset / login / delete only for existing accounts — but never reveal whether a number is registered
        $exists = DB::table('users')->where('phone', $phone)->whereNull('deleted_at')->exists();
        if ($purpose === 'verify' && $exists && !$this->isOwnPhone($r, $phone)) return response()->json(['error' => 'exists'], 409);
        if (in_array($purpose, ['reset', 'login', 'delete'], true) && !$exists) return response()->json(['ok' => true, 'expires_in' => (int) config('monarch.otp.ttl', 300)]);
        $res = OtpService::request($phone, $purpose, $r);
        if (!$res['ok']) return response()->json(['error' => $res['error'], 'retry_after' => $res['retry_after'] ?? null], $res['error'] === 'sms_failed' ? 502 : 429);
        unset($res['ok'], $res['code']);
        return response()->json(['ok' => true] + $res);
    }
    private function isOwnPhone(Request $r, string $phone): bool
    {
        $u = $r->attributes->get('user');
        return $u && $u->phone === $phone;
    }
    public function otpVerify(Request $r)
    {
        $phone = OtpService::normalizePhone($r->input('phone'));
        $purpose = (string) $r->input('purpose', 'verify');
        if (!$phone || !in_array($purpose, OtpService::PURPOSES, true) || !$r->input('code')) return response()->json(['error' => 'invalid'], 400);
        $res = OtpService::verify($phone, $purpose, (string) $r->input('code'));
        if (!$res['ok']) return response()->json(['error' => $res['error'], 'left' => $res['left'] ?? null], 400);
        return response()->json(['ok' => true, 'otp_token' => $res['otp_token']]);
    }

    /** Password reset by phone + OTP (customers and merchant accounts; staff passwords are reset by the owner). */
    public function passwordReset(Request $r)
    {
        $phone = OtpService::normalizePhone($r->input('phone'));
        $pw = (string) $r->input('password', '');
        if (!$phone || mb_strlen($pw) < 8) return response()->json(['error' => 'invalid'], 400);
        $proof = OtpService::consume($r->input('otp_token'), 'reset');
        if (!$proof || $proof !== $phone) return response()->json(['error' => 'otp_required'], 400);
        $u = DB::selectOne("SELECT * FROM users WHERE phone=? AND role IN ('customer','merchant') AND deleted_at IS NULL", [$phone]);
        if (!$u) return response()->json(['error' => 'not_found'], 404);
        DB::table('users')->where('id', $u->id)->update(['password_hash' => Passwords::hash($pw), 'phone_verified_at' => $u->phone_verified_at ?: Monarch::now()]);
        Access::destroyUserSessions($u->id);
        DB::table('audit_log')->insert(['user_id' => $u->id, 'action' => 'password.reset', 'entity' => 'user', 'entity_id' => (string) $u->id, 'details' => null, 'ip' => Monarch::ip($r), 'created_at' => Monarch::now()]);
        return response()->json(['ok' => true]);
    }

    // ───────── shared lists ─────────
    public function geoAll(Request $r)
    {
        $u = $r->attributes->get('user');
        $rows = Monarch::geoAll()['rows'];
        if (!$u || $u->role === 'customer') {
            return response()->json(array_values(array_map(fn ($g) => ['id' => $g->id, 'p' => $g->parent_id, 'l' => $g->level, 'ar' => $g->ar, 'en' => $g->en, 'alt' => $g->alt ?: '', 'lat' => $g->lat, 'lng' => $g->lng], array_filter($rows, fn ($g) => $g->active))));
        }
        return response()->json(array_map(fn ($g) => ['id' => $g->id, 'p' => $g->parent_id, 'l' => $g->level, 'ar' => $g->ar, 'en' => $g->en, 'alt' => $g->alt ?: '', 'lat' => $g->lat, 'lng' => $g->lng, 'active' => $g->active], $rows));
    }
    /** Hamza/space-tolerant geography search for the apps (e.g. "ضاحيه قدسيا", "ديرخبية", "Dahiyat"). */
    public function geoSearch(Request $r)
    {
        $q = Monarch::geoNorm($r->query('q'));
        if ($q === '') return response()->json([]);
        $out = [];
        foreach (Monarch::geoAll()['rows'] as $g) {
            if (!$g->active) continue;
            $hay = [Monarch::geoNorm($g->ar), Monarch::geoNorm($g->en)];
            foreach (explode('|', (string) $g->alt) as $a) if ($a !== '') $hay[] = Monarch::geoNorm($a);
            foreach ($hay as $h) if ($h !== '' && str_contains($h, $q)) { $out[] = ['id' => $g->id, 'level' => $g->level, 'ar' => $g->ar, 'en' => $g->en, 'lat' => $g->lat, 'lng' => $g->lng, 'path' => Monarch::pathLabel($g->id), 'pathEn' => Monarch::pathLabel($g->id, 'en')]; break; }
            if (count($out) >= 40) break;
        }
        return response()->json($out);
    }
    public function categories()
    {
        return response()->json(DB::select('SELECT id, section, parent_id, `key`, ar, en, visible FROM categories ORDER BY sort, id'));
    }

    /** Uploads: images & videos (public, /uploads/...) for staff and merchants; PDFs/images as private merchant documents. */
    public function upload(Request $r)
    {
        $f = $r->file('file');
        $maxKb = (int) config('monarch.upload_max_mb', 40) * 1024;
        if (!$f || !$f->isValid()) return response()->json(['error' => 'invalid_file'], 400);
        if ($f->getSize() > $maxKb * 1024) return response()->json(['error' => 'file_too_large'], 413);
        $mime = $f->getMimeType();
        if (!preg_match('#^(image/(jpeg|png|webp|gif)|video/(mp4|webm|quicktime))$#', (string) $mime)) return response()->json(['error' => 'invalid_file'], 400);
        $ext = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif', 'video/mp4' => 'mp4', 'video/webm' => 'webm', 'video/quicktime' => 'mov'][$mime];
        $name = bin2hex(random_bytes(10)) . '.' . $ext;
        $size = $f->getSize();
        $f->move(public_path('uploads'), $name);
        Monarch::audit($r, 'upload', 'file', $name, ['size' => $size, 'type' => $mime]);
        return response()->json(['url' => '/uploads/' . $name, 'type' => str_starts_with($mime, 'video') ? 'video' : 'image']);
    }
}
