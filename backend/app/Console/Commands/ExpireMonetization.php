<?php
namespace App\Console\Commands;

use App\Services\Monetization\SubscriptionService;
use App\Services\Monetization\VisibilityService;
use Illuminate\Console\Command;

class ExpireMonetization extends Command
{
    protected $signature = 'monarch:expire-monetization';
    protected $description = 'Expire due subscriptions and store visibility periods';

    public function handle(): int
    {
        $a = SubscriptionService::expireDue();
        $b = VisibilityService::expireDue();
        $this->info("subscriptions=$a visibility=$b");
        return self::SUCCESS;
    }
}
