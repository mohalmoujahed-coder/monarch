<?php
namespace App\Services;

use App\Support\Monarch;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * One-time codes for phone verification, OTP login, password reset and account deletion.
 * - codes are 6 digits, valid MONARCH_OTP_TTL seconds (default 300), max 5 wrong attempts, single use
 * - a keyed SHA-256 is stored for verification; an encrypted copy lets staff read the live code
 * - rate limits: 1 code / 60 s and 5 codes / hour per phone, 20 / hour per IP (staff resend bypasses these)
 * - delivery driver: "log" (development — written to storage/logs) or "http" (any SMS gateway with a JSON POST API)
 */
class OtpService
{
    public const PURPOSES = ['verify', 'login', 'reset', 'delete'];

    public static function normalizePhone(?string $p): ?string
    {
        $p = preg_replace('/[^\d+]/', '', strtr((string) $p, ['٠' => '0', '١' => '1', '٢' => '2', '٣' => '3', '٤' => '4', '٥' => '5', '٦' => '6', '٧' => '7', '٨' => '8', '٩' => '9']));
        if ($p === '' || strlen(preg_replace('/\D/', '', $p)) < 8 || strlen($p) > 16) return null;
        return $p;
    }
    private static function digest(string $phone, string $purpose, string $code): string
    {
        return hash_hmac('sha256', "$phone|$purpose|$code", (string) config('app.key'));
    }

    /** @return array{ok: bool, error?: string, retry_after?: int, expires_in?: int, expires_at?: int, dev_code?: string, code?: string} */
    public static function request(string $phone, string $purpose, Request $req, bool $bypassLimits = false): array
    {
        $t = Monarch::now();
        if (!$bypassLimits) {
            $last = DB::table('otp_codes')->where('phone', $phone)->where('purpose', $purpose)->orderByDesc('id')->first();
            if ($last && $t - $last->created_at < 60000) return ['ok' => false, 'error' => 'too_soon', 'retry_after' => (int) ceil((60000 - ($t - $last->created_at)) / 1000)];
            if (DB::table('otp_codes')->where('phone', $phone)->where('created_at', '>', $t - 3600000)->count() >= 5) return ['ok' => false, 'error' => 'too_many'];
            if (DB::table('otp_codes')->where('ip', Monarch::ip($req))->where('created_at', '>', $t - 3600000)->count() >= (int) config('monarch.otp.ip_hourly', 20)) return ['ok' => false, 'error' => 'too_many'];
        }
        $code = str_pad((string) random_int(0, 999999), 6, '0', STR_PAD_LEFT);
        $ttl = (int) config('monarch.otp.ttl', 300);
        $expires = $t + $ttl * 1000;
        $id = DB::table('otp_codes')->insertGetId([
            'phone' => $phone, 'purpose' => $purpose, 'code_hash' => self::digest($phone, $purpose, $code),
            'code_enc' => Crypt::encryptString($code), 'expires_at' => $expires, 'ip' => Monarch::ip($req), 'created_at' => $t,
        ]);
        $sent = self::deliver($phone, $code, $purpose);
        if (!$sent) {
            DB::table('otp_codes')->where('id', $id)->delete();
            return ['ok' => false, 'error' => 'sms_failed'];
        }
        if ($bypassLimits) {
            DB::table('otp_codes')->where('phone', $phone)->whereNull('used_at')->where('id', '!=', $id)->update(['used_at' => $t, 'code_enc' => null]);
        }
        $out = ['ok' => true, 'expires_in' => $ttl, 'expires_at' => $expires];
        if ($bypassLimits) $out['code'] = $code;
        // development only: expose the code so the apps can be tested without an SMS provider — never in production
        if (config('monarch.otp.driver') === 'log' && config('monarch.otp.expose_dev') && !app()->environment('production')) $out['dev_code'] = $code;
        return $out;
    }

    /** Latest unused, unexpired code for a phone, decrypted for staff. */
    public static function activeForPhone(?string $phone): ?array
    {
        if (!$phone) return null;
        $row = DB::table('otp_codes')->where('phone', $phone)->whereNull('used_at')->where('expires_at', '>', Monarch::now())->whereNotNull('code_enc')->orderByDesc('id')->first();
        return $row ? self::reveal($row) : null;
    }

    public static function reveal(object $row): ?array
    {
        if (empty($row->code_enc)) return null;
        try {
            $code = Crypt::decryptString($row->code_enc);
        } catch (\Throwable) {
            return null;
        }
        return ['code' => $code, 'expires_at' => (int) $row->expires_at, 'purpose' => $row->purpose];
    }

    /** Verifies the code and returns a short-lived proof token (10 min) for the follow-up action. */
    public static function verify(string $phone, string $purpose, string $code): array
    {
        $t = Monarch::now();
        $row = DB::table('otp_codes')->where('phone', $phone)->where('purpose', $purpose)->whereNull('used_at')->where('expires_at', '>', $t)->orderByDesc('id')->first();
        if (!$row) return ['ok' => false, 'error' => 'otp_expired'];
        if ($row->attempts >= 5) return ['ok' => false, 'error' => 'otp_locked'];
        if (!hash_equals($row->code_hash, self::digest($phone, $purpose, preg_replace('/\D/', '', $code)))) {
            DB::table('otp_codes')->where('id', $row->id)->increment('attempts');
            return ['ok' => false, 'error' => 'otp_invalid', 'left' => max(0, 4 - $row->attempts)];
        }
        $n = DB::table('otp_codes')->where('id', $row->id)->whereNull('used_at')->update(['used_at' => $t, 'code_enc' => null]);
        if ($n !== 1) return ['ok' => false, 'error' => 'otp_expired'];
        $proof = Str::random(48);
        Cache::put('otp_proof:' . hash('sha256', $proof), ['phone' => $phone, 'purpose' => $purpose], 600);
        return ['ok' => true, 'otp_token' => $proof];
    }

    /** Consumes a proof token issued by verify(). Returns the phone or null. */
    public static function consume(?string $proof, string $purpose): ?string
    {
        if (!$proof) return null;
        $k = 'otp_proof:' . hash('sha256', $proof);
        $v = Cache::pull($k);
        return ($v && $v['purpose'] === $purpose) ? $v['phone'] : null;
    }

    private static function deliver(string $phone, string $code, string $purpose): bool
    {
        $msg = "MONARCH: رمز التحقق $code — صالح " . intdiv((int) config('monarch.otp.ttl', 300), 60) . ' دقائق. لا تشاركه مع أحد.';
        if (config('monarch.otp.driver') === 'http') {
            $url = config('monarch.sms.url');
            if (!$url) { Log::error('OTP: MONARCH_SMS_URL not configured'); return false; }
            try {
                $r = Http::timeout(10)->withToken((string) config('monarch.sms.token'))->post($url, ['to' => $phone, 'sender' => config('monarch.sms.sender'), 'message' => $msg]);
                if (!$r->successful()) Log::error('OTP: SMS gateway HTTP ' . $r->status());
                return $r->successful();
            } catch (\Throwable $e) { Log::error('OTP: SMS gateway error ' . $e->getMessage()); return false; }
        }
        Log::info("OTP[$purpose] to $phone: $code"); // development driver
        return true;
    }
}
