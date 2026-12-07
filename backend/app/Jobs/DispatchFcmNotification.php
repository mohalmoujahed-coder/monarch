<?php

namespace App\Jobs;

use App\Support\Monarch;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;

class DispatchFcmNotification implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public int $tries = 3;

    /** @param int[]|null $userIds null = every active customer */
    public function __construct(public int $notificationId, public ?array $userIds) {}

    public function handle(): void
    {
        $q = DB::table('device_tokens as d')->join('users as u', 'u.id', '=', 'd.user_id')->where('u.status', 'active')->whereNull('u.deleted_at');
        if ($this->userIds !== null) $q->whereIn('d.user_id', $this->userIds ?: [0]);
        else $q->where('u.role', 'customer');
        $tokenIds = $q->pluck('d.id')->all();
        $now = Monarch::now();
        foreach (array_chunk($tokenIds, 500) as $chunk) {
            DB::table('notification_deliveries')->insertOrIgnore(array_map(fn ($tokenId) => [
                'notification_id' => $this->notificationId, 'device_token_id' => $tokenId, 'status' => 'pending', 'attempts' => 0, 'last_error' => null, 'updated_at' => $now,
            ], $chunk));
        }
        $pending = DB::table('notification_deliveries')->where('notification_id', $this->notificationId)->where('status', 'pending')->orderBy('id')->pluck('id')->all();
        foreach (array_chunk($pending, SendFcmBatch::SIZE) as $chunk) SendFcmBatch::dispatch($this->notificationId, array_map('intval', $chunk));
    }
}
