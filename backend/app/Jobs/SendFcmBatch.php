<?php

namespace App\Jobs;

use App\Exceptions\FcmTemporaryException;
use App\Services\PushService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

class SendFcmBatch implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public const SIZE = 50;

    public int $tries = 5;

    /** @var int[] */
    public array $backoff = [10, 30, 60, 120, 300];

    /** @param int[] $deliveryIds */
    public function __construct(public int $notificationId, public array $deliveryIds) {}

    public function handle(): void
    {
        PushService::deliverBatch($this->notificationId, $this->deliveryIds);
    }

    public function failed(\Throwable $e): void
    {
        if (!$e instanceof FcmTemporaryException) return;
        PushService::markFailed($this->deliveryIds, $e->getMessage());
    }
}
