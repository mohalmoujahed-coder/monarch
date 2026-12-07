<?php

namespace App\Console\Commands;

use App\Jobs\SendFcmBatch;
use App\Services\PushService;
use App\Support\Monarch;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/** Puts expired delivery leases and unpublished notification outbox rows back on the queue. */
class RecoverDeliveries extends Command
{
    protected $signature = 'monarch:recover-deliveries {--min-age=30 : seconds a never-leased delivery or an outbox row must wait}';

    protected $description = 'Requeue pending FCM deliveries with an expired lease and dispatch unpublished notifications';

    public function handle(): int
    {
        $minAge = max(0, (int) $this->option('min-age'));
        $now = Monarch::now();
        $cutoff = $now - ($minAge * 1000);
        $rows = DB::table('notification_deliveries')
            ->where('status', 'pending')
            ->where(function ($q) use ($now, $cutoff) {
                $q->where(function ($q) use ($now) {
                    $q->whereNotNull('lease_until')->where('lease_until', '<', $now);
                })->orWhere(function ($q) use ($cutoff) {
                    $q->whereNull('lease_until')->where('updated_at', '<=', $cutoff);
                });
            })
            ->orderBy('id')
            ->get(['id', 'notification_id']);
        $byNote = [];
        foreach ($rows as $row) $byNote[(int) $row->notification_id][] = (int) $row->id;
        $n = 0;
        foreach ($byNote as $notificationId => $ids) {
            foreach (array_chunk($ids, SendFcmBatch::SIZE) as $chunk) {
                SendFcmBatch::dispatch($notificationId, $chunk);
                $n += count($chunk);
            }
        }
        $outbox = DB::table('notification_outbox')->whereNull('dispatched_at')->where('created_at', '<=', $cutoff)->get();
        $dispatched = 0;
        foreach ($outbox as $row) {
            $note = DB::table('notifications')->where('id', $row->notification_id)->first();
            if (!$note) {
                DB::table('notification_outbox')->where('id', $row->id)->update(['dispatched_at' => $now]);
                continue;
            }
            if (!PushService::enabled()) {
                $this->warn('outbox ' . $row->notification_id . ' left unpublished: FCM is off');
                continue;
            }
            try {
                PushService::enqueue((int) $note->id, PushService::audience((string) $note->target_type, $note->target_value));
                DB::table('notification_outbox')->where('id', $row->id)->whereNull('dispatched_at')->update(['dispatched_at' => Monarch::now()]);
                $dispatched++;
            } catch (\Throwable $e) {
                $this->warn('outbox ' . $row->notification_id . ' still pending: ' . $e->getMessage());
            }
        }
        $this->info("requeued $n deliveries, dispatched $dispatched of " . count($outbox) . ' outbox rows');
        return self::SUCCESS;
    }
}
