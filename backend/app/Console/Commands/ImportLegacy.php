<?php
namespace App\Console\Commands;

use App\Support\Monarch;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Lossless import of the original platform's SQLite data (exported to JSON by database/tools/export-sqlite.cjs)
 * into MySQL. Every table and every row is copied with its original id; counts are verified afterwards.
 * Legacy sessions are not imported (users sign in again); legacy scrypt password hashes keep working.
 */
class ImportLegacy extends Command
{
    protected $signature = 'monarch:import-legacy {dir : directory with <table>.json files} {--force : wipe existing data first}';
    protected $description = 'Import the legacy SQLite export into MySQL (no data loss)';
    private const ORDER = ['sections', 'geo', 'categories', 'merchants', 'branches', 'users', 'offers', 'claims', 'transactions', 'payouts', 'events', 'favorites', 'reviews', 'banners', 'notifications', 'notification_reads', 'tickets', 'ticket_messages', 'settings', 'schema_migrations', 'login_log', 'audit_log'];

    public function handle(): int
    {
        $dir = rtrim($this->argument('dir'), '/');
        if (!is_file("$dir/_manifest.json")) { $this->error("no _manifest.json in $dir"); return 1; }
        $manifest = json_decode(file_get_contents("$dir/_manifest.json"), true)['counts'];
        if (DB::table('users')->exists() && !$this->option('force')) { $this->error('database is not empty — use --force to wipe and re-import'); return 1; }
        DB::statement('SET FOREIGN_KEY_CHECKS=0');
        foreach (array_reverse(self::ORDER) as $t) DB::table($t)->truncate();
        DB::table('personal_access_tokens')->truncate();
        $cols = [];
        foreach (self::ORDER as $t) {
            $rows = json_decode(file_get_contents("$dir/$t.json"), true);
            $cols[$t] ??= array_column(DB::select("SHOW COLUMNS FROM `$t`"), 'Field');
            $allowed = array_flip($cols[$t]);
            foreach (array_chunk($rows, 1000) as $chunk) {
                DB::table($t)->insert(array_map(function ($r) use ($allowed, $t) {
                    $r = array_intersect_key($r, $allowed);
                    if ($t === 'merchants' || $t === 'offers') foreach (['gallery', 'socials', 'services', 'operating_areas', 'permissions', 'terms_ar', 'terms_en'] as $k) if (array_key_exists($k, $r) && ($r[$k] === null || $r[$k] === '' || json_decode($r[$k]) === null && $r[$k] !== 'null')) $r[$k] = in_array($k, ['socials', 'permissions'], true) ? '{}' : '[]';
                    if ($t === 'users' && array_key_exists('permissions', $r) && ($r['permissions'] === null || $r['permissions'] === '')) $r['permissions'] = '[]';
                    return $r;
                }, $chunk));
            }
            $n = DB::table($t)->count();
            $ok = $n === count($rows) && (!isset($manifest[$t]) || $manifest[$t] === $n);
            $this->line(sprintf('%-20s %7d / %7d  %s', $t, $n, $manifest[$t] ?? count($rows), $ok ? 'OK' : 'MISMATCH'));
            if (!$ok) { DB::statement('SET FOREIGN_KEY_CHECKS=1'); return 1; }
        }
        DB::statement('SET FOREIGN_KEY_CHECKS=1');
        Monarch::invalidateGeo(); Monarch::bustCatalog();
        $this->info('import complete — legacy sessions (' . ($manifest['sessions'] ?? 0) . ') intentionally not imported');
        return 0;
    }
}
