<?php
namespace App\Console\Commands;

use App\Services\Monetization\OutboxService;
use Illuminate\Console\Command;

class ProcessMonetizationOutbox extends Command
{
    protected $signature = 'monarch:process-outbox';
    protected $description = 'Process pending monetization outbox events (loyalty earn)';

    public function handle(): int
    {
        $n = OutboxService::processBatch(80);
        if ($n) $this->info("processed $n");
        return self::SUCCESS;
    }
}
