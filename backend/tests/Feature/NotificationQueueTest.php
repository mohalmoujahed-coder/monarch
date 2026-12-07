<?php

namespace Tests\Feature;

use App\Exceptions\FcmTemporaryException;
use App\Jobs\DispatchFcmNotification;
use App\Models\User;
use App\Services\PushService;
use App\Support\Monarch;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

class NotificationQueueTest extends TestCase
{
    use DatabaseTransactions;

    private string $credentials;

    protected function setUp(): void
    {
        parent::setUp();
        $key = openssl_pkey_new(['private_key_bits' => 2048, 'private_key_type' => OPENSSL_KEYTYPE_RSA]);
        openssl_pkey_export($key, $pem);
        $this->credentials = storage_path('framework/testing-fcm.json');
        file_put_contents($this->credentials, json_encode(['client_email' => 'phpunit@test.iam.gserviceaccount.com', 'private_key' => $pem]));
    }

    protected function tearDown(): void
    {
        @unlink($this->credentials);
        parent::tearDown();
    }

    private function owner(): string
    {
        return User::query()->where('email', 'owner@monarch.app')->firstOrFail()->createToken('phpunit')->plainTextToken;
    }

    private function enableFcm(): void
    {
        config(['monarch.fcm.project_id' => 'phpunit-project', 'monarch.fcm.credentials' => $this->credentials]);
    }

    public function test_disabled_fcm_returns_immediately_without_dropping_a_status(): void
    {
        config(['monarch.fcm.project_id' => null, 'monarch.fcm.credentials' => null]);
        $r = $this->withToken($this->owner())->postJson('/api/admin/notifications', [
            'title_ar' => 'عنوان', 'body_ar' => 'نص', 'target_type' => 'user', 'target_value' => '1',
        ])->assertOk();
        $this->assertSame('disabled', $r->json('push'));
        $this->assertGreaterThan(0, $r->json('recipients'));
        $this->assertSame(0, DB::table('notification_deliveries')->where('notification_id', $r->json('id'))->count());
    }

    public function test_database_queue_enqueues_without_sending(): void
    {
        $this->enableFcm();
        config(['queue.default' => 'database']);
        $uid = (int) DB::table('users')->where('role', 'customer')->where('status', 'active')->whereNull('deleted_at')->value('id');
        DB::table('device_tokens')->insert(['user_id' => $uid, 'token' => 'queued-token-' . uniqid() . str_repeat('a', 16), 'platform' => 'android', 'created_at' => Monarch::now()]);
        $r = $this->withToken($this->owner())->postJson('/api/admin/notifications', [
            'title_ar' => 'عنوان', 'body_ar' => 'نص', 'target_type' => 'user', 'target_value' => (string) $uid,
        ])->assertOk();
        $this->assertSame('queued', $r->json('push'));
        $this->assertSame(0, DB::table('notification_deliveries')->where('notification_id', $r->json('id'))->count());
        $this->assertTrue(DB::table('jobs')->where('payload', 'like', '%DispatchFcmNotification%')->exists());
    }

    public function test_every_token_is_delivered_past_the_old_5000_cap_in_batches(): void
    {
        $this->enableFcm();
        Http::fake(function ($request) {
            if (str_contains($request->url(), 'oauth2.googleapis.com')) return Http::response(['access_token' => 'tok'], 200);
            return Http::response(['name' => 'ok'], 200);
        });
        $uid = (int) DB::table('users')->where('role', 'customer')->where('status', 'active')->whereNull('deleted_at')->value('id');
        $now = Monarch::now();
        $rows = [];
        for ($i = 0; $i < 60; $i++) $rows[] = ['user_id' => $uid, 'token' => 'batch-' . $i . '-' . uniqid() . str_repeat('b', 12), 'platform' => 'android', 'created_at' => $now];
        DB::table('device_tokens')->insert($rows);
        $id = DB::table('notifications')->insertGetId(['title_ar' => 'عنوان', 'body_ar' => 'نص', 'target_type' => 'user', 'target_value' => (string) $uid, 'recipients' => 1, 'created_at' => $now]);
        (new DispatchFcmNotification($id, [$uid]))->handle();
        $this->assertSame(60, DB::table('notification_deliveries')->where('notification_id', $id)->count());
        $this->assertSame(60, DB::table('notification_deliveries')->where('notification_id', $id)->where('status', 'sent')->count());
    }

    public function test_retry_then_success_does_not_send_twice(): void
    {
        $this->enableFcm();
        $calls = 0;
        Http::fake(function ($request) use (&$calls) {
            if (str_contains($request->url(), 'oauth2.googleapis.com')) return Http::response(['access_token' => 'tok'], 200);
            $calls++;
            if ($calls === 1) return Http::response('unavailable', 503);
            return Http::response(['name' => 'ok'], 200);
        });
        $uid = (int) DB::table('users')->where('role', 'customer')->where('status', 'active')->whereNull('deleted_at')->value('id');
        $tokenId = DB::table('device_tokens')->insertGetId(['user_id' => $uid, 'token' => 'retry-' . uniqid() . str_repeat('c', 16), 'platform' => 'android', 'created_at' => Monarch::now()]);
        $nid = DB::table('notifications')->insertGetId(['title_ar' => 'عنوان', 'body_ar' => 'نص', 'target_type' => 'user', 'recipients' => 1, 'created_at' => Monarch::now()]);
        $did = DB::table('notification_deliveries')->insertGetId(['notification_id' => $nid, 'device_token_id' => $tokenId, 'status' => 'pending', 'attempts' => 0, 'updated_at' => Monarch::now()]);
        try {
            PushService::deliverBatch($nid, [$did]);
            $this->fail('temporary FCM failure should retry');
        } catch (FcmTemporaryException) {
        }
        $this->assertSame('pending', DB::table('notification_deliveries')->where('id', $did)->value('status'));
        PushService::deliverBatch($nid, [$did]);
        $this->assertSame('sent', DB::table('notification_deliveries')->where('id', $did)->value('status'));
        $before = $calls;
        PushService::deliverBatch($nid, [$did]);
        $this->assertSame($before, $calls);
    }

    public function test_unregistered_token_is_invalid_and_not_retried(): void
    {
        $this->enableFcm();
        Http::fake(function ($request) {
            if (str_contains($request->url(), 'oauth2.googleapis.com')) return Http::response(['access_token' => 'tok'], 200);
            return Http::response(['error' => ['status' => 'NOT_FOUND', 'details' => [['errorCode' => 'UNREGISTERED']]]], 404);
        });
        $uid = (int) DB::table('users')->where('role', 'customer')->where('status', 'active')->whereNull('deleted_at')->value('id');
        $token = 'gone-' . uniqid() . str_repeat('d', 16);
        $tokenId = DB::table('device_tokens')->insertGetId(['user_id' => $uid, 'token' => $token, 'platform' => 'android', 'created_at' => Monarch::now()]);
        $nid = DB::table('notifications')->insertGetId(['title_ar' => 'عنوان', 'body_ar' => 'نص', 'target_type' => 'user', 'recipients' => 1, 'created_at' => Monarch::now()]);
        $did = DB::table('notification_deliveries')->insertGetId(['notification_id' => $nid, 'device_token_id' => $tokenId, 'status' => 'pending', 'attempts' => 0, 'updated_at' => Monarch::now()]);
        PushService::deliverBatch($nid, [$did]);
        $this->assertSame('invalid', DB::table('notification_deliveries')->where('id', $did)->value('status'));
        $this->assertNull(DB::table('device_tokens')->where('token', $token)->value('id'));
    }

    public function test_a_live_lease_blocks_a_second_worker_until_it_expires(): void
    {
        $this->enableFcm();
        $calls = 0;
        Http::fake(function ($request) use (&$calls) {
            if (str_contains($request->url(), 'oauth2.googleapis.com')) return Http::response(['access_token' => 'tok'], 200);
            $calls++;
            return Http::response(['name' => 'ok'], 200);
        });
        [$nid, $did] = $this->pendingDelivery();
        $now = Monarch::now();
        DB::table('notification_deliveries')->where('id', $did)->update(['lease_token' => 'held-by-other', 'lease_until' => $now + 120000]);

        PushService::deliverBatch($nid, [$did]);
        $this->assertSame(0, $calls);
        $this->assertSame('pending', DB::table('notification_deliveries')->where('id', $did)->value('status'));
        $this->assertSame('held-by-other', DB::table('notification_deliveries')->where('id', $did)->value('lease_token'));

        DB::table('notification_deliveries')->where('id', $did)->update(['lease_until' => $now - 1000]);
        PushService::deliverBatch($nid, [$did]);
        $this->assertSame(1, $calls);
        $row = DB::table('notification_deliveries')->where('id', $did)->first();
        $this->assertSame('sent', $row->status);
        $this->assertNull($row->lease_token);
        $this->assertNull($row->lease_until);

        PushService::deliverBatch($nid, [$did]);
        $this->assertSame(1, $calls);
    }

    public function test_recover_sends_an_expired_lease_and_leaves_a_live_one(): void
    {
        $this->enableFcm();
        Http::fake(function ($request) {
            if (str_contains($request->url(), 'oauth2.googleapis.com')) return Http::response(['access_token' => 'tok'], 200);
            return Http::response(['name' => 'ok'], 200);
        });
        [$nid, $expired] = $this->pendingDelivery();
        [, $live] = $this->pendingDelivery($nid);
        $now = Monarch::now();
        DB::table('notification_deliveries')->where('id', $expired)->update(['lease_token' => 'expired', 'lease_until' => $now - 1000]);
        DB::table('notification_deliveries')->where('id', $live)->update(['lease_token' => 'live', 'lease_until' => $now + 120000]);

        $this->artisan('monarch:recover-deliveries', ['--min-age' => 0])->assertSuccessful();

        $this->assertSame('sent', DB::table('notification_deliveries')->where('id', $expired)->value('status'));
        $liveRow = DB::table('notification_deliveries')->where('id', $live)->first();
        $this->assertSame('pending', $liveRow->status);
        $this->assertSame('live', $liveRow->lease_token);
    }

    public function test_failed_dispatch_is_completed_by_the_outbox(): void
    {
        $this->enableFcm();
        $this->app->bind('monarch.fcm.dispatch', fn () => function () {
            throw new \RuntimeException('dispatch failed');
        });
        $uid = (int) DB::table('users')->where('role', 'customer')->where('status', 'active')->whereNull('deleted_at')->value('id');
        DB::table('device_tokens')->insert(['user_id' => $uid, 'token' => 'outbox-' . uniqid() . str_repeat('e', 16), 'platform' => 'android', 'created_at' => Monarch::now()]);
        $r = $this->withToken($this->owner())->postJson('/api/admin/notifications', [
            'title_ar' => 'عنوان', 'body_ar' => 'نص', 'target_type' => 'user', 'target_value' => (string) $uid,
        ])->assertOk();
        $id = (int) $r->json('id');
        $this->assertSame('queued_pending', $r->json('push'));
        $this->assertNotNull(DB::table('notifications')->where('id', $id)->value('id'));
        $this->assertNull(DB::table('notification_outbox')->where('notification_id', $id)->value('dispatched_at'));
        $this->assertSame(0, DB::table('notification_deliveries')->where('notification_id', $id)->count());

        $this->app->offsetUnset('monarch.fcm.dispatch');
        Http::fake(function ($request) {
            if (str_contains($request->url(), 'oauth2.googleapis.com')) return Http::response(['access_token' => 'tok'], 200);
            return Http::response(['name' => 'ok'], 200);
        });
        $this->artisan('monarch:recover-deliveries', ['--min-age' => 0])->assertSuccessful();

        $this->assertNotNull(DB::table('notification_outbox')->where('notification_id', $id)->value('dispatched_at'));
        $this->assertGreaterThan(0, DB::table('notification_deliveries')->where('notification_id', $id)->count());
        $this->assertSame(0, DB::table('notification_deliveries')->where('notification_id', $id)->where('status', '!=', 'sent')->count());
    }

    /** @return array{0:int,1:int} */
    private function pendingDelivery(?int $notificationId = null): array
    {
        $uid = (int) DB::table('users')->where('role', 'customer')->where('status', 'active')->whereNull('deleted_at')->value('id');
        $tokenId = DB::table('device_tokens')->insertGetId([
            'user_id' => $uid, 'token' => 'lease-' . uniqid() . str_repeat('f', 16), 'platform' => 'android', 'created_at' => Monarch::now(),
        ]);
        $nid = $notificationId ?? DB::table('notifications')->insertGetId([
            'title_ar' => 'عنوان', 'body_ar' => 'نص', 'target_type' => 'user', 'recipients' => 1, 'created_at' => Monarch::now(),
        ]);
        $did = DB::table('notification_deliveries')->insertGetId([
            'notification_id' => $nid, 'device_token_id' => $tokenId, 'status' => 'pending', 'attempts' => 0, 'updated_at' => Monarch::now(),
        ]);
        return [$nid, $did];
    }
}
