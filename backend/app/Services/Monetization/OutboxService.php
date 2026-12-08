<?php
namespace App\Services\Monetization;

use App\Support\Monarch;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

final class OutboxService
{
    public const STUCK_MS = 120000;

    public static function insert(string $type, string $aggregateType, $aggregateId, string $idempotency, array $payload): void
    {
        try {
            DB::table('system_outbox')->insert([
                'event_type' => $type, 'aggregate_type' => $aggregateType, 'aggregate_id' => (string) $aggregateId,
                'idempotency_key' => $idempotency, 'payload_version' => 1,
                'payload_json' => json_encode($payload, JSON_UNESCAPED_UNICODE),
                'status' => 'pending', 'attempts' => 0, 'available_at' => Monarch::now(), 'created_at' => Monarch::now(),
            ]);
        } catch (UniqueConstraintViolationException $e) {
            // already queued for this claim — redeem must not abort
        }
    }

    public static function reclaimStuck(int $olderThanMs = self::STUCK_MS): int
    {
        $now = Monarch::now();
        return DB::table('system_outbox')->where('status', 'processing')
            ->whereNotNull('locked_at')->where('locked_at', '<', $now - $olderThanMs)
            ->update(['status' => 'pending', 'locked_at' => null, 'available_at' => $now]);
    }

    public static function replay(int $id): void
    {
        $n = DB::table('system_outbox')->where('id', $id)->whereIn('status', ['failed', 'pending', 'processing'])->update([
            'status' => 'pending', 'attempts' => 0, 'locked_at' => null, 'last_error' => null, 'available_at' => Monarch::now(),
        ]);
        if ($n !== 1) throw new \RuntimeException('not_found');
    }

    public static function processBatch(int $limit = 50): int
    {
        $now = Monarch::now();
        self::reclaimStuck();
        $n = 0;
        $rows = DB::select("SELECT * FROM system_outbox WHERE status='pending' AND available_at<=? ORDER BY id LIMIT ?", [$now, $limit]);
        foreach ($rows as $row) {
            $taken = DB::update("UPDATE system_outbox SET status='processing', locked_at=?, attempts=attempts+1 WHERE id=? AND status='pending'", [$now, $row->id]);
            if ($taken !== 1) continue;
            try {
                DB::transaction(function () use ($row) {
                    if ($row->event_type === 'loyalty.earn') LoyaltyService::processEarn(json_decode($row->payload_json, true) ?: []);
                    DB::table('system_outbox')->where('id', $row->id)->update(['status' => 'processed', 'processed_at' => Monarch::now(), 'last_error' => null, 'locked_at' => null]);
                });
                $n++;
            } catch (UniqueConstraintViolationException $e) {
                DB::table('system_outbox')->where('id', $row->id)->update(['status' => 'processed', 'processed_at' => Monarch::now(), 'last_error' => null, 'locked_at' => null]);
                $n++;
            } catch (\Throwable $e) {
                $attempts = (int) $row->attempts + 1;
                $fail = $attempts >= 8;
                DB::table('system_outbox')->where('id', $row->id)->update([
                    'status' => $fail ? 'failed' : 'pending',
                    'locked_at' => null,
                    'last_error' => mb_substr($e->getMessage(), 0, 1000),
                    'available_at' => $now + min(300000, 5000 * (2 ** (int) $row->attempts)),
                ]);
            }
        }
        return $n;
    }
}
