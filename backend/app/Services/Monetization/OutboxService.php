<?php
namespace App\Services\Monetization;

use App\Support\Monarch;
use Illuminate\Support\Facades\DB;

final class OutboxService
{
    public static function insert(string $type, string $aggregateType, $aggregateId, string $idempotency, array $payload): void
    {
        if (DB::table('system_outbox')->where('idempotency_key', $idempotency)->exists()) return;
        DB::table('system_outbox')->insert([
            'event_type' => $type, 'aggregate_type' => $aggregateType, 'aggregate_id' => (string) $aggregateId,
            'idempotency_key' => $idempotency, 'payload_version' => 1,
            'payload_json' => json_encode($payload, JSON_UNESCAPED_UNICODE),
            'status' => 'pending', 'attempts' => 0, 'available_at' => Monarch::now(), 'created_at' => Monarch::now(),
        ]);
    }

    public static function processBatch(int $limit = 50): int
    {
        $now = Monarch::now();
        $n = 0;
        $rows = DB::select("SELECT * FROM system_outbox WHERE status IN ('pending','failed') AND available_at<=? ORDER BY id LIMIT ?", [$now, $limit]);
        foreach ($rows as $row) {
            $taken = DB::update("UPDATE system_outbox SET status='processing', locked_at=?, attempts=attempts+1 WHERE id=? AND status IN ('pending','failed')", [$now, $row->id]);
            if ($taken !== 1) continue;
            try {
                if ($row->event_type === 'loyalty.earn') LoyaltyService::processEarn(json_decode($row->payload_json, true) ?: []);
                DB::table('system_outbox')->where('id', $row->id)->update(['status' => 'processed', 'processed_at' => Monarch::now(), 'last_error' => null]);
                $n++;
            } catch (\Throwable $e) {
                $fail = $row->attempts + 1 >= 8;
                DB::table('system_outbox')->where('id', $row->id)->update([
                    'status' => $fail ? 'failed' : 'pending',
                    'last_error' => mb_substr($e->getMessage(), 0, 1000),
                    'available_at' => $now + min(300000, 5000 * (2 ** (int) $row->attempts)),
                ]);
            }
        }
        return $n;
    }
}
