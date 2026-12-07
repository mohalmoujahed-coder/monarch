<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\Monarch;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Two OS processes, no wrapping transaction: the second claim of the last coupon must lose. */
class LastCouponRaceTest extends TestCase
{
    public function test_two_processes_cannot_both_take_the_last_coupon(): void
    {
        $merchantId = (int) DB::table('merchants')->where('slug', 'yasmin')->value('id');
        $this->assertGreaterThan(0, $merchantId);
        $now = Monarch::now();
        $slug = 'race' . bin2hex(random_bytes(6));
        $devices = ['raceA' . bin2hex(random_bytes(4)), 'raceB' . bin2hex(random_bytes(4))];
        $offerId = DB::table('offers')->insertGetId([
            'slug' => $slug, 'merchant_id' => $merchantId, 'title_ar' => 'آخر كوبون', 'title_en' => 'Last',
            'old_price' => 100, 'price' => 80, 'starts_at' => $now - 1000, 'ends_at' => $now + 86400000,
            'max_claims' => 1, 'status' => 'active', 'created_at' => $now,
        ]);

        try {
            $results = $this->claimFromTwoProcesses($slug, $devices);
            $statuses = [];
            foreach ($results as [$exit, $out, $err]) {
                $this->assertSame(0, $exit, $err . "\n" . $out);
                $statuses[] = (int) strtok($out, "\n");
            }
            sort($statuses);
            $this->assertSame([200, 409], $statuses);
            $this->assertSame(1, DB::table('claims')->where('offer_id', $offerId)->count());
        } finally {
            DB::table('offers')->where('id', $offerId)->delete();
            $ids = DB::table('users')->whereIn('device_id', $devices)->pluck('id');
            if ($ids->isNotEmpty()) {
                DB::table('personal_access_tokens')->where('tokenable_type', User::class)->whereIn('tokenable_id', $ids)->delete();
                DB::table('users')->whereIn('id', $ids)->delete();
            }
        }
    }

    /** @param string[] $devices @return array<int, array{0:int,1:string,2:string}> */
    private function claimFromTwoProcesses(string $slug, array $devices): array
    {
        $env = [];
        foreach (getenv() ?: [] as $k => $v) {
            if (is_string($k) && is_scalar($v)) $env[$k] = (string) $v;
        }
        $env['DB_DATABASE'] = DB::connection()->getDatabaseName();
        $env['DB_URL'] = '';
        $env['APP_ENV'] = 'testing';
        $env['CACHE_STORE'] = 'array';
        $env['QUEUE_CONNECTION'] = 'sync';
        $script = base_path('tests/support/claim_once.php');
        $running = [];
        foreach ($devices as $device) {
            $pipes = [];
            $proc = proc_open([PHP_BINARY, $script, $slug, $device], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes, base_path(), $env);
            $this->assertIsResource($proc);
            $running[] = [$proc, $pipes];
        }
        $results = [];
        foreach ($running as [$proc, $pipes]) {
            $out = stream_get_contents($pipes[1]);
            $err = stream_get_contents($pipes[2]);
            fclose($pipes[1]);
            fclose($pipes[2]);
            $results[] = [proc_close($proc), $out, $err];
        }
        return $results;
    }
}
