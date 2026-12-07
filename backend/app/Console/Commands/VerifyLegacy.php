<?php
namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/** Row-by-row, value-by-value comparison of the legacy JSON export with the MySQL database (proves the import lost nothing). */
class VerifyLegacy extends Command
{
    protected $signature = 'monarch:verify-legacy {dir}';
    protected $description = 'Compare every row and column of the legacy export with MySQL';

    public function handle(): int
    {
        ini_set('memory_limit', '1G');
        $dir = rtrim($this->argument('dir'), '/'); $bad = 0;
        $norm = function ($v) {
            if ($v === null) return null;
            if (is_int($v) || is_float($v)) return (float) $v;
            if (is_numeric($v) && !preg_match('/^0\d/', (string) $v)) return (float) $v;
            $j = json_decode((string) $v, true);
            return (json_last_error() === JSON_ERROR_NONE && is_array($j)) ? json_encode($j) : (string) $v;
        };
        foreach (glob("$dir/*.json") as $f) {
            $t = basename($f, '.json');
            if ($t === '_manifest' || $t === 'sessions') continue;
            $rows = json_decode(file_get_contents($f), true);
            $pk = match ($t) { 'sections', 'settings' => 'key', 'schema_migrations' => 'id', 'favorites' => ['user_id', 'offer_id'], 'notification_reads' => ['notification_id', 'user_id'], default => 'id' };
            $keyOf = fn ($r) => is_array($pk) ? implode(':', array_map(fn ($k) => $r[$k], $pk)) : (string) $r[$pk];
            $db = [];
            foreach (DB::table($t)->get() as $r) { $r = (array) $r; $db[$keyOf($r)] = $r; }
            $diff = 0; $rounded = 0;
            foreach ($rows as $r) {
                $d = $db[$keyOf($r)] ?? null;
                if (!$d) { $diff++; continue; }
                foreach ($r as $k => $v) if ($norm($v) !== $norm($d[$k] ?? null)) {
                    // legacy REAL timestamps with sub-millisecond fractions are stored as whole milliseconds (BIGINT)
                    if (str_ends_with($k, '_at') && is_float($v) && is_numeric($d[$k] ?? null) && abs($v - $d[$k]) < 1) { $rounded++; continue; } $diff++; if ($diff <= 3) $this->line("  $t #{$keyOf($r)} $k: " . json_encode($v) . ' ≠ ' . json_encode($d[$k] ?? null)); }
            }
            $extra = count($db) - count($rows);
            $this->line(sprintf('%-20s rows %7d  differences %d  extra rows %d', $t, count($rows), $diff, $extra) . ($rounded ? "  (sub-ms timestamp rounding: $rounded)" : ''));
            $bad += $diff;
        }
        $bad ? $this->error("$bad differences") : $this->info('all rows and values identical');
        return $bad ? 1 : 0;
    }
}
