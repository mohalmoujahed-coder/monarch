<?php
namespace App\Support;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\RateLimiter;
use Laravel\Sanctum\PersonalAccessToken;

/** Sessions (Sanctum personal access tokens, SHA-256 hashed at rest), roles and permissions. */
final class Access
{
    /** Admin permission catalogue (super_admin implicitly has all). */
    public const PERMISSIONS = [
        'dashboard.view', 'users.view', 'users.manage', 'merchants.view', 'merchants.manage', 'offers.view', 'offers.manage', 'offers.approve',
        'categories.manage', 'geo.manage', 'ads.manage', 'finance.view', 'finance.manage', 'notifications.send', 'support.manage',
        'staff.manage', 'audit.view', 'settings.manage', 'backup.manage',
        'subscriptions.view', 'subscriptions.manage', 'subscriptions.plans.manage', 'subscriptions.payments.review', 'subscriptions.overrides.manage', 'subscriptions.extend',
        'offers.override_quota',
        'commissions.view', 'commissions.manage', 'loyalty.view', 'loyalty.manage', 'loyalty.adjust_points', 'usage.view',
        'monetization.audit.view', 'invoice_reports.view',
    ];
    /** Ready-made admin role presets (owner spec): applied by the staff screen, stored as explicit permissions. */
    public const ROLE_PRESETS = [
        'general_manager' => ['dashboard.view', 'users.view', 'users.manage', 'merchants.view', 'merchants.manage', 'offers.view', 'offers.manage', 'offers.approve', 'offers.override_quota', 'categories.manage', 'geo.manage', 'ads.manage', 'finance.view', 'notifications.send', 'support.manage', 'audit.view', 'subscriptions.view', 'subscriptions.manage', 'subscriptions.plans.manage', 'subscriptions.overrides.manage', 'subscriptions.extend', 'commissions.view', 'loyalty.view', 'usage.view'],
        'finance' => ['dashboard.view', 'merchants.view', 'finance.view', 'finance.manage', 'subscriptions.view', 'subscriptions.payments.review', 'commissions.view', 'commissions.manage', 'invoice_reports.view'],
        'support' => ['dashboard.view', 'users.view', 'merchants.view', 'offers.view', 'support.manage'],
        'merchants' => ['dashboard.view', 'merchants.view', 'merchants.manage', 'offers.view', 'offers.manage', 'offers.approve'],
        'content' => ['dashboard.view', 'offers.view', 'categories.manage', 'geo.manage', 'ads.manage', 'notifications.send'],
        'limited' => ['dashboard.view'],
    ];
    public const MERCHANT_PERMS = ['create_offers' => true, 'auto_publish' => false, 'max_offers' => 50, 'manage_branches' => true, 'export_reports' => true];
    /** Permissions a merchant owner can grant to an employee. */
    public const EMPLOYEE_PERMS = ['redeem', 'claims.view', 'offers.manage', 'branches.manage', 'reports.view', 'reviews.reply', 'support', 'store.edit', 'loyalty.manage', 'subscription.view', 'invoice_reports.enter'];
    private const TTL_DAYS = ['customer' => 180, 'merchant' => 14, 'admin' => 2, 'super_admin' => 2];

    public static function createSession(object $user, Request $req): string
    {
        $u = User::query()->findOrFail($user->id);
        $days = self::TTL_DAYS[$user->role] ?? 2;
        $name = mb_substr($user->role . '|' . Monarch::ip($req) . '|' . Monarch::ua($req), 0, 255);
        return $u->createToken($name, ['*'], now()->addDays($days))->plainTextToken;
    }
    public static function destroySession(?string $token): void
    {
        if ($token && ($t = PersonalAccessToken::findToken($token))) $t->delete();
    }
    public static function destroyUserSessions(int $userId, ?string $exceptToken = null): void
    {
        $q = DB::table('personal_access_tokens')->where('tokenable_type', User::class)->where('tokenable_id', $userId);
        if ($exceptToken && ($t = PersonalAccessToken::findToken($exceptToken))) $q->where('id', '!=', $t->id);
        $q->delete();
    }
    public static function userFromToken(?string $token): ?object
    {
        if (!$token) return null;
        $t = PersonalAccessToken::findToken($token);
        if (!$t || $t->tokenable_type !== User::class) return null;
        if ($t->expires_at && $t->expires_at->isPast()) { $t->delete(); return null; }
        $u = DB::selectOne('SELECT * FROM users WHERE id=?', [$t->tokenable_id]);
        if (!$u || $u->status !== 'active' || $u->deleted_at) return null;
        $u->perms = $u->role === 'super_admin' ? self::PERMISSIONS : (Monarch::J($u->permissions, []) ?: []);
        $u->token_id = $t->id;
        return $u;
    }
    public static function can(?object $user, string $perm): bool
    {
        return $user && ($user->role === 'super_admin' || ($user->role === 'admin' && in_array($perm, $user->perms, true)));
    }

    /** Brute-force guard: 8 failures per key per 15 minutes (same policy as the original platform). */
    public static function guardBlocked(string $key): bool { return RateLimiter::tooManyAttempts('login:' . sha1($key), 8); }
    public static function guardFail(string $key): void { RateLimiter::hit('login:' . sha1($key), 15 * 60); }
    public static function guardOk(string $key): void { RateLimiter::clear('login:' . sha1($key)); }

    public static function logLogin(?object $u, string $identifier, bool $ok, Request $req): void
    {
        DB::table('login_log')->insert(['user_id' => $u->id ?? null, 'identifier' => mb_substr($identifier, 0, 80), 'success' => $ok ? 1 : 0, 'ip' => Monarch::ip($req), 'ua' => Monarch::ua($req), 'created_at' => Monarch::now()]);
    }

    /** Verify a password and transparently upgrade legacy hashes. */
    public static function checkPassword(object $u, ?string $pw): bool
    {
        if (!Passwords::verify($pw, $u->password_hash)) return false;
        if (Passwords::needsRehash($u->password_hash)) DB::table('users')->where('id', $u->id)->update(['password_hash' => Passwords::hash($pw)]);
        return true;
    }
}
