<?php
namespace App\Console\Commands;

use App\Services\Monetization\OutboxService;
use App\Support\Monarch;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class ProcessMonetizationOutbox extends Command
{
    protected $signature = 'monarch:process-outbox';
    protected $description = 'Process pending monetization outbox events (loyalty earn)';

    public function handle(): int
    {
        $n = OutboxService::processBatch(80);
        if ($n) $this->info("processed $n");
        $now = Monarch::now();
        $stuck = (int) (DB::selectOne("SELECT COUNT(*) n FROM system_outbox WHERE status='failed' OR (status='processing' AND locked_at IS NOT NULL AND locked_at<?)", [$now - 120000])->n ?? 0);
        $pending = (int) (DB::selectOne("SELECT COUNT(*) n FROM system_outbox WHERE status IN ('pending','failed')")->n ?? 0);
        if ($stuck || $pending >= 50) {
            Log::warning('monarch.outbox.stuck', ['stuck' => $stuck, 'pending' => $pending, 'processed' => $n]);
        } else {
            Log::info('monarch.outbox', ['processed' => $n, 'pending' => $pending]);
        }
        return self::SUCCESS;
    }
}
