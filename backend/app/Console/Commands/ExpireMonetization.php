<?php
namespace App\Console\Commands;

use App\Services\Monetization\RolloutService;
use App\Services\Monetization\SubscriptionService;
use App\Services\Monetization\VisibilityService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Log;

class ExpireMonetization extends Command
{
    protected $signature = 'monarch:expire-monetization';
    protected $description = 'Expire due subscriptions and store visibility periods';

    public function handle(): int
    {
        $a = SubscriptionService::processDue();
        $b = VisibilityService::expireDue();
        $c = RolloutService::applyDue();
        $this->info("subscriptions=$a visibility=$b rollout=$c");
        Log::info('monarch.expire-monetization', ['subscriptions' => $a, 'visibility' => $b, 'rollout' => $c]);
        return self::SUCCESS;
    }
}
