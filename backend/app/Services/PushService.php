<?php
namespace App\Services;

use App\Exceptions\FcmTemporaryException;
use App\Jobs\DispatchFcmNotification;
use App\Support\Monarch;
use Illuminate\Http\Client\Response;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

/**
 * Push delivery through Firebase Cloud Messaging (HTTP v1). In-app notifications are always stored in the database;
 * push is sent additionally when MONARCH_FCM_PROJECT_ID and MONARCH_FCM_CREDENTIALS (service-account JSON path) are set.
 * The admin request only enqueues work. Delivery rows record sent, failed, or invalid per token.
 */
final class PushService
{
    public const POOL = 5;

    /** A dead worker's lease expires after this, so another worker can claim the same row. */
    public const LEASE_MS = 120000;

    public static function enabled(): bool
    {
        $c = config('monarch.fcm.credentials');
        return config('monarch.fcm.project_id') && $c && is_readable($c);
    }

    /**
     * Recipients for a stored notification. null means every active customer.
     * The outbox stores no id list; the sweeper rebuilds it from the notification row.
     *
     * @return int[]|null
     */
    public static function audience(string $targetType, ?string $targetValue): ?array
    {
        if ($targetType === 'geo') {
            return array_map(fn ($x) => (int) $x->id, DB::select("SELECT id FROM users WHERE role='customer' AND status='active' AND locality_id IN (" . (implode(',', array_map('intval', Monarch::geoDescendants((int) $targetValue))) ?: '0') . ')'));
        }
        if ($targetType === 'section') {
            return array_map(fn ($x) => (int) $x->id, DB::select('SELECT DISTINCT e.user_id id FROM events e JOIN merchants m ON m.id=e.merchant_id WHERE m.type=? AND e.user_id IS NOT NULL', [Monarch::SECTION_TYPE[$targetValue ?? ''] ?? ($targetValue ?? '')]));
        }
        if ($targetType === 'user') return [(int) $targetValue];
        return null;
    }

    /** @param int[]|null $userIds null = every active customer */
    public static function enqueue(int $notificationId, ?array $userIds): void
    {
        if (app()->bound('monarch.fcm.dispatch')) {
            app()->make('monarch.fcm.dispatch')($notificationId, $userIds);
            return;
        }
        DispatchFcmNotification::dispatch($notificationId, $userIds);
    }

    /** @param int[] $deliveryIds */
    public static function deliverBatch(int $notificationId, array $deliveryIds): void
    {
        if (!$deliveryIds || !self::enabled()) return;
        $note = DB::table('notifications')->where('id', $notificationId)->first();
        if (!$note) return;
        $lease = bin2hex(random_bytes(16));
        $now = Monarch::now();
        $leased = DB::table('notification_deliveries')
            ->where('notification_id', $notificationId)
            ->whereIn('id', $deliveryIds)
            ->where('status', 'pending')
            ->where(function ($q) use ($now) {
                $q->whereNull('lease_until')->orWhere('lease_until', '<', $now);
            })
            ->update([
                'lease_token' => $lease,
                'lease_until' => $now + self::LEASE_MS,
                'attempts' => DB::raw('attempts+1'),
                'updated_at' => $now,
            ]);
        if ($leased === 0) return;
        $rows = DB::table('notification_deliveries as nd')
            ->leftJoin('device_tokens as d', 'd.id', '=', 'nd.device_token_id')
            ->where('nd.lease_token', $lease)
            ->get(['nd.id', 'd.token']);
        $missing = [];
        $pending = [];
        foreach ($rows as $row) {
            if (!$row->token) $missing[] = (int) $row->id;
            else $pending[] = $row;
        }
        if ($missing) self::updateRows($missing, 'invalid', 'token_missing');
        if (!$pending) return;
        $ids = array_map(fn ($r) => (int) $r->id, $pending);
        $access = self::accessToken();
        if (!$access) {
            self::releaseLease($ids);
            throw new FcmTemporaryException('FCM access token unavailable');
        }
        $url = 'https://fcm.googleapis.com/v1/projects/' . config('monarch.fcm.project_id') . '/messages:send';
        try {
            $responses = Http::pool(function ($pool) use ($pending, $access, $url, $note, $notificationId) {
                foreach ($pending as $row) {
                    $pool->as((string) $row->id)->timeout(8)->withToken($access)->post($url, ['message' => [
                        'token' => $row->token,
                        'notification' => ['title' => (string) $note->title_ar, 'body' => (string) $note->body_ar],
                        'data' => ['notification_id' => (string) $notificationId],
                    ]]);
                }
            }, self::POOL);
        } catch (\Throwable $e) {
            self::releaseLease($ids);
            throw new FcmTemporaryException($e->getMessage(), 0, $e);
        }
        $retry = false;
        foreach ($pending as $row) {
            if (self::settle((int) $row->id, (string) $row->token, $responses[(string) $row->id] ?? null)) $retry = true;
        }
        if ($retry) throw new FcmTemporaryException('FCM temporary failure');
    }

    /** @param int[] $deliveryIds */
    public static function markFailed(array $deliveryIds, string $error): void
    {
        if (!$deliveryIds) return;
        self::updateRows($deliveryIds, 'failed', $error);
    }

    private static function settle(int $id, string $token, mixed $response): bool
    {
        if (!$response instanceof Response) {
            self::touch($id, 'pending', 'network');
            return true;
        }
        if ($response->successful()) {
            self::touch($id, 'sent', null);
            return false;
        }
        if (in_array($response->status(), [400, 404], true) && str_contains($response->body(), 'UNREGISTERED')) {
            DB::table('device_tokens')->where('token', $token)->delete();
            self::touch($id, 'invalid', 'UNREGISTERED');
            return false;
        }
        if ($response->status() === 429 || $response->status() >= 500) {
            self::touch($id, 'pending', 'http_' . $response->status());
            return true;
        }
        self::touch($id, 'failed', 'http_' . $response->status());
        return false;
    }

    /** @param int[] $ids */
    private static function releaseLease(array $ids): void
    {
        if (!$ids) return;
        DB::table('notification_deliveries')->whereIn('id', $ids)->where('status', 'pending')->update([
            'lease_token' => null, 'lease_until' => null, 'updated_at' => Monarch::now(),
        ]);
    }

    /** @param int[] $ids */
    private static function updateRows(array $ids, ?string $status, ?string $error): void
    {
        $patch = ['updated_at' => Monarch::now(), 'lease_token' => null, 'lease_until' => null];
        if ($status !== null) $patch['status'] = $status;
        if ($error !== null || $status === 'sent') $patch['last_error'] = $error ? mb_substr($error, 0, 250) : null;
        DB::table('notification_deliveries')->whereIn('id', $ids)->where('status', 'pending')->update($patch);
    }

    private static function touch(int $id, string $status, ?string $error): void
    {
        self::updateRows([$id], $status, $error);
    }

    private static function accessToken(): ?string
    {
        $cached = Cache::get('fcm.access');
        if (is_string($cached) && $cached !== '') return $cached;
        $sa = json_decode((string) @file_get_contents((string) config('monarch.fcm.credentials')), true);
        if (!$sa || empty($sa['private_key']) || empty($sa['client_email'])) return null;
        $b64 = fn ($s) => rtrim(strtr(base64_encode($s), '+/', '-_'), '=');
        $now = time();
        $head = $b64(json_encode(['alg' => 'RS256', 'typ' => 'JWT']));
        $claim = $b64(json_encode(['iss' => $sa['client_email'], 'scope' => 'https://www.googleapis.com/auth/firebase.messaging', 'aud' => 'https://oauth2.googleapis.com/token', 'iat' => $now, 'exp' => $now + 3600]));
        if (!openssl_sign("$head.$claim", $sig, $sa['private_key'], 'sha256WithRSAEncryption')) return null;
        $r = Http::asForm()->timeout(10)->post('https://oauth2.googleapis.com/token', ['grant_type' => 'urn:ietf:params:oauth:grant-type:jwt-bearer', 'assertion' => "$head.$claim." . $b64($sig)]);
        $token = $r->successful() ? $r->json('access_token') : null;
        if (is_string($token) && $token !== '') Cache::put('fcm.access', $token, 3000);
        return $token;
    }
}
