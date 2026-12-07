<?php
namespace App\Services;

use Illuminate\Support\Facades\DB;

/**
 * Database backups that work on shared hosting (no shell/mysqldump needed): a consistent, gzip-compressed SQL dump
 * (schema + data) written to MONARCH_BACKUP_DIR (default storage/app/backups — outside the public web root).
 * Restore: gunzip -c file.sql.gz | mysql -u USER -p DBNAME   (or phpMyAdmin → Import). See docs/BACKUP_RESTORE.md.
 */
final class BackupService
{
    public static function dir(): string
    {
        $d = config('monarch.backup_dir');
        if (!is_dir($d)) mkdir($d, 0750, true);
        return $d;
    }
    public static function list(): array
    {
        $out = [];
        foreach (glob(self::dir() . '/monarch-*.sql.gz') ?: [] as $p) $out[] = ['file' => basename($p), 'size' => filesize($p), 'at' => filemtime($p) * 1000];
        usort($out, fn ($a, $b) => $b['at'] <=> $a['at']);
        return $out;
    }
    public static function path(string $file): ?string
    {
        $f = basename($file);
        if (!preg_match('/^monarch-[\w\-]+\.sql\.gz$/', $f)) return null;
        $p = self::dir() . '/' . $f;
        return is_file($p) ? $p : null;
    }
    public static function create(?string $target = null): string
    {
        @set_time_limit(600);
        $f = 'monarch-' . gmdate('Y-m-d\TH-i-s') . '.sql.gz';
        $path = $target ?: self::dir() . '/' . $f;
        $gz = gzopen($path, 'wb6');
        $pdo = DB::connection()->getPdo();
        gzwrite($gz, "-- MONARCH database backup " . gmdate('c') . "\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\nSET SQL_MODE='NO_AUTO_VALUE_ON_ZERO';\n\n");
        DB::statement('SET SESSION TRANSACTION ISOLATION LEVEL REPEATABLE READ');
        DB::beginTransaction(); // consistent snapshot across all tables (InnoDB)
        try {
            foreach (DB::select('SHOW FULL TABLES WHERE Table_type = "BASE TABLE"') as $t) {
                $table = array_values((array) $t)[0];
                $create = array_values((array) DB::selectOne("SHOW CREATE TABLE `$table`"))[1];
                gzwrite($gz, "DROP TABLE IF EXISTS `$table`;\n$create;\n\n");
                $cols = null; $last = 0; $pk = self::pk($table);
                if ($pk) {
                    while (true) {
                        $rows = DB::select("SELECT * FROM `$table` WHERE `$pk` > ? ORDER BY `$pk` LIMIT 1000", [$last]);
                        if (!$rows) break;
                        self::writeRows($gz, $pdo, $table, $rows, $cols);
                        $last = end($rows)->$pk;
                    }
                } else {
                    $off = 0;
                    while ($rows = DB::select("SELECT * FROM `$table` LIMIT 1000 OFFSET $off")) { self::writeRows($gz, $pdo, $table, $rows, $cols); $off += 1000; }
                }
                gzwrite($gz, "\n");
            }
            DB::commit();
        } catch (\Throwable $e) { DB::rollBack(); gzclose($gz); @unlink($path); throw $e; }
        gzwrite($gz, "SET FOREIGN_KEY_CHECKS=1;\n");
        gzclose($gz);
        return basename($path);
    }
    private static function pk(string $table): ?string
    {
        $k = DB::select("SHOW KEYS FROM `$table` WHERE Key_name='PRIMARY'");
        if (count($k) !== 1) return null;
        $col = $k[0]->Column_name;
        $type = DB::selectOne('SELECT COLUMN_TYPE AS t FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [$table, $col])->t;
        return preg_match('/int/i', $type) ? $col : null;
    }
    private static function writeRows($gz, \PDO $pdo, string $table, array $rows, ?array &$cols): void
    {
        $cols ??= array_keys((array) $rows[0]);
        $vals = [];
        foreach ($rows as $r) {
            $v = [];
            foreach ((array) $r as $x) $v[] = $x === null ? 'NULL' : (is_int($x) || is_float($x) ? (string) $x : $pdo->quote((string) $x));
            $vals[] = '(' . implode(',', $v) . ')';
        }
        gzwrite($gz, 'INSERT INTO `' . $table . '` (`' . implode('`,`', $cols) . "`) VALUES\n" . implode(",\n", $vals) . ";\n");
    }
}
