<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Monetization\RolloutService;
use App\Services\Monetization\SubscriptionService;
use App\Support\Access;
use App\Support\Monarch;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class SubscriptionRolloutTest extends TestCase
{
    use DatabaseTransactions;

    private function merchant(): array
    {
        $t = Monarch::now();
        $mid = DB::table('merchants')->insertGetId([
            'slug' => 'ro' . $t . random_int(100, 999), 'type' => 'restaurant', 'name_ar' => 'انتقال', 'name_en' => 'Roll',
            'status' => 'active', 'commission_rate' => 2, 'permissions' => json_encode(Access::MERCHANT_PERMS),
            'subscription_enforced' => 0, 'created_at' => $t, 'approved_at' => $t,
        ]);
        $bid = DB::table('branches')->insertGetId(['merchant_id' => $mid, 'name_ar' => 'رئيسي', 'name_en' => 'Main', 'active' => 1, 'created_at' => $t]);
        $uid = DB::table('users')->insertGetId([
            'role' => 'merchant', 'name' => 'O', 'email' => 'ro' . $t . random_int(10, 99) . '@t.sy', 'password_hash' => 'x',
            'status' => 'active', 'is_owner' => 1, 'merchant_id' => $mid, 'created_at' => $t,
        ]);
        $oid = DB::table('offers')->insertGetId([
            'slug' => 'roo' . $t, 'merchant_id' => $mid, 'branch_id' => $bid, 'title_ar' => 'عرض', 'title_en' => 'O',
            'old_price' => 20000, 'price' => 10000, 'starts_at' => $t - 1000, 'ends_at' => $t + 86400000 * 30,
            'status' => 'active', 'created_at' => $t, 'updated_at' => $t,
        ]);
        DB::table('offers')->where('id', $oid)->update(['slug' => 'roo' . $oid]);
        return ['mid' => $mid, 'bid' => $bid, 'uid' => $uid, 'oid' => $oid, 'slug' => DB::table('merchants')->where('id', $mid)->value('slug')];
    }

    private function admin(): string
    {
        $t = Monarch::now();
        $id = DB::table('users')->insertGetId([
            'role' => 'super_admin', 'name' => 'A', 'email' => 'roa' . $t . '@t.sy', 'password_hash' => 'x',
            'status' => 'active', 'is_owner' => 1, 'created_at' => $t,
        ]);
        return User::query()->find($id)->createToken('phpunit')->plainTextToken;
    }

    private function plan(array $extra = [], array $features = []): int
    {
        $now = Monarch::now();
        $pid = DB::table('subscription_plans')->insertGetId(array_merge([
            'name_ar' => 'خطة انتقال', 'name_en' => 'Roll plan', 'slug' => 'rop' . $now . random_int(100, 999),
            'billing_model' => 'commission_only', 'billing_period' => 'monthly',
            'price' => 0, 'currency' => 'SYP', 'trial_days' => 0, 'grace_days' => 7,
            'commission_model' => 'percentage', 'commission_rate' => 2,
            'loyalty_eligible' => 1, 'is_active' => 1, 'is_public' => 1, 'sort_order' => 1, 'created_at' => $now,
        ], $extra));
        SubscriptionService::publishVersion($pid, 1, array_merge([
            'store.visibility.enabled' => ['mode' => 'limited', 'value' => true],
            'offers.active.limit' => ['mode' => 'limited', 'value' => 5],
            'offers.monthly.created.limit' => ['mode' => 'limited', 'value' => 10],
            'store.branches.limit' => ['mode' => 'limited', 'value' => 3],
            'staff.accounts.limit' => ['mode' => 'limited', 'value' => 5],
            'loyalty.rewards.limit' => ['mode' => 'unlimited', 'value' => null],
        ], $features));
        return $pid;
    }

    private function inCatalog(string $slug): bool
    {
        Monarch::bustCatalog();
        foreach ($this->getJson('/api/public/bootstrap')->assertOk()->json('vendors') as $v) {
            if ($v['id'] === $slug) return true;
        }
        return false;
    }

    public function test_enforce_without_plan_is_rejected_and_catalog_unchanged(): void
    {
        $m = $this->merchant();
        $this->assertTrue($this->inCatalog($m['slug']));
        $this->withToken($this->admin())->postJson('/api/admin/subscriptions/enforce', [
            'merchant_id' => $m['mid'], 'on' => true, 'reason' => 'تجربة',
        ])->assertStatus(409);
        $this->assertSame(0, (int) DB::table('merchants')->where('id', $m['mid'])->value('subscription_enforced'));
        $this->assertTrue($this->inCatalog($m['slug']));
    }

    public function test_assign_without_enforce_keeps_store_public(): void
    {
        $m = $this->merchant();
        $pid = $this->plan();
        $this->withToken($this->admin())->postJson('/api/admin/subscriptions', [
            'merchant_id' => $m['mid'], 'plan_id' => $pid,
        ])->assertOk()->assertJsonPath('enforced', false);
        $this->assertSame(0, (int) DB::table('merchants')->where('id', $m['mid'])->value('subscription_enforced'));
        $this->assertTrue($this->inCatalog($m['slug']));
    }

    public function test_overflow_blocks_until_override(): void
    {
        $m = $this->merchant();
        $t = Monarch::now();
        DB::table('offers')->insert([
            'slug' => 'ro2' . $t, 'merchant_id' => $m['mid'], 'branch_id' => $m['bid'], 'title_ar' => '2', 'title_en' => '2',
            'old_price' => 100, 'price' => 50, 'starts_at' => $t - 1000, 'ends_at' => $t + 86400000 * 30,
            'status' => 'active', 'created_at' => $t, 'updated_at' => $t,
        ]);
        $pid = $this->plan([], ['offers.active.limit' => ['mode' => 'limited', 'value' => 1]]);
        SubscriptionService::request($m['mid'], $pid, $m['uid'], false, true);
        $admin = $this->admin();
        $this->withToken($admin)->postJson('/api/admin/subscriptions/enforce', [
            'merchant_id' => $m['mid'], 'on' => true, 'reason' => 'فيض',
        ])->assertStatus(409)->assertJsonPath('error', 'overflow:offers.active.limit');
        $sub = DB::table('merchant_subscriptions')->where('merchant_id', $m['mid'])->value('id');
        $this->withToken($admin)->postJson('/api/admin/subscriptions/' . $sub . '/override', [
            'feature_key' => 'offers.active.limit', 'extra_units' => 2, 'reason' => 'تغطية العروض الحالية',
        ])->assertOk();
        $this->withToken($admin)->postJson('/api/admin/subscriptions/enforce', [
            'merchant_id' => $m['mid'], 'on' => true, 'reason' => 'بعد المنحة',
        ])->assertOk();
        $this->assertSame(1, (int) DB::table('merchants')->where('id', $m['mid'])->value('subscription_enforced'));
    }

    public function test_pending_paid_cannot_enforce(): void
    {
        $m = $this->merchant();
        $pid = $this->plan(['price' => 9000, 'billing_model' => 'fixed_subscription']);
        SubscriptionService::request($m['mid'], $pid, $m['uid'], false, true);
        $this->withToken($this->admin())->postJson('/api/admin/subscriptions/enforce', [
            'merchant_id' => $m['mid'], 'on' => true, 'reason' => 'دفع',
        ])->assertStatus(409)->assertJsonPath('error', 'pending');
        $this->assertTrue($this->inCatalog($m['slug']));
    }

    public function test_schedule_then_apply_due_enforces_ready_only(): void
    {
        $ready = $this->merchant();
        $pending = $this->merchant();
        $free = $this->plan();
        $paid = $this->plan(['price' => 8000, 'billing_model' => 'fixed_subscription', 'slug' => 'paid' . Monarch::now()]);
        $admin = $this->admin();
        SubscriptionService::request($ready['mid'], $free, $ready['uid'], false, true);
        SubscriptionService::request($pending['mid'], $paid, $pending['uid'], false, true);
        $this->withToken($admin)->postJson('/api/admin/subscriptions/rollout/schedule', [
            'merchant_id' => $ready['mid'], 'scheduled_at' => Monarch::now() - 1000,
        ])->assertOk();
        $this->withToken($admin)->postJson('/api/admin/subscriptions/rollout/schedule', [
            'merchant_id' => $pending['mid'], 'scheduled_at' => Monarch::now() - 1000,
        ])->assertOk();
        $n = RolloutService::applyDue();
        $this->assertSame(1, $n);
        $this->assertSame(1, (int) DB::table('merchants')->where('id', $ready['mid'])->value('subscription_enforced'));
        $this->assertSame(0, (int) DB::table('merchants')->where('id', $pending['mid'])->value('subscription_enforced'));
        $this->assertTrue($this->inCatalog($ready['slug']));
        $this->assertTrue($this->inCatalog($pending['slug']));
    }

    public function test_disable_restores_compatibility(): void
    {
        $m = $this->merchant();
        $pid = $this->plan();
        SubscriptionService::request($m['mid'], $pid, $m['uid'], false, true);
        $admin = $this->admin();
        $this->withToken($admin)->postJson('/api/admin/subscriptions/enforce', [
            'merchant_id' => $m['mid'], 'on' => true, 'reason' => 'تجريبي',
        ])->assertOk();
        $this->withToken($admin)->postJson('/api/admin/subscriptions/enforce', [
            'merchant_id' => $m['mid'], 'on' => false, 'reason' => 'rollback',
        ])->assertOk();
        $this->assertSame(0, (int) DB::table('merchants')->where('id', $m['mid'])->value('subscription_enforced'));
        $this->assertTrue($this->inCatalog($m['slug']));
    }

    public function test_reason_required_and_pilot_and_index(): void
    {
        $m = $this->merchant();
        $admin = $this->admin();
        $this->withToken($admin)->postJson('/api/admin/subscriptions/enforce', [
            'merchant_id' => $m['mid'], 'on' => true,
        ])->assertStatus(400);
        $this->withToken($admin)->postJson('/api/admin/subscriptions/rollout/pilot', [
            'merchant_id' => $m['mid'], 'on' => true,
        ])->assertOk()->assertJsonPath('pilot', true);
        $list = $this->withToken($admin)->getJson('/api/admin/subscriptions/rollout')->assertOk()->json();
        $this->assertTrue(collect($list)->contains(fn ($r) => ($r['merchant_id'] ?? 0) === $m['mid'] && !empty($r['pilot'])));
    }
}
