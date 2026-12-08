<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Monetization\LoyaltyService;
use App\Services\Monetization\OutboxService;
use App\Support\Access;
use App\Support\Monarch;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class LoyaltyReliabilityTest extends TestCase
{
    use DatabaseTransactions;

    private function merchant(): array
    {
        $t = Monarch::now();
        $mid = DB::table('merchants')->insertGetId([
            'slug' => 'loy' . $t . random_int(10, 99), 'type' => 'restaurant', 'name_ar' => 'ولاء', 'name_en' => 'L',
            'status' => 'active', 'commission_rate' => 2, 'permissions' => json_encode(Access::MERCHANT_PERMS),
            'subscription_enforced' => 0, 'created_at' => $t, 'approved_at' => $t,
        ]);
        $uid = DB::table('users')->insertGetId([
            'role' => 'customer', 'name' => 'C', 'email' => 'lc' . $t . '@t.sy', 'password_hash' => 'x',
            'status' => 'active', 'is_owner' => 0, 'created_at' => $t,
        ]);
        return ['mid' => $mid, 'uid' => $uid, 't' => $t];
    }

    private function admin(): string
    {
        $t = Monarch::now();
        $id = DB::table('users')->insertGetId([
            'role' => 'super_admin', 'name' => 'A', 'email' => 'la' . $t . '@t.sy', 'password_hash' => 'x',
            'status' => 'active', 'is_owner' => 1, 'created_at' => $t,
        ]);
        return User::query()->find($id)->createToken('phpunit')->plainTextToken;
    }

    public function test_stuck_processing_is_reclaimed_and_processed(): void
    {
        $m = $this->merchant();
        $now = Monarch::now();
        $claimId = 900001 + random_int(1, 99);
        $id = DB::table('system_outbox')->insertGetId([
            'event_type' => 'loyalty.earn', 'aggregate_type' => 'claim', 'aggregate_id' => (string) $claimId,
            'idempotency_key' => 'loyalty_earn:' . $claimId, 'payload_version' => 1,
            'payload_json' => json_encode([
                'merchant_id' => $m['mid'], 'user_id' => $m['uid'], 'claim_id' => $claimId,
                'transaction_id' => 1, 'program_id' => null, 'points' => 7,
            ]),
            'status' => 'processing', 'attempts' => 1, 'locked_at' => $now - 200000,
            'available_at' => $now - 200000, 'created_at' => $now,
        ]);
        $this->assertSame(1, OutboxService::reclaimStuck());
        $this->assertSame('pending', DB::table('system_outbox')->where('id', $id)->value('status'));
        OutboxService::processBatch(10);
        $this->assertSame('processed', DB::table('system_outbox')->where('id', $id)->value('status'));
        $this->assertSame(1, (int) DB::table('loyalty_transactions')->where('idempotency_key', 'loyalty_earn:' . $claimId)->count());
    }

    public function test_failed_after_eight_attempts_is_dead_until_replay(): void
    {
        $now = Monarch::now();
        $id = DB::table('system_outbox')->insertGetId([
            'event_type' => 'loyalty.earn', 'aggregate_type' => 'claim', 'aggregate_id' => '0',
            'idempotency_key' => 'poison:' . $now, 'payload_version' => 1,
            'payload_json' => json_encode(['merchant_id' => 0, 'user_id' => 0, 'claim_id' => 0, 'points' => 10]),
            'status' => 'pending', 'attempts' => 7, 'available_at' => $now - 1000, 'created_at' => $now,
        ]);
        OutboxService::processBatch(10);
        $this->assertSame('failed', DB::table('system_outbox')->where('id', $id)->value('status'));
        OutboxService::processBatch(10);
        $this->assertSame('failed', DB::table('system_outbox')->where('id', $id)->value('status'));
        $this->assertSame(8, (int) DB::table('system_outbox')->where('id', $id)->value('attempts'));
        OutboxService::replay($id);
        $row = DB::table('system_outbox')->where('id', $id)->first();
        $this->assertSame('pending', $row->status);
        $this->assertSame(0, (int) $row->attempts);
    }

    public function test_duplicate_processEarn_is_one_row(): void
    {
        $m = $this->merchant();
        $claimId = 800001 + random_int(1, 99);
        $snap = ['merchant_id' => $m['mid'], 'user_id' => $m['uid'], 'claim_id' => $claimId, 'transaction_id' => 1, 'program_id' => null, 'points' => 12];
        LoyaltyService::processEarn($snap);
        LoyaltyService::processEarn($snap);
        $this->assertSame(1, (int) DB::table('loyalty_transactions')->where('idempotency_key', 'loyalty_earn:' . $claimId)->count());
        $this->assertSame(12, (int) DB::table('loyalty_balances')->where('user_id', $m['uid'])->value('available_points'));
    }

    public function test_outbox_unique_insert_does_not_throw(): void
    {
        $now = Monarch::now();
        OutboxService::insert('loyalty.earn', 'claim', 1, 'dup-key-' . $now, ['points' => 1]);
        OutboxService::insert('loyalty.earn', 'claim', 1, 'dup-key-' . $now, ['points' => 1]);
        $this->assertSame(1, (int) DB::table('system_outbox')->where('idempotency_key', 'dup-key-' . $now)->count());
    }

    public function test_markPending_twice_does_not_abort(): void
    {
        $m = $this->merchant();
        LoyaltyService::markPending($m['mid'], $m['uid'], 5);
        LoyaltyService::markPending($m['mid'], $m['uid'], 7);
        $this->assertSame(12, (int) DB::table('loyalty_balances')->where('merchant_id', $m['mid'])->where('user_id', $m['uid'])->value('pending_points'));
        $this->assertSame(0, (int) DB::table('loyalty_balances')->where('merchant_id', $m['mid'])->where('user_id', $m['uid'])->value('available_points'));
    }

    public function test_replay_requires_loyalty_manage(): void
    {
        $t = Monarch::now();
        $viewer = DB::table('users')->insertGetId([
            'role' => 'admin', 'name' => 'V', 'email' => 'lv' . $t . '@t.sy', 'password_hash' => 'x',
            'status' => 'active', 'is_owner' => 1, 'permissions' => json_encode(['monetization.audit.view']), 'created_at' => $t,
        ]);
        $token = User::query()->find($viewer)->createToken('phpunit')->plainTextToken;
        $id = DB::table('system_outbox')->insertGetId([
            'event_type' => 'loyalty.earn', 'aggregate_type' => 'claim', 'aggregate_id' => '1',
            'idempotency_key' => 'replay-perm-' . $t, 'payload_version' => 1, 'payload_json' => '{}',
            'status' => 'failed', 'attempts' => 8, 'available_at' => $t, 'created_at' => $t,
        ]);
        $this->withToken($token)->postJson('/api/admin/monetization/outbox/' . $id . '/replay')->assertStatus(403);
        $this->withToken($this->admin())->postJson('/api/admin/monetization/outbox/' . $id . '/replay')->assertOk();
        $this->assertSame('pending', DB::table('system_outbox')->where('id', $id)->value('status'));
    }
}
