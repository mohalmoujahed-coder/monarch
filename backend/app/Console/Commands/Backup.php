<?php

namespace App\Console\Commands;

use App\Services\BackupService;
use Illuminate\Console\Command;

/** Creates a gzip SQL backup (same format as the admin panel button) and prunes old automatic backups. */
class Backup extends Command
{
    protected $signature = 'monarch:backup {--keep=14 : how many backups to keep (oldest are deleted; 0 = keep all)}';
    protected $description = 'Create a database backup in MONARCH_BACKUP_DIR and keep only the newest N';

    public function handle(): int
    {
        $file = BackupService::create();
        $this->info('backup created: ' . $file . ' (' . number_format(filesize(BackupService::path($file)) / 1048576, 2) . ' MB)');
        $keep = (int) $this->option('keep');
        if ($keep > 0) {
            $all = glob(BackupService::dir() . '/monarch-*.sql.gz') ?: [];
            rsort($all); // names are UTC timestamps → newest first
            foreach (array_slice($all, $keep) as $old) { @unlink($old); $this->line('pruned ' . basename($old)); }
        }
        return self::SUCCESS;
    }
}
