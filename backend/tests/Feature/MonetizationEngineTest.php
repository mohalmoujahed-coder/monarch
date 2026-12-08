<?php
namespace Tests\Feature;

use App\Models\User;
use App\Services\Monetization\LoyaltyService;
use App\Services\Monetization\OutboxService;
use App\Services\Monetization\SubscriptionService;
use App\Support\Access;
use App\Support\Monarch;
use App\Support\Monetization;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class MonetizationEngineTest extends TestCase
{
    use DatabaseTransactions;

    private function seedMerchant(bool $enforced = false): array
    {
        $t = Monarch::now();
        $mid = DB::table('merchants')->insertGetId([
            'slug' => 't' . $t, 'type' => 'restaurant', 'name_ar' => 'تجريبي', 'name_en' => 'Test',
            'status' => 'active', 'commission_rate' => 2, 'permissions' => json_encode(Access::MERCHANT_PERMS),
            'subscription_enforced' => $enforced ? 1 : 0, 'created_at' => $t, 'approved_at' => $t,
        ]);
        $bid = DB::table('branches')->insertGetId(['merchant_id' => $mid, 'name_ar' => 'رئيسي', 'name_en' => 'Main', 'active' => 1, 'created_at' => $t]);
        $oid = DB::table('offers')->insertGetId([
            'slug' => 'o' . $t, 'merchant_id' => $mid, 'branch_id' => $bid, 'title_ar' => 'عرض', 'title_en' => 'Offer',
            'old_price' => 20000, 'price' => 10000, 'starts_at' => $t - 1000, 'ends_at' => $t + 86400000 * 30,
            'status' => 'active', 'created_at' => $t, 'updated_at' => $t,
        ]);
        $uid = DB::table('users')->insertGetId([
            'role' => 'merchant', 'name' => 'Owner', 'email' => 'o' . $t . '@t.sy', 'password_hash' => 'x',
            'status' => 'active', 'is_owner' => 1, 'merchant_id' => $mid, 'created_at' => $t,
        ]);
        $token = User::query()->find($uid)->createToken('phpunit')->plainTextToken;
        return compact('mid', 'bid', 'oid', 'uid', 'token', 't');
    }

    private function customer(): array
    {
        $r = $this->postJson('/api/public/session', ['device' => 'phpunit-' . uniqid()])->assertOk();
        $id = $r->json('user.id');
        DB::table('users')->where('id', $id)->update(['name' => 'C', 'phone' => 't' . $id, 'age' => 30, 'gender' => 'male', 'phone_verified_at' => Monarch::now()]);
        return ['id' => $id, 'token' => $r->json('token')];
    }

    public function test_commission_is_two_percent_of_offer_price_not_invoice(): void
    {
        $m = $this->seedMerchant();
        $c = $this->customer();
        $offer = DB::table('offers')->where('id', $m['oid'])->first();
        $code = $this->withToken($c['token'])->postJson('/api/public/claims', ['offer' => $offer->slug])->assertOk()->json('code');
        $r = $this->withToken($m['token'])->postJson('/api/merchant/redeem', ['code' => $code, 'branch_id' => $m['bid']])->assertOk();
        $this->assertSame(10000, $r->json('gross'));
        $this->assertSame(200, $r->json('commission'));
        $claimId = DB::table('claims')->where('code', $code)->value('id');
        $this->withToken($m['token'])->postJson('/api/merchant/invoice-reports', ['claim_id' => $claimId, 'invoice_amount' => 100000])->assertOk();
        $row = DB::table('transactions')->where('claim_id', $claimId)->first();
        $this->assertSame(200, (int) $row->commission);
        $this->assertSame(10000, (int) $row->gross);
        $this->assertSame(100000, (int) DB::table('merchant_invoice_reports')->where('claim_id', $claimId)->value('invoice_amount'));
    }

    public function test_loyalty_uses_offer_price_snapshot_and_outbox_is_idempotent(): void
    {
        $m = $this->seedMerchant();
        DB::table('loyalty_programs')->insert([
            'merchant_id' => $m['mid'], 'status' => 'active', 'loyalty_rate' => 5, 'currency_per_point' => 10,
            'points_rounding_mode' => 'floor', 'conversion_rule_version' => 1, 'created_at' => Monarch::now(),
        ]);
        $fid = DB::table('subscription_features')->where('feature_key', 'loyalty.enabled')->value('id');
        DB::table('merchant_entitlements')->insert([
            'merchant_id' => $m['mid'], 'feature_id' => $fid, 'value_json' => json_encode(['mode' => 'limited', 'value' => true]),
            'source_type' => 'admin_override', 'valid_from' => 0, 'created_at' => Monarch::now(),
        ]);
        $c = $this->customer();
        $slug = DB::table('offers')->where('id', $m['oid'])->value('slug');
        $this->withToken($c['token'])->postJson('/api/public/claims', ['offer' => $slug])->assertOk();
        $this->assertSame(0, (int) DB::table('loyalty_transactions')->where('user_id', $c['id'])->count());
        $code = DB::table('claims')->where('user_id', $c['id'])->value('code');
        $this->withToken($m['token'])->postJson('/api/merchant/redeem', ['code' => $code, 'branch_id' => $m['bid']])->assertOk();
        $this->assertSame(0, (int) DB::table('loyalty_transactions')->where('type', 'earn')->count());
        $out = DB::table('system_outbox')->where('idempotency_key', 'loyalty_earn:' . DB::table('claims')->where('code', $code)->value('id'))->first();
        $this->assertNotNull($out);
        $payload = json_decode($out->payload_json, true);
        $this->assertSame(10000, $payload['offer_price_snapshot']);
        $this->assertSame(50, $payload['points']); // 5% of 10000 = 500 SYP / 10
        DB::table('loyalty_programs')->where('merchant_id', $m['mid'])->update(['loyalty_rate' => 50, 'currency_per_point' => 1]);
        OutboxService::processBatch(10);
        OutboxService::processBatch(10);
        $this->assertSame(1, (int) DB::table('loyalty_transactions')->where('type', 'earn')->where('user_id', $c['id'])->count());
        $this->assertSame(50, (int) DB::table('loyalty_transactions')->where('type', 'earn')->where('user_id', $c['id'])->value('points'));
        $this->assertSame(50, (int) DB::table('loyalty_balances')->where('user_id', $c['id'])->value('available_points'));
    }

    public function test_hidden_store_is_dropped_from_catalog_and_new_claims(): void
    {
        $m = $this->seedMerchant(true);
        DB::table('merchant_visibility_periods')->insert([
            'merchant_id' => $m['mid'], 'starts_at' => 1, 'ends_at' => 2, 'status' => 'expired', 'created_at' => Monarch::now(),
        ]);
        Monarch::bustCatalog();
        $boot = $this->getJson('/api/public/bootstrap')->assertOk()->json();
        $slug = DB::table('merchants')->where('id', $m['mid'])->value('slug');
        foreach ($boot['vendors'] as $v) $this->assertNotSame($slug, $v['id']);
        $c = $this->customer();
        $oslug = DB::table('offers')->where('id', $m['oid'])->value('slug');
        $this->withToken($c['token'])->postJson('/api/public/claims', ['offer' => $oslug])->assertStatus(404)->assertJsonPath('error', 'unavailable');
        $this->getJson('/api/public/reviews/' . $slug)->assertOk()->assertExactJson([]);
    }

    public function test_compatibility_merchant_is_unchanged(): void
    {
        $m = $this->seedMerchant(false);
        Monarch::bustCatalog();
        $slug = DB::table('merchants')->where('id', $m['mid'])->value('slug');
        $oslug = DB::table('offers')->where('id', $m['oid'])->value('slug');
        $boot = $this->getJson('/api/public/bootstrap')->assertOk()->json();
        $this->assertTrue(collect($boot['vendors'])->contains(fn ($v) => ($v['id'] ?? null) === $slug));
        $this->assertTrue(collect($boot['offers'])->contains(fn ($o) => ($o['id'] ?? null) === $oslug));
        $c = $this->customer();
        $this->withToken($c['token'])->postJson('/api/public/claims', ['offer' => $oslug])->assertOk();
    }

    public function test_invoice_report_does_not_change_loyalty_or_commission(): void
    {
        $m = $this->seedMerchant();
        DB::table('loyalty_programs')->insert([
            'merchant_id' => $m['mid'], 'status' => 'active', 'loyalty_rate' => 5, 'currency_per_point' => 10,
            'points_rounding_mode' => 'floor', 'conversion_rule_version' => 1, 'created_at' => Monarch::now(),
        ]);
        $c = $this->customer();
        $slug = DB::table('offers')->where('id', $m['oid'])->value('slug');
        $code = $this->withToken($c['token'])->postJson('/api/public/claims', ['offer' => $slug])->assertOk()->json('code');
        $this->withToken($m['token'])->postJson('/api/merchant/redeem', ['code' => $code, 'branch_id' => $m['bid']])->assertOk();
        $claimId = DB::table('claims')->where('code', $code)->value('id');
        $this->withToken($m['token'])->postJson('/api/merchant/invoice-reports', ['claim_id' => $claimId, 'invoice_amount' => 999999])->assertOk();
        OutboxService::processBatch(10);
        $this->assertSame(200, (int) DB::table('transactions')->where('claim_id', $claimId)->value('commission'));
        $this->assertSame(50, (int) DB::table('loyalty_transactions')->where('claim_id', $claimId)->value('points'));
        $this->withToken($m['token'])->postJson('/api/merchant/redeem', ['code' => $code, 'branch_id' => $m['bid']])->assertStatus(409)->assertJsonPath('error', 'already_redeemed');
        $this->assertSame(1, (int) DB::table('transactions')->where('claim_id', $claimId)->count());
        $this->assertSame(1, (int) DB::table('loyalty_transactions')->where('claim_id', $claimId)->where('type', 'earn')->count());
    }

    private function seedPlan(): int
    {
        $now = Monarch::now();
        $pid = DB::table('subscription_plans')->insertGetId([
            'name_ar' => 'تجريبي', 'name_en' => 'Test', 'slug' => 'tplan' . $now,
            'billing_model' => 'commission_only', 'billing_period' => 'monthly',
            'price' => 0, 'currency' => 'SYP', 'trial_days' => 0, 'grace_days' => 7,
            'commission_model' => 'percentage', 'commission_rate' => 2,
            'loyalty_eligible' => 0, 'is_active' => 1, 'is_public' => 1, 'sort_order' => 1,
            'created_at' => $now,
        ]);
        SubscriptionService::publishVersion($pid, 1, [
            'store.visibility.enabled' => ['mode' => 'limited', 'value' => true],
            'offers.active.limit' => ['mode' => 'limited', 'value' => 10],
        ]);
        return $pid;
    }

    public function test_merchant_without_plan_gets_na_subscription_payload(): void
    {
        $m = $this->seedMerchant();
        $r = $this->withToken($m['token'])->getJson('/api/merchant/subscription')->assertOk();
        $this->assertNull($r->json('subscription'));
        $this->assertSame('na', $r->json('paid_label'));
        $this->withToken($m['token'])->getJson('/api/merchant/subscription/stats')->assertOk()->assertJsonPath('paid_label', 'na');
    }

    public function test_merchant_subscription_exposes_duration_and_paid_label(): void
    {
        $m = $this->seedMerchant();
        SubscriptionService::request($m['mid'], $this->seedPlan(), $m['uid'], false);
        $r = $this->withToken($m['token'])->getJson('/api/merchant/subscription')->assertOk();
        $this->assertSame('na', $r->json('paid_label'));
        $this->assertSame('na', $r->json('subscription.paid_label'));
        $this->assertSame(30, (int) $r->json('period_days'));
        $this->assertGreaterThan(0, (int) $r->json('days_left'));
        $st = $this->withToken($m['token'])->getJson('/api/merchant/subscription/stats')->assertOk();
        $this->assertSame('na', $st->json('paid_label'));
        $this->assertArrayHasKey('gross', $st->json('all'));
        $this->assertArrayHasKey('commission', $st->json('period'));
        $this->assertArrayHasKey('effective_rate', $st->json());
        $this->assertSame('merchant_reported_sales', $st->json('reported_sales.label'));
    }

    public function test_admin_subscriptions_and_overview_include_merchant_rates(): void
    {
        $m = $this->seedMerchant();
        SubscriptionService::request($m['mid'], $this->seedPlan(), $m['uid'], false);
        $t = Monarch::now();
        $aid = DB::table('users')->insertGetId([
            'role' => 'super_admin', 'name' => 'Admin', 'email' => 'a' . $t . '@t.sy',
            'password_hash' => 'x', 'status' => 'active', 'is_owner' => 1, 'created_at' => $t,
        ]);
        $token = User::query()->find($aid)->createToken('phpunit')->plainTextToken;
        $list = $this->withToken($token)->getJson('/api/admin/subscriptions')->assertOk()->json();
        $this->assertNotEmpty($list);
        $this->assertSame('na', $list[0]['paid_label']);
        $this->assertSame(30, (int) $list[0]['period_days']);
        $ov = $this->withToken($token)->getJson('/api/admin/monetization/overview')->assertOk();
        $this->assertGreaterThanOrEqual(1, (int) $ov->json('kpis.subscribed_merchants'));
        $this->assertNotEmpty($ov->json('merchants'));
        $this->assertSame('na', $ov->json('merchants.0.paid_label'));
    }

    public function test_admin_issues_invoice_and_marks_it_paid(): void
    {
        $m = $this->seedMerchant();
        $sub = SubscriptionService::request($m['mid'], $this->seedPlan(), $m['uid'], false);
        $t = Monarch::now();
        $aid = DB::table('users')->insertGetId([
            'role' => 'super_admin', 'name' => 'Admin', 'email' => 'pay' . $t . '@t.sy',
            'password_hash' => 'x', 'status' => 'active', 'is_owner' => 1, 'created_at' => $t,
        ]);
        $token = User::query()->find($aid)->createToken('phpunit')->plainTextToken;
        $this->withToken($token)->postJson('/api/admin/subscriptions/' . $sub->id . '/invoices', ['amount' => 5000])->assertOk();
        $invId = (int) DB::table('subscription_invoices')->where('subscription_id', $sub->id)->value('id');
        $this->assertSame('issued', DB::table('subscription_invoices')->where('id', $invId)->value('status'));
        $this->withToken($m['token'])->getJson('/api/merchant/invoices')->assertOk()->assertJsonCount(1);
        $this->assertSame('unpaid', $this->withToken($m['token'])->getJson('/api/merchant/subscription')->assertOk()->json('paid_label'));
        $this->withToken($token)->postJson('/api/admin/monetization/invoices/' . $invId . '/mark-paid')->assertOk();
        $this->assertSame('paid', DB::table('subscription_invoices')->where('id', $invId)->value('status'));
        $this->assertSame('paid', $this->withToken($m['token'])->getJson('/api/merchant/subscription')->assertOk()->json('paid_label'));
    }

    public function test_paid_label_unpaid_when_invoice_issued(): void
    {
        $sub = (object) ['id' => 1, 'billing_model' => 'fixed_subscription'];
        $this->assertSame('unpaid', Monetization::paidLabel($sub, null));
        $this->assertSame('paid', Monetization::paidLabel($sub, (object) ['status' => 'paid']));
        $this->assertSame('pending', Monetization::paidLabel($sub, (object) ['status' => 'pending_payment']));
        $this->assertSame('na', Monetization::paidLabel((object) ['billing_model' => 'commission_only'], null));
    }
}
