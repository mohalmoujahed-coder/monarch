<?php

namespace Tests\Feature;

use App\Models\User;
use App\Services\Monetization\BillingService;
use App\Services\Monetization\OutboxService;
use App\Services\Monetization\SubscriptionService;
use App\Support\Access;
use App\Support\Monarch;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class MonetizationP0Test extends TestCase
{
    use DatabaseTransactions;

    private function merchant(bool $enforced = false): array
    {
        $t = Monarch::now();
        $mid = DB::table('merchants')->insertGetId([
            'slug' => 'p0' . $t . random_int(10, 99), 'type' => 'restaurant', 'name_ar' => 'تاجر', 'name_en' => 'M',
            'status' => 'active', 'commission_rate' => 2, 'permissions' => json_encode(Access::MERCHANT_PERMS),
            'subscription_enforced' => $enforced ? 1 : 0, 'created_at' => $t, 'approved_at' => $t,
        ]);
        $bid = DB::table('branches')->insertGetId(['merchant_id' => $mid, 'name_ar' => 'رئيسي', 'name_en' => 'Main', 'active' => 1, 'created_at' => $t]);
        $uid = DB::table('users')->insertGetId([
            'role' => 'merchant', 'name' => 'Owner', 'email' => 'p0o' . $t . '@t.sy', 'password_hash' => 'x',
            'status' => 'active', 'is_owner' => 1, 'merchant_id' => $mid, 'created_at' => $t,
        ]);
        return ['mid' => $mid, 'bid' => $bid, 'uid' => $uid, 'token' => User::query()->find($uid)->createToken('phpunit')->plainTextToken, 't' => $t];
    }

    private function admin(): string
    {
        $t = Monarch::now();
        $id = DB::table('users')->insertGetId([
            'role' => 'super_admin', 'name' => 'A', 'email' => 'p0a' . $t . '@t.sy', 'password_hash' => 'x',
            'status' => 'active', 'is_owner' => 1, 'created_at' => $t,
        ]);
        return User::query()->find($id)->createToken('phpunit')->plainTextToken;
    }

    private function customer(): array
    {
        $r = $this->postJson('/api/public/session', ['device' => 'p0-' . uniqid()])->assertOk();
        $id = $r->json('user.id');
        DB::table('users')->where('id', $id)->update(['name' => 'C', 'phone' => 't' . $id, 'age' => 30, 'gender' => 'male', 'phone_verified_at' => Monarch::now()]);
        return ['id' => $id, 'token' => $r->json('token')];
    }

    private function plan(array $extra = [], array $features = []): int
    {
        $now = Monarch::now();
        $pid = DB::table('subscription_plans')->insertGetId(array_merge([
            'name_ar' => 'خطة', 'name_en' => 'Plan', 'slug' => 'p0p' . $now . random_int(1, 9),
            'billing_model' => 'fixed_subscription', 'billing_period' => 'monthly',
            'price' => 5000, 'currency' => 'SYP', 'trial_days' => 0, 'grace_days' => 7,
            'commission_model' => 'percentage', 'commission_rate' => 2,
            'loyalty_eligible' => 1, 'is_active' => 1, 'is_public' => 1, 'sort_order' => 1, 'created_at' => $now,
        ], $extra));
        SubscriptionService::publishVersion($pid, 1, array_merge([
            'store.visibility.enabled' => ['mode' => 'limited', 'value' => true],
            'offers.active.limit' => ['mode' => 'limited', 'value' => 2],
            'offers.monthly.created.limit' => ['mode' => 'limited', 'value' => 5],
        ], $features));
        return $pid;
    }

    private function liveOffer(array $m, string $status = 'active'): int
    {
        $t = Monarch::now();
        $id = DB::table('offers')->insertGetId([
            'slug' => 'p0o' . $t . random_int(10, 99), 'merchant_id' => $m['mid'], 'branch_id' => $m['bid'],
            'title_ar' => 'عرض', 'title_en' => 'O', 'old_price' => 20000, 'price' => 10000,
            'starts_at' => $t - 1000, 'ends_at' => $t + 86400000 * 30, 'status' => $status, 'created_at' => $t, 'updated_at' => $t,
        ]);
        DB::table('offers')->where('id', $id)->update(['slug' => 'p0o' . $id]);
        return $id;
    }

    public function test_compatibility_merchant_without_subscription_is_unchanged(): void
    {
        $m = $this->merchant(false);
        $oid = $this->liveOffer($m);
        Monarch::bustCatalog();
        $slug = DB::table('merchants')->where('id', $m['mid'])->value('slug');
        $oslug = DB::table('offers')->where('id', $oid)->value('slug');
        $boot = $this->getJson('/api/public/bootstrap')->assertOk()->json();
        $this->assertTrue(collect($boot['vendors'])->contains(fn ($v) => ($v['id'] ?? null) === $slug));
        $c = $this->customer();
        $code = $this->withToken($c['token'])->postJson('/api/public/claims', ['offer' => $oslug])->assertOk()->json('code');
        $this->withToken($m['token'])->postJson('/api/merchant/redeem', ['code' => $code, 'branch_id' => $m['bid']])->assertOk();
        $this->withToken($m['token'])->postJson('/api/merchant/offers', [
            'title_ar' => 'جديد', 'old_price' => 100, 'price' => 50,
        ])->assertOk();
        $this->assertNull($this->withToken($m['token'])->getJson('/api/merchant/subscription')->assertOk()->json('subscription'));
        $this->assertSame(0, DB::table('merchant_subscriptions')->where('merchant_id', $m['mid'])->count());
        DB::table('merchants')->where('id', $m['mid'])->update([
            'permissions' => json_encode(array_merge(Access::MERCHANT_PERMS, ['max_offers' => 1, 'auto_publish' => true])),
        ]);
        $this->withToken($m['token'])->postJson('/api/merchant/offers', [
            'title_ar' => 'فوق التوافق', 'old_price' => 100, 'price' => 50,
        ])->assertStatus(409)->assertJsonPath('error', 'offer_limit');
    }

    public function test_duplicate_subscribe_is_rejected(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan(['price' => 0, 'billing_model' => 'commission_only']);
        $this->withToken($m['token'])->postJson('/api/merchant/subscription/subscribe', ['plan_id' => $pid])->assertOk();
        $this->withToken($m['token'])->postJson('/api/merchant/subscription/subscribe', ['plan_id' => $pid])
            ->assertStatus(409)->assertJsonPath('error', 'subscription_exists');
        $this->assertSame(1, DB::table('merchant_open_subscriptions')->where('merchant_id', $m['mid'])->count());
    }

    public function test_pending_paid_subscription_is_on_dashboard_but_hidden_from_catalog(): void
    {
        $m = $this->merchant(true);
        $this->liveOffer($m);
        $pid = $this->plan();
        $this->withToken($m['token'])->postJson('/api/merchant/subscription/subscribe', ['plan_id' => $pid])->assertOk()->assertJsonPath('status', 'pending');
        $cur = $this->withToken($m['token'])->getJson('/api/merchant/subscription')->assertOk();
        $this->assertSame('pending', $cur->json('subscription.status'));
        $this->assertSame('unpaid', $cur->json('paid_label'));
        Monarch::bustCatalog();
        $slug = DB::table('merchants')->where('id', $m['mid'])->value('slug');
        foreach ($this->getJson('/api/public/bootstrap')->json('vendors') as $v) {
            $this->assertNotSame($slug, $v['id']);
        }
    }

    public function test_renewal_invoice_once_and_does_not_extend_visibility_until_paid(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan(['price' => 8000]);
        $sub = SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        $this->assertSame('pending', $sub->status);
        BillingService::markInvoicePaid((int) DB::table('subscription_invoices')->where('subscription_id', $sub->id)->value('id'), $m['uid']);
        $sub = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$sub->id]);
        $this->assertSame('active', $sub->status);
        $end = Monarch::now() + 2 * 86400000;
        DB::table('merchant_subscriptions')->where('id', $sub->id)->update(['current_period_ends_at' => $end]);
        SubscriptionService::processDue();
        $this->assertSame(1, DB::table('subscription_invoices')->where('subscription_id', $sub->id)->where('kind', 'renewal')->count());
        SubscriptionService::processDue();
        $this->assertSame(1, DB::table('subscription_invoices')->where('subscription_id', $sub->id)->where('kind', 'renewal')->count());
        $vis = DB::table('merchant_visibility_periods')->where('merchant_id', $m['mid'])->where('status', 'active')->count();
        $this->assertGreaterThan(0, $vis);
        $inv = DB::selectOne("SELECT * FROM subscription_invoices WHERE subscription_id=? AND kind='renewal'", [$sub->id]);
        $this->assertNotSame('paid', $inv->status);
        $this->assertGreaterThan(Monarch::now(), (int) $inv->period_starts_at);
    }

    public function test_reject_payment_allows_resubmit_and_double_confirm_does_not_double_period(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan();
        $sub = SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        $invId = (int) DB::table('subscription_invoices')->where('subscription_id', $sub->id)->value('id');
        $pay = $this->withToken($m['token'])->postJson('/api/merchant/invoices/' . $invId . '/payment', [
            'amount' => 5000, 'payment_method' => 'transfer',
        ])->assertOk()->json('id');
        $admin = $this->admin();
        $this->withToken($admin)->postJson('/api/admin/monetization/payments/' . $pay . '/reject', ['reason' => 'blurry'])->assertOk();
        $this->assertSame('issued', DB::table('subscription_invoices')->where('id', $invId)->value('status'));
        $pay2 = $this->withToken($m['token'])->postJson('/api/merchant/invoices/' . $invId . '/payment', [
            'amount' => 5000, 'payment_method' => 'transfer',
        ])->assertOk()->json('id');
        $this->withToken($admin)->postJson('/api/admin/monetization/payments/' . $pay2 . '/confirm')->assertOk();
        $this->withToken($admin)->postJson('/api/admin/monetization/payments/' . $pay2 . '/confirm')->assertStatus(409);
        $this->assertSame(1, DB::table('merchant_subscriptions')->where('merchant_id', $m['mid'])->where('status', 'active')->count());
    }

    public function test_trial_expiry_issues_conversion_invoice_not_renewal(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan(['trial_days' => 14, 'price' => 9000]);
        $sub = SubscriptionService::request($m['mid'], $pid, $m['uid'], true);
        $this->assertSame('trial', $sub->status);
        DB::table('merchant_subscriptions')->where('id', $sub->id)->update(['current_period_ends_at' => Monarch::now() - 1000, 'trial_ends_at' => Monarch::now() - 1000]);
        SubscriptionService::processDue();
        $this->assertSame(1, DB::table('subscription_invoices')->where('subscription_id', $sub->id)->where('kind', 'trial_conversion')->count());
        $this->assertSame(0, DB::table('subscription_invoices')->where('subscription_id', $sub->id)->where('kind', 'renewal')->count());
        $this->assertSame('grace', DB::table('merchant_subscriptions')->where('id', $sub->id)->value('status'));
        SubscriptionService::processDue();
        $this->assertSame(1, DB::table('subscription_invoices')->where('subscription_id', $sub->id)->where('kind', 'trial_conversion')->count());
    }

    public function test_grace_blocks_new_offers_but_allows_payment_proof(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan(['price' => 0, 'billing_model' => 'commission_only']);
        $sub = SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        DB::table('merchant_subscriptions')->where('id', $sub->id)->update([
            'status' => 'grace', 'grace_period_ends_at' => Monarch::now() + 86400000,
        ]);
        $this->withToken($m['token'])->postJson('/api/merchant/offers', [
            'title_ar' => 'ممنوع', 'old_price' => 100, 'price' => 50,
        ])->assertStatus(409);
        $draft = $this->liveOffer($m, 'draft');
        $this->withToken($m['token'])->patchJson('/api/merchant/offers/' . $draft, ['action' => 'submit'])->assertStatus(409);
        $live = $this->liveOffer($m, 'active');
        $this->withToken($m['token'])->patchJson('/api/merchant/offers/' . $live, ['action' => 'pause'])->assertOk();
        $this->withToken($m['token'])->patchJson('/api/merchant/offers/' . $live, ['title_ar' => 'تعديل مسموح'])->assertOk();
        $paused = $this->liveOffer($m, 'paused');
        $this->withToken($m['token'])->patchJson('/api/merchant/offers/' . $paused, ['action' => 'resume'])->assertStatus(409);
        $this->withToken($this->admin())->patchJson('/api/admin/offers/' . $draft, ['status' => 'active'])->assertStatus(409);
        $inv = BillingService::issue($m['mid'], (int) $sub->id, 1000, 'renewal', Monarch::now(), Monarch::now() + 86400000, []);
        $this->withToken($m['token'])->postJson('/api/merchant/invoices/' . $inv . '/payment', ['amount' => 1000])->assertOk();
        Monarch::bustCatalog();
        $slug = DB::table('merchants')->where('id', $m['mid'])->value('slug');
        foreach ($this->getJson('/api/public/bootstrap')->json('vendors') as $v) {
            $this->assertNotSame($slug, $v['id']);
        }
    }

    public function test_draft_then_submit_does_not_double_count_monthly_quota(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan(['price' => 0, 'billing_model' => 'commission_only'], [
            'offers.monthly.created.limit' => ['mode' => 'limited', 'value' => 1],
            'offers.active.limit' => ['mode' => 'limited', 'value' => 5],
        ]);
        SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        $id = $this->withToken($m['token'])->postJson('/api/merchant/offers', [
            'title_ar' => 'مسودة', 'old_price' => 100, 'price' => 50, 'draft' => true,
        ])->assertOk()->json('id');
        $this->withToken($m['token'])->patchJson('/api/merchant/offers/' . $id, ['action' => 'submit'])->assertOk();
        $this->withToken($m['token'])->postJson('/api/merchant/offers', [
            'title_ar' => 'ثاني', 'old_price' => 100, 'price' => 50, 'draft' => true,
        ])->assertStatus(409);
    }

    public function test_persistent_extra_units_and_one_shot_grant(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan(['price' => 0, 'billing_model' => 'commission_only'], [
            'offers.active.limit' => ['mode' => 'limited', 'value' => 1],
        ]);
        $sub = SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        $this->liveOffer($m);
        $this->withToken($m['token'])->postJson('/api/merchant/offers', [
            'title_ar' => 'فوق الحد', 'old_price' => 100, 'price' => 50,
        ])->assertStatus(409);
        $admin = $this->admin();
        $ov = $this->withToken($admin)->postJson('/api/admin/subscriptions/' . $sub->id . '/override', [
            'feature_key' => 'offers.active.limit', 'extra_units' => 1, 'reason' => 'حملة رمضان',
        ])->assertOk();
        $this->assertSame(1, $ov->json('base'));
        $this->assertSame(1, $ov->json('extra'));
        $this->assertSame(2, $ov->json('final'));
        $this->withToken($m['token'])->postJson('/api/merchant/offers', [
            'title_ar' => 'إضافي', 'old_price' => 100, 'price' => 50,
        ])->assertOk();
        $this->withToken($m['token'])->postJson('/api/merchant/offers', [
            'title_ar' => 'ثالث', 'old_price' => 100, 'price' => 50,
        ])->assertStatus(409);
        $this->withToken($admin)->postJson('/api/admin/offers', [
            'merchant_id' => $m['mid'], 'title_ar' => 'تجاوز', 'old_price' => 100, 'price' => 50,
            'override_reason' => 'استثناء موسمي', 'idempotency_key' => 'grant-1',
        ])->assertOk();
        $this->withToken($admin)->postJson('/api/admin/offers', [
            'merchant_id' => $m['mid'], 'title_ar' => 'إعادة', 'old_price' => 100, 'price' => 50,
            'override_reason' => 'استثناء موسمي', 'idempotency_key' => 'grant-1',
        ])->assertStatus(409)->assertJsonPath('error', 'grant_reused');
        $this->assertSame(1, DB::table('admin_quota_grants')->where('idempotency_key', 'grant-1')->count());
    }

    public function test_one_claim_per_user_per_offer_all_statuses(): void
    {
        $m = $this->merchant(false);
        $oid = $this->liveOffer($m);
        $slug = DB::table('offers')->where('id', $oid)->value('slug');
        $c = $this->customer();
        $this->withToken($c['token'])->postJson('/api/public/claims', ['offer' => $slug])->assertOk();
        $this->withToken($c['token'])->postJson('/api/public/claims', ['offer' => $slug])->assertStatus(409)->assertJsonPath('error', 'already_claimed');
        $code = DB::table('claims')->where('offer_id', $oid)->where('user_id', $c['id'])->value('code');
        $this->withToken($m['token'])->postJson('/api/merchant/redeem', ['code' => $code, 'branch_id' => $m['bid']])->assertOk();
        $this->withToken($c['token'])->postJson('/api/public/claims', ['offer' => $slug])->assertStatus(409);
        $oid2 = $this->liveOffer($m);
        $slug2 = DB::table('offers')->where('id', $oid2)->value('slug');
        $code2 = $this->withToken($c['token'])->postJson('/api/public/claims', ['offer' => $slug2])->assertOk()->json('code');
        $cid = DB::table('claims')->where('code', $code2)->value('id');
        DB::table('claims')->where('id', $cid)->update(['status' => 'cancelled']);
        $this->withToken($c['token'])->postJson('/api/public/claims', ['offer' => $slug2])->assertStatus(409);
    }

    public function test_redeem_requires_valid_branch(): void
    {
        $m = $this->merchant(false);
        $oid = $this->liveOffer($m);
        $slug = DB::table('offers')->where('id', $oid)->value('slug');
        $c = $this->customer();
        $code = $this->withToken($c['token'])->postJson('/api/public/claims', ['offer' => $slug])->assertOk()->json('code');
        $this->withToken($m['token'])->postJson('/api/merchant/redeem', ['code' => $code])->assertStatus(400)->assertJsonPath('error', 'branch_required');
        $other = $this->merchant(false);
        $this->withToken($m['token'])->postJson('/api/merchant/redeem', ['code' => $code, 'branch_id' => $other['bid']])->assertStatus(400);
        $this->withToken($m['token'])->postJson('/api/merchant/redeem', ['code' => $code, 'branch_id' => $m['bid']])->assertOk();
    }

    public function test_employee_cannot_redeem_other_branch(): void
    {
        $m = $this->merchant(false);
        $b2 = DB::table('branches')->insertGetId(['merchant_id' => $m['mid'], 'name_ar' => '2', 'name_en' => '2', 'active' => 1, 'created_at' => Monarch::now()]);
        $oid = $this->liveOffer($m);
        DB::table('offer_branches')->insert([['offer_id' => $oid, 'branch_id' => $m['bid']]]);
        $email = 'cash' . Monarch::now() . '@t.sy';
        $this->withToken($m['token'])->postJson('/api/merchant/employees', [
            'name' => 'C', 'email' => $email, 'password' => 'Cashier#2026', 'branch_id' => $b2, 'permissions' => ['redeem'],
        ])->assertOk();
        $emp = User::query()->where('email', $email)->first()->createToken('phpunit')->plainTextToken;
        $slug = DB::table('offers')->where('id', $oid)->value('slug');
        $code = $this->withToken($this->customer()['token'])->postJson('/api/public/claims', ['offer' => $slug])->assertOk()->json('code');
        $this->withToken($emp)->postJson('/api/merchant/redeem', ['code' => $code, 'branch_id' => $m['bid']])->assertStatus(409);
        $this->withToken($emp)->postJson('/api/merchant/redeem', ['code' => $code])->assertStatus(409);
    }

    public function test_happy_path_enforced_offer_claim_redeem_outbox(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan(['price' => 0, 'billing_model' => 'commission_only'], [
            'loyalty.enabled' => ['mode' => 'limited', 'value' => true],
        ]);
        SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        DB::table('loyalty_programs')->updateOrInsert(
            ['merchant_id' => $m['mid']],
            ['status' => 'active', 'loyalty_rate' => 5, 'currency_per_point' => 10, 'points_rounding_mode' => 'floor', 'conversion_rule_version' => 1, 'created_at' => Monarch::now()]
        );
        $id = $this->withToken($m['token'])->postJson('/api/merchant/offers', [
            'title_ar' => 'حي', 'old_price' => 20000, 'price' => 10000, 'starts_at' => Monarch::now() - 1000, 'ends_at' => Monarch::now() + 86400000,
        ])->assertOk()->json('id');
        $this->withToken($this->admin())->patchJson('/api/admin/offers/' . $id, ['status' => 'active'])->assertOk();
        Monarch::bustCatalog();
        $slug = DB::table('offers')->where('id', $id)->value('slug');
        $c = $this->customer();
        $code = $this->withToken($c['token'])->postJson('/api/public/claims', ['offer' => $slug])->assertOk()->json('code');
        $r = $this->withToken($m['token'])->postJson('/api/merchant/redeem', ['code' => $code, 'branch_id' => $m['bid']])->assertOk();
        $this->assertSame(10000, $r->json('gross'));
        $this->assertSame(200, $r->json('commission'));
        $claimId = DB::table('claims')->where('code', $code)->value('id');
        $this->assertSame(1, DB::table('transactions')->where('claim_id', $claimId)->count());
        $out = DB::table('system_outbox')->where('idempotency_key', 'loyalty_earn:' . $claimId)->first();
        $this->assertNotNull($out);
        $this->assertSame('loyalty.earn', $out->event_type);
        $this->assertSame(1, DB::table('system_outbox')->where('idempotency_key', 'loyalty_earn:' . $claimId)->count());
        OutboxService::processBatch(5);
        $this->assertSame(50, (int) DB::table('loyalty_transactions')->where('claim_id', $claimId)->value('points'));
    }

    public function test_after_expiry_catalog_hidden_and_new_offers_blocked(): void
    {
        $m = $this->merchant(true);
        $this->liveOffer($m);
        $pid = $this->plan(['price' => 0, 'billing_model' => 'commission_only']);
        $sub = SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        DB::table('merchant_subscriptions')->where('id', $sub->id)->update([
            'status' => 'expired', 'current_period_ends_at' => Monarch::now() - 1000,
        ]);
        SubscriptionService::releaseOpenSlot($m['mid']);
        DB::table('merchant_visibility_periods')->where('merchant_id', $m['mid'])->update(['status' => 'expired']);
        Monarch::bustCatalog();
        $slug = DB::table('merchants')->where('id', $m['mid'])->value('slug');
        foreach ($this->getJson('/api/public/bootstrap')->json('vendors') as $v) {
            $this->assertNotSame($slug, $v['id']);
        }
        $oslug = DB::table('offers')->where('merchant_id', $m['mid'])->value('slug');
        $this->withToken($this->customer()['token'])->postJson('/api/public/claims', ['offer' => $oslug])->assertStatus(404);
        $this->withToken($m['token'])->postJson('/api/merchant/offers', [
            'title_ar' => 'بعد الانتهاء', 'old_price' => 100, 'price' => 50,
        ])->assertStatus(409);
        $paused = $this->liveOffer($m, 'paused');
        $this->withToken($m['token'])->patchJson('/api/merchant/offers/' . $paused, ['action' => 'resume'])->assertStatus(409);
        $inv = BillingService::issue($m['mid'], (int) $sub->id, 1000, 'renewal', Monarch::now(), Monarch::now() + 86400000, []);
        $this->withToken($m['token'])->postJson('/api/merchant/invoices/' . $inv . '/payment', ['amount' => 1000])->assertOk();
    }

    public function test_merchant_cancel_renewal_does_not_issue_invoice_then_grace(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan(['price' => 8000]);
        $sub = SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        BillingService::markInvoicePaid((int) DB::table('subscription_invoices')->where('subscription_id', $sub->id)->value('id'), $m['uid']);
        $this->withToken($m['token'])->postJson('/api/merchant/subscription/cancel', ['reason' => 'stop'])->assertOk();
        $this->assertSame(0, (int) DB::table('merchant_subscriptions')->where('id', $sub->id)->value('auto_renew'));
        $this->assertSame('active', DB::table('merchant_subscriptions')->where('id', $sub->id)->value('status'));
        DB::table('merchant_subscriptions')->where('id', $sub->id)->update(['current_period_ends_at' => Monarch::now() + 2 * 86400000]);
        SubscriptionService::processDue();
        $this->assertSame(0, DB::table('subscription_invoices')->where('subscription_id', $sub->id)->where('kind', 'renewal')->count());
        DB::table('merchant_subscriptions')->where('id', $sub->id)->update(['current_period_ends_at' => Monarch::now() - 1000]);
        SubscriptionService::processDue();
        $this->assertSame('grace', DB::table('merchant_subscriptions')->where('id', $sub->id)->value('status'));
    }

    public function test_admin_suspend_hides_and_restore_returns(): void
    {
        $m = $this->merchant(true);
        $this->liveOffer($m);
        $pid = $this->plan(['price' => 0, 'billing_model' => 'commission_only']);
        $sub = SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        $admin = $this->admin();
        $this->withToken($admin)->postJson('/api/admin/subscriptions/' . $sub->id . '/suspend', ['reason' => 'policy'])->assertOk();
        $this->assertSame('suspended', DB::table('merchant_subscriptions')->where('id', $sub->id)->value('status'));
        Monarch::bustCatalog();
        $slug = DB::table('merchants')->where('id', $m['mid'])->value('slug');
        foreach ($this->getJson('/api/public/bootstrap')->json('vendors') as $v) {
            $this->assertNotSame($slug, $v['id']);
        }
        $this->withToken($admin)->postJson('/api/admin/subscriptions/' . $sub->id . '/restore')->assertOk();
        $this->assertSame('active', DB::table('merchant_subscriptions')->where('id', $sub->id)->value('status'));
    }

    public function test_admin_immediate_cancel_releases_open_slot(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan(['price' => 0, 'billing_model' => 'commission_only']);
        $sub = SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        $this->withToken($this->admin())->postJson('/api/admin/subscriptions/' . $sub->id . '/cancel', ['reason' => 'immediate'])->assertOk();
        $this->assertSame('cancelled', DB::table('merchant_subscriptions')->where('id', $sub->id)->value('status'));
        $this->assertSame(0, DB::table('merchant_open_subscriptions')->where('merchant_id', $m['mid'])->count());
        $this->withToken($m['token'])->postJson('/api/merchant/subscription/subscribe', ['plan_id' => $pid])->assertOk();
    }

    public function test_compatibility_submit_and_resume_respect_max_offers(): void
    {
        $m = $this->merchant(false);
        DB::table('merchants')->where('id', $m['mid'])->update([
            'permissions' => json_encode(array_merge(Access::MERCHANT_PERMS, ['max_offers' => 1, 'auto_publish' => true])),
        ]);
        $live = $this->liveOffer($m);
        $draft = $this->liveOffer($m, 'draft');
        $this->withToken($m['token'])->patchJson('/api/merchant/offers/' . $draft, ['action' => 'submit'])
            ->assertStatus(409)->assertJsonPath('error', 'offer_limit');
        $this->assertSame('draft', DB::table('offers')->where('id', $draft)->value('status'));
        $this->withToken($m['token'])->patchJson('/api/merchant/offers/' . $live, ['action' => 'pause'])->assertOk();
        $this->withToken($m['token'])->patchJson('/api/merchant/offers/' . $live, ['action' => 'resume'])->assertOk();
        $this->assertSame('active', DB::table('offers')->where('id', $live)->value('status'));
    }

    public function test_scheduled_downgrade_bills_new_plan_and_applies_at_boundary(): void
    {
        $m = $this->merchant(true);
        $high = $this->plan(['price' => 8000], ['offers.active.limit' => ['mode' => 'limited', 'value' => 5]]);
        $low = $this->plan(['price' => 3000], ['offers.active.limit' => ['mode' => 'limited', 'value' => 1]]);
        $sub = SubscriptionService::request($m['mid'], $high, $m['uid'], false);
        BillingService::markInvoicePaid((int) DB::table('subscription_invoices')->where('subscription_id', $sub->id)->value('id'), $m['uid']);
        SubscriptionService::scheduleDowngrade((int) $sub->id, $low, $m['uid']);
        $end = Monarch::now() + 2 * 86400000;
        DB::table('merchant_subscriptions')->where('id', $sub->id)->update(['current_period_ends_at' => $end]);
        SubscriptionService::processDue();
        $renew = DB::selectOne("SELECT * FROM subscription_invoices WHERE subscription_id=? AND kind='renewal'", [$sub->id]);
        $this->assertNotNull($renew);
        $this->assertSame(3000, (int) $renew->total);
        $this->assertSame($high, (int) DB::table('merchant_subscriptions')->where('id', $sub->id)->value('plan_id'));
        BillingService::markInvoicePaid((int) $renew->id, $m['uid']);
        DB::table('subscription_invoices')->where('id', $renew->id)->update(['period_starts_at' => Monarch::now() - 1000]);
        SubscriptionService::processDue();
        $fresh = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$sub->id]);
        $this->assertSame($low, (int) $fresh->plan_id);
        $this->assertNull($fresh->pending_plan_id);
        $this->assertSame('active', $fresh->status);
        $this->assertSame(1, (int) DB::table('monetization_audit_logs')->where('entity_id', (string) $sub->id)->where('action', 'plan_change_applied')->count());
    }

    public function test_admin_extend_requires_reason_and_restores_visibility(): void
    {
        $m = $this->merchant(true);
        $this->liveOffer($m);
        $pid = $this->plan(['price' => 0, 'billing_model' => 'commission_only']);
        $sub = SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        DB::table('merchant_subscriptions')->where('id', $sub->id)->update([
            'status' => 'grace', 'current_period_ends_at' => Monarch::now() - 1000, 'grace_period_ends_at' => Monarch::now() + 86400000,
        ]);
        DB::table('merchant_visibility_periods')->where('merchant_id', $m['mid'])->update(['status' => 'expired']);
        $admin = $this->admin();
        $this->withToken($admin)->postJson('/api/admin/subscriptions/' . $sub->id . '/extend', ['days' => 10])->assertStatus(400);
        $this->withToken($admin)->postJson('/api/admin/subscriptions/' . $sub->id . '/extend', ['days' => 10, 'reason' => 'تعويض انقطاع'])->assertOk();
        $fresh = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$sub->id]);
        $this->assertSame('active', $fresh->status);
        $this->assertGreaterThan(Monarch::now(), (int) $fresh->current_period_ends_at);
        $this->assertSame(1, DB::table('merchant_visibility_periods')->where('merchant_id', $m['mid'])->where('status', 'active')->count());
        Monarch::bustCatalog();
        $slug = DB::table('merchants')->where('id', $m['mid'])->value('slug');
        $this->assertTrue(collect($this->getJson('/api/public/bootstrap')->json('vendors'))->contains(fn ($v) => ($v['id'] ?? null) === $slug));
        DB::table('merchant_subscriptions')->where('id', $sub->id)->update(['status' => 'cancelled']);
        $this->withToken($admin)->postJson('/api/admin/subscriptions/' . $sub->id . '/extend', ['days' => 5, 'reason' => 'لا'])->assertStatus(409);
    }

    public function test_merchant_cannot_subscribe_private_plan_admin_can_assign(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan(['is_public' => 0, 'price' => 0, 'billing_model' => 'commission_only']);
        $this->withToken($m['token'])->postJson('/api/merchant/subscription/subscribe', ['plan_id' => $pid])
            ->assertStatus(409)->assertJsonPath('error', 'not_found');
        $this->assertSame(0, DB::table('merchant_subscriptions')->where('merchant_id', $m['mid'])->count());
        $this->withToken($this->admin())->postJson('/api/admin/subscriptions', [
            'merchant_id' => $m['mid'], 'plan_id' => $pid, 'allow_trial' => false,
        ])->assertOk();
        $this->assertSame(1, DB::table('merchant_subscriptions')->where('merchant_id', $m['mid'])->count());
    }

    public function test_pending_cancel_is_immediate_and_upgrade_blocked(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan();
        $this->withToken($m['token'])->postJson('/api/merchant/subscription/subscribe', ['plan_id' => $pid])->assertOk()->assertJsonPath('status', 'pending');
        $next = $this->plan(['price' => 9000]);
        $this->withToken($m['token'])->postJson('/api/merchant/subscription/upgrade', ['plan_id' => $next])
            ->assertStatus(409)->assertJsonPath('error', 'invalid_status');
        $this->withToken($m['token'])->postJson('/api/merchant/subscription/cancel', ['reason' => 'changed'])->assertOk()->assertJsonPath('immediate', true);
        $this->assertSame('cancelled', DB::table('merchant_subscriptions')->where('merchant_id', $m['mid'])->value('status'));
        $this->assertSame(0, DB::table('merchant_open_subscriptions')->where('merchant_id', $m['mid'])->count());
        $this->withToken($m['token'])->postJson('/api/merchant/subscription/subscribe', ['plan_id' => $pid])->assertOk();
    }

    public function test_admin_activate_requires_reason_and_blocks_unpaid_pending(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan();
        $sub = SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        $admin = $this->admin();
        $this->withToken($admin)->postJson('/api/admin/subscriptions/' . $sub->id . '/activate')->assertStatus(400);
        $this->withToken($admin)->postJson('/api/admin/subscriptions/' . $sub->id . '/activate', ['reason' => 'مجاني'])->assertStatus(409)->assertJsonPath('error', 'unpaid_invoice');
        $this->assertSame('pending', DB::table('merchant_subscriptions')->where('id', $sub->id)->value('status'));
    }

    public function test_cron_apply_period_stores_null_actor(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan(['price' => 8000]);
        $sub = SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        BillingService::markInvoicePaid((int) DB::table('subscription_invoices')->where('subscription_id', $sub->id)->value('id'), $m['uid']);
        $end = Monarch::now() - 1000;
        DB::table('merchant_subscriptions')->where('id', $sub->id)->update(['current_period_ends_at' => $end, 'auto_renew' => 1]);
        SubscriptionService::processDue();
        $renew = DB::selectOne("SELECT * FROM subscription_invoices WHERE subscription_id=? AND kind='renewal'", [$sub->id]);
        $this->assertNotNull($renew);
        BillingService::markInvoicePaid((int) $renew->id, $m['uid']);
        DB::table('subscription_invoices')->where('id', $renew->id)->update(['applied_at' => null, 'period_starts_at' => Monarch::now() - 1000]);
        SubscriptionService::processDue();
        $row = DB::selectOne("SELECT actor_id FROM monetization_audit_logs WHERE action='apply_period' ORDER BY id DESC LIMIT 1");
        $this->assertNotNull($row);
        $this->assertNull($row->actor_id);
    }

    public function test_extend_requires_dedicated_permission(): void
    {
        $m = $this->merchant(true);
        $pid = $this->plan(['price' => 0, 'billing_model' => 'commission_only']);
        $sub = SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        $t = Monarch::now();
        $id = DB::table('users')->insertGetId([
            'role' => 'admin', 'name' => 'M', 'email' => 'mgr' . $t . '@t.sy', 'password_hash' => 'x',
            'status' => 'active', 'is_owner' => 1, 'permissions' => json_encode(['subscriptions.manage', 'subscriptions.view']), 'created_at' => $t,
        ]);
        $token = User::query()->find($id)->createToken('phpunit')->plainTextToken;
        $this->withToken($token)->postJson('/api/admin/subscriptions/' . $sub->id . '/extend', ['days' => 5, 'reason' => 'x'])->assertStatus(403);
        $this->withToken($this->admin())->postJson('/api/admin/subscriptions/' . $sub->id . '/extend', ['days' => 5, 'reason' => 'تعويض'])->assertOk();
    }

    public function test_employee_cannot_subscribe_or_cancel(): void
    {
        $m = $this->merchant(false);
        $pid = $this->plan(['price' => 0, 'billing_model' => 'commission_only']);
        $email = 'emp' . Monarch::now() . '@t.sy';
        $this->withToken($m['token'])->postJson('/api/merchant/employees', [
            'name' => 'E', 'email' => $email, 'password' => 'Emp#2026xx', 'branch_id' => $m['bid'], 'permissions' => ['offers.manage', 'subscription.view'],
        ])->assertOk();
        $emp = User::query()->where('email', $email)->first()->createToken('phpunit')->plainTextToken;
        $this->withToken($emp)->postJson('/api/merchant/subscription/subscribe', ['plan_id' => $pid])->assertStatus(403);
        SubscriptionService::request($m['mid'], $pid, $m['uid'], false);
        $this->withToken($emp)->postJson('/api/merchant/subscription/cancel', ['reason' => 'no'])->assertStatus(403);
    }

    public function test_employee_without_offers_manage_cannot_create_offer(): void
    {
        $m = $this->merchant(false);
        $email = 'emp2' . Monarch::now() . '@t.sy';
        $this->withToken($m['token'])->postJson('/api/merchant/employees', [
            'name' => 'C', 'email' => $email, 'password' => 'Emp#2026xx', 'branch_id' => $m['bid'], 'permissions' => ['redeem', 'claims.view'],
        ])->assertOk();
        $emp = User::query()->where('email', $email)->first()->createToken('phpunit')->plainTextToken;
        $this->withToken($emp)->postJson('/api/merchant/offers', [
            'title_ar' => 'عرض', 'old_price' => 100, 'price' => 50,
        ])->assertStatus(403);
    }
}
