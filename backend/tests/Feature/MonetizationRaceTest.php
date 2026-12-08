<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Monetization\SubscriptionService;
use App\Support\Access;
use App\Support\Monarch;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Concurrent HTTP via two OS processes against MySQL/InnoDB. Skips otherwise. */
class MonetizationRaceTest extends TestCase
{
    private function mysql(): bool
    {
        return DB::connection()->getDriverName() === 'mysql';
    }

    private function runTwo(array $cmdA, array $cmdB): array
    {
        $env = [];
        foreach (getenv() ?: [] as $k => $v) {
            if (is_string($k) && is_scalar($v)) $env[$k] = (string) $v;
        }
        $env['DB_DATABASE'] = DB::connection()->getDatabaseName();
        $env['DB_URL'] = '';
        $env['APP_ENV'] = 'testing';
        $script = base_path('tests/support/http_once.php');
        $running = [];
        foreach ([$cmdA, $cmdB] as $args) {
            $pipes = [];
            $proc = proc_open(array_merge([PHP_BINARY, $script], $args), [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $pipes, base_path(), $env);
            $this->assertIsResource($proc);
            $running[] = [$proc, $pipes];
        }
        $out = [];
        foreach ($running as [$proc, $pipes]) {
            $stdout = stream_get_contents($pipes[1]);
            $err = stream_get_contents($pipes[2]);
            fclose($pipes[1]); fclose($pipes[2]);
            $out[] = [proc_close($proc), $stdout, $err];
        }
        return $out;
    }

    public function test_two_subscribe_requests_create_one_subscription(): void
    {
        if (!$this->mysql()) $this->markTestSkipped('MySQL/InnoDB required');
        $t = Monarch::now();
        $mid = DB::table('merchants')->insertGetId([
            'slug' => 'race' . $t, 'type' => 'restaurant', 'name_ar' => 'ر', 'name_en' => 'r',
            'status' => 'active', 'commission_rate' => 2, 'permissions' => json_encode(Access::MERCHANT_PERMS),
            'subscription_enforced' => 1, 'created_at' => $t, 'approved_at' => $t,
        ]);
        $uid = DB::table('users')->insertGetId([
            'role' => 'merchant', 'name' => 'O', 'email' => 'race' . $t . '@t.sy', 'password_hash' => 'x',
            'status' => 'active', 'is_owner' => 1, 'merchant_id' => $mid, 'created_at' => $t,
        ]);
        $pid = DB::table('subscription_plans')->insertGetId([
            'name_ar' => 'x', 'name_en' => 'x', 'slug' => 'racep' . $t, 'billing_model' => 'commission_only',
            'billing_period' => 'monthly', 'price' => 0, 'currency' => 'SYP', 'trial_days' => 0, 'grace_days' => 7,
            'loyalty_eligible' => 0, 'is_active' => 1, 'is_public' => 1, 'created_at' => $t,
        ]);
        SubscriptionService::publishVersion($pid, 1, ['store.visibility.enabled' => ['mode' => 'limited', 'value' => true]]);
        $token = User::query()->find($uid)->createToken('phpunit')->plainTextToken;
        $body = json_encode(['plan_id' => $pid]);
        $results = $this->runTwo(
            ['POST', '/api/merchant/subscription/subscribe', $body, $token],
            ['POST', '/api/merchant/subscription/subscribe', $body, $token],
        );
        $statuses = [];
        foreach ($results as [$exit, $out, $err]) {
            $this->assertSame(0, $exit, $err . "\n" . $out);
            $statuses[] = (int) strtok($out, "\n");
        }
        sort($statuses);
        $this->assertSame([200, 409], $statuses);
        $this->assertSame(1, DB::table('merchant_subscriptions')->where('merchant_id', $mid)->count());
        $this->assertSame(1, DB::table('merchant_open_subscriptions')->where('merchant_id', $mid)->count());
        DB::table('personal_access_tokens')->where('tokenable_id', $uid)->delete();
        DB::table('merchant_open_subscriptions')->where('merchant_id', $mid)->delete();
        DB::table('merchant_subscriptions')->where('merchant_id', $mid)->delete();
        DB::table('users')->where('id', $uid)->delete();
        DB::table('merchants')->where('id', $mid)->delete();
    }

    public function test_two_redeems_of_same_code_one_wins(): void
    {
        if (!$this->mysql()) $this->markTestSkipped('MySQL/InnoDB required');
        $t = Monarch::now();
        $mid = DB::table('merchants')->insertGetId([
            'slug' => 'rr' . $t, 'type' => 'restaurant', 'name_ar' => 'ر', 'name_en' => 'r',
            'status' => 'active', 'commission_rate' => 2, 'permissions' => json_encode(Access::MERCHANT_PERMS),
            'created_at' => $t, 'approved_at' => $t,
        ]);
        $bid = DB::table('branches')->insertGetId(['merchant_id' => $mid, 'name_ar' => '1', 'active' => 1, 'created_at' => $t]);
        $uid = DB::table('users')->insertGetId([
            'role' => 'merchant', 'name' => 'O', 'email' => 'rr' . $t . '@t.sy', 'password_hash' => 'x',
            'status' => 'active', 'is_owner' => 1, 'merchant_id' => $mid, 'created_at' => $t,
        ]);
        $oid = DB::table('offers')->insertGetId([
            'slug' => 'rro' . $t, 'merchant_id' => $mid, 'branch_id' => $bid, 'title_ar' => 'o',
            'old_price' => 100, 'price' => 80, 'starts_at' => $t - 1, 'ends_at' => $t + 86400000,
            'status' => 'active', 'created_at' => $t, 'updated_at' => $t,
        ]);
        $code = 'MON-' . strtoupper(substr(bin2hex(random_bytes(4)), 0, 4)) . '-' . strtoupper(substr(bin2hex(random_bytes(4)), 0, 4));
        $cid = DB::table('claims')->insertGetId([
            'code' => $code, 'offer_id' => $oid, 'user_id' => $uid, 'merchant_id' => $mid,
            'branch_id' => $bid, 'status' => 'claimed', 'created_at' => $t,
        ]);
        $token = User::query()->find($uid)->createToken('phpunit')->plainTextToken;
        $body = json_encode(['code' => $code, 'branch_id' => $bid]);
        $results = $this->runTwo(
            ['POST', '/api/merchant/redeem', $body, $token],
            ['POST', '/api/merchant/redeem', $body, $token],
        );
        $statuses = [];
        foreach ($results as [$exit, $out, $err]) {
            $this->assertSame(0, $exit, $err . "\n" . $out);
            $statuses[] = (int) strtok($out, "\n");
        }
        sort($statuses);
        $this->assertSame([200, 409], $statuses);
        $this->assertSame(1, DB::table('transactions')->where('claim_id', $cid)->count());
        DB::table('personal_access_tokens')->where('tokenable_id', $uid)->delete();
        DB::table('transactions')->where('claim_id', $cid)->delete();
        DB::table('claims')->where('id', $cid)->delete();
        DB::table('offers')->where('id', $oid)->delete();
        DB::table('branches')->where('id', $bid)->delete();
        DB::table('users')->where('id', $uid)->delete();
        DB::table('merchants')->where('id', $mid)->delete();
    }

    public function test_two_claims_same_user_one_wins(): void
    {
        if (!$this->mysql()) $this->markTestSkipped('MySQL/InnoDB required');
        $t = Monarch::now();
        $mid = DB::table('merchants')->insertGetId([
            'slug' => 'rc' . $t, 'type' => 'restaurant', 'name_ar' => 'ر', 'name_en' => 'r',
            'status' => 'active', 'commission_rate' => 2, 'permissions' => json_encode(Access::MERCHANT_PERMS),
            'created_at' => $t, 'approved_at' => $t,
        ]);
        $oid = DB::table('offers')->insertGetId([
            'slug' => 'rco' . $t, 'merchant_id' => $mid, 'title_ar' => 'o',
            'old_price' => 100, 'price' => 80, 'starts_at' => $t - 1, 'ends_at' => $t + 86400000,
            'status' => 'active', 'created_at' => $t, 'updated_at' => $t,
        ]);
        $session = $this->postJson('/api/public/session', ['device' => 'race-c-' . $t])->assertOk();
        $custId = (int) $session->json('user.id');
        DB::table('users')->where('id', $custId)->update([
            'name' => 'C', 'phone' => 't' . $custId, 'age' => 30, 'gender' => 'male', 'phone_verified_at' => $t,
        ]);
        $token = $session->json('token');
        $body = json_encode(['offer' => 'rco' . $t]);
        $results = $this->runTwo(
            ['POST', '/api/public/claims', $body, $token],
            ['POST', '/api/public/claims', $body, $token],
        );
        $statuses = [];
        foreach ($results as [$exit, $out, $err]) {
            $this->assertSame(0, $exit, $err . "\n" . $out);
            $statuses[] = (int) strtok($out, "\n");
        }
        sort($statuses);
        $this->assertSame([200, 409], $statuses);
        $this->assertSame(1, DB::table('claims')->where('offer_id', $oid)->where('user_id', $custId)->count());
        $this->assertSame(1, DB::table('offer_user_claim_locks')->where('offer_id', $oid)->where('user_id', $custId)->count());
        DB::table('personal_access_tokens')->where('tokenable_id', $custId)->delete();
        DB::table('offer_user_claim_locks')->where('offer_id', $oid)->delete();
        DB::table('claims')->where('offer_id', $oid)->delete();
        DB::table('offers')->where('id', $oid)->delete();
        DB::table('users')->where('id', $custId)->delete();
        DB::table('merchants')->where('id', $mid)->delete();
    }
}
