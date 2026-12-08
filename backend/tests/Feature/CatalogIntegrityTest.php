<?php

namespace Tests\Feature;

use App\Services\Monetization\SubscriptionService;
use App\Support\Access;
use App\Support\Monarch;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class CatalogIntegrityTest extends TestCase
{
    use DatabaseTransactions;

    public function test_composeCatalog_drops_expired_offers_and_dead_banners(): void
    {
        $now = Monarch::now();
        $out = Monarch::composeCatalog([
            'meta' => ['banners' => [
                ['id' => 1, 'link' => ['type' => 'offer', 'value' => 'dead']],
                ['id' => 2, 'link' => ['type' => 'offer', 'value' => 'live']],
                ['id' => 3, 'link' => ['type' => 'vendor', 'value' => 'gone']],
            ]],
            'vendors' => [['id' => 'v1'], ['id' => 'gone']],
            'offers' => [
                ['id' => 'live', 'oid' => 1, 'v' => 'v1', 'endsAt' => $now + 10000, 'startsAt' => $now - 1000, 'max' => null],
                ['id' => 'dead', 'oid' => 2, 'v' => 'v1', 'endsAt' => $now - 1000, 'startsAt' => $now - 2000, 'max' => null],
            ],
        ], []);
        $this->assertCount(1, $out['offers']);
        $this->assertSame('live', $out['offers'][0]['id']);
        $this->assertCount(1, $out['vendors']);
        $this->assertSame('v1', $out['vendors'][0]['id']);
        $ids = array_column($out['banners'], 'id');
        $this->assertSame([2], $ids);
    }

    public function test_composeCatalog_drops_expired_even_when_structure_cache_is_stale(): void
    {
        $now = Monarch::now();
        Cache::put('monarch.catalog.structure', [
            'meta' => ['banners' => []],
            'vendors' => [['id' => 'stale']],
            'offers' => [['id' => 'stale', 'oid' => 9, 'v' => 'stale', 'endsAt' => $now - 1, 'startsAt' => $now - 2000, 'max' => null]],
        ], 30);
        Cache::put('monarch.catalog.counts', [], 15);
        $out = Monarch::cachedCatalog();
        $this->assertSame([], $out['offers']);
        $this->assertSame([], $out['vendors']);
    }

    public function test_grace_merchant_is_absent_from_bootstrap_and_loyalty_directory(): void
    {
        $t = Monarch::now();
        $mid = DB::table('merchants')->insertGetId([
            'slug' => 'grace' . $t, 'type' => 'restaurant', 'name_ar' => 'سماح', 'name_en' => 'Grace',
            'status' => 'active', 'commission_rate' => 2, 'permissions' => json_encode(Access::MERCHANT_PERMS),
            'subscription_enforced' => 1, 'created_at' => $t, 'approved_at' => $t,
        ]);
        $bid = DB::table('branches')->insertGetId(['merchant_id' => $mid, 'name_ar' => 'رئيسي', 'name_en' => 'Main', 'active' => 1, 'created_at' => $t]);
        $oid = DB::table('offers')->insertGetId([
            'slug' => 'g' . $t, 'merchant_id' => $mid, 'branch_id' => $bid, 'title_ar' => 'عرض', 'title_en' => 'O',
            'old_price' => 20000, 'price' => 10000, 'starts_at' => $t - 1000, 'ends_at' => $t + 86400000 * 30,
            'status' => 'active', 'created_at' => $t, 'updated_at' => $t,
        ]);
        DB::table('offers')->where('id', $oid)->update(['slug' => 'g' . $oid]);
        $uid = DB::table('users')->insertGetId([
            'role' => 'merchant', 'name' => 'O', 'email' => 'g' . $t . '@t.sy', 'password_hash' => 'x',
            'status' => 'active', 'is_owner' => 1, 'merchant_id' => $mid, 'created_at' => $t,
        ]);
        $pid = DB::table('subscription_plans')->insertGetId([
            'name_ar' => 'خطة', 'name_en' => 'Plan', 'slug' => 'gp' . $t,
            'billing_model' => 'commission_only', 'billing_period' => 'monthly',
            'price' => 0, 'currency' => 'SYP', 'trial_days' => 0, 'grace_days' => 7,
            'commission_model' => 'percentage', 'commission_rate' => 2,
            'loyalty_eligible' => 1, 'is_active' => 1, 'is_public' => 1, 'sort_order' => 1, 'created_at' => $t,
        ]);
        SubscriptionService::publishVersion($pid, 1, [
            'store.visibility.enabled' => ['mode' => 'limited', 'value' => true],
            'loyalty.enabled' => ['mode' => 'limited', 'value' => true],
        ]);
        $sub = SubscriptionService::request($mid, $pid, $uid, false);
        DB::table('loyalty_programs')->updateOrInsert(
            ['merchant_id' => $mid],
            ['status' => 'active', 'loyalty_rate' => 5, 'currency_per_point' => 10, 'points_rounding_mode' => 'floor', 'conversion_rule_version' => 1, 'created_at' => $t]
        );
        $slug = DB::table('merchants')->where('id', $mid)->value('slug');
        Monarch::bustCatalog();
        $before = collect($this->getJson('/api/public/bootstrap')->assertOk()->json('vendors'))->firstWhere('id', $slug);
        $this->assertNotNull($before);
        DB::table('merchant_subscriptions')->where('id', $sub->id)->update([
            'status' => 'grace', 'grace_period_ends_at' => $t + 86400000, 'updated_at' => $t,
        ]);
        DB::table('merchant_visibility_periods')->where('merchant_id', $mid)->where('status', 'active')->update(['status' => 'expired']);
        Monarch::bustCatalog();
        $after = collect($this->getJson('/api/public/bootstrap')->assertOk()->json('vendors'))->firstWhere('id', $slug);
        $this->assertNull($after);
        $cust = $this->postJson('/api/public/session', ['device' => 'phpunit-loy-' . uniqid()])->assertOk();
        $dir = $this->withToken($cust->json('token'))->getJson('/api/public/loyalty/merchants')->assertOk()->json();
        $this->assertFalse(collect($dir)->contains(fn ($r) => ($r['merchant'] ?? '') === $slug));
    }
}
