<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * In-process feature tests on the MariaDB test database (monarch_test), which tests/run-phpunit.sh
 * resets and loads with the imported legacy data. Each test runs inside a transaction and is rolled back.
 */
class CouponFlowTest extends TestCase
{
    use DatabaseTransactions;

    private function tokenFor(string $email): string
    {
        return User::query()->where('email', $email)->firstOrFail()->createToken('phpunit')->plainTextToken;
    }

    private function customer(): string
    {
        $r = $this->postJson('/api/public/session', ['device' => 'phpunit-' . uniqid()]);
        $r->assertOk();
        $id = $r->json('user.id');
        DB::table('users')->where('id', $id)->update([
            'name' => 'PHPUnit', 'phone' => 't' . $id, 'age' => 30, 'gender' => 'male', 'phone_verified_at' => \App\Support\Monarch::now(),
        ]);
        return $r->json('token');
    }

    private function yasminOffer(): array
    {
        $pick = function () {
            $offers = $this->getJson('/api/public/bootstrap')->assertOk()->json('offers');
            foreach ($offers as $o) if ($o['v'] === 'yasmin' && (!isset($o['left']) || $o['left'] === null || $o['left'] > 0)) return $o;
            return null;
        };
        if ($o = $pick()) return $o;
        $m = DB::table('merchants')->where('slug', 'yasmin')->first();
        if ($m) {
            DB::table('offers')->where('merchant_id', $m->id)->where('status', 'active')->update(['ends_at' => \App\Support\Monarch::now() + 30 * 86400000]);
            \App\Support\Monarch::bustCatalog();
            if ($o = $pick()) return $o;
        }
        $this->fail('no available yasmin offer in the imported data');
    }

    public function test_claim_redeem_once_and_double_use_is_blocked(): void
    {
        $cust = $this->customer();
        $offer = $this->yasminOffer();
        $code = $this->withToken($cust)->postJson('/api/public/claims', ['offer' => $offer['id']])->assertOk()->json('code');
        $this->assertMatchesRegularExpression('/^MON-[A-Z0-9]{4}-[A-Z0-9]{4}$/', $code);

        $owner = $this->tokenFor('yasmin@merchant.monarch.app');
        $this->withToken($owner)->getJson('/api/merchant/claims/' . $code)->assertOk()->assertJsonPath('status', 'claimed');
        $before = DB::table('transactions')->count();
        $bid = DB::table('branches')->where('merchant_id', DB::table('merchants')->where('slug', 'yasmin')->value('id'))->value('id');

        $r = $this->withToken($owner)->postJson('/api/merchant/redeem', ['code' => strtolower($code), 'branch_id' => $bid])->assertOk();
        $this->assertTrue($r->json('ok'));
        $this->assertSame($offer['price'], $r->json('gross'));
        $this->assertGreaterThan(0, $r->json('commission'));
        $this->assertSame($before + 1, DB::table('transactions')->count(), 'exactly one ledger row');

        $this->withToken($owner)->postJson('/api/merchant/redeem', ['code' => $code, 'branch_id' => $bid])->assertStatus(409)->assertJsonPath('error', 'already_redeemed');
        $this->assertSame($before + 1, DB::table('transactions')->count(), 'no second ledger row');
        $this->assertSame('redeemed', DB::table('claims')->where('code', $code)->value('status'));
    }

    public function test_another_merchant_cannot_see_or_redeem_the_coupon(): void
    {
        $code = $this->withToken($this->customer())->postJson('/api/public/claims', ['offer' => $this->yasminOffer()['id']])->json('code');
        $other = $this->tokenFor('lumiere@merchant.monarch.app');
        $this->withToken($other)->getJson('/api/merchant/claims/' . $code)->assertNotFound();
        $this->withToken($other)->postJson('/api/merchant/redeem', ['code' => $code])->assertStatus(400)->assertJsonPath('error', 'branch_required');
        $ob = DB::table('branches')->where('merchant_id', DB::table('merchants')->where('slug', 'lumiere')->value('id'))->value('id');
        $this->withToken($other)->postJson('/api/merchant/redeem', ['code' => $code, 'branch_id' => $ob])->assertStatus(404);
        $this->assertSame('claimed', DB::table('claims')->where('code', $code)->value('status'));
    }

    public function test_forged_code_is_rejected(): void
    {
        $bid = DB::table('branches')->where('merchant_id', DB::table('merchants')->where('slug', 'yasmin')->value('id'))->value('id');
        $this->withToken($this->tokenFor('yasmin@merchant.monarch.app'))->postJson('/api/merchant/redeem', ['code' => 'MON-ZZZZ-ZZZZ', 'branch_id' => $bid])->assertNotFound();
    }

    public function test_employee_permissions_are_enforced_server_side(): void
    {
        $owner = $this->tokenFor('yasmin@merchant.monarch.app');
        $email = 'phpunit.cashier.' . uniqid() . '@test.sy';
        $this->withToken($owner)->postJson('/api/merchant/employees', ['name' => 'Cashier', 'email' => $email, 'password' => 'Cashier#2026', 'permissions' => ['redeem']])->assertSuccessful();
        $cashier = $this->tokenFor($email);
        $this->withToken($cashier)->getJson('/api/merchant/me')->assertOk()->assertJsonPath('employee.permissions', ['redeem']);
        $this->withToken($cashier)->postJson('/api/merchant/offers', ['title_ar' => 'x', 'old_price' => 100, 'price' => 50])->assertForbidden();
        $this->withToken($cashier)->getJson('/api/merchant/employees')->assertForbidden();
        $this->withToken($cashier)->getJson('/api/merchant/reports')->assertForbidden();
    }

    public function test_review_requires_a_redeemed_coupon(): void
    {
        $cust = $this->customer();
        $this->withToken($cust)->postJson('/api/public/reviews', ['vendor' => 'yasmin', 'rating' => 5, 'text' => 'great'])->assertForbidden()->assertJsonPath('error', 'not_eligible');
        $code = $this->withToken($cust)->postJson('/api/public/claims', ['offer' => $this->yasminOffer()['id']])->json('code');
        $bid = DB::table('branches')->where('merchant_id', DB::table('merchants')->where('slug', 'yasmin')->value('id'))->value('id');
        $this->withToken($this->tokenFor('yasmin@merchant.monarch.app'))->postJson('/api/merchant/redeem', ['code' => $code, 'branch_id' => $bid])->assertOk();
        $this->withToken($cust)->postJson('/api/public/reviews', ['vendor' => 'yasmin', 'rating' => 5, 'text' => 'great'])->assertSuccessful();
        $this->withToken($cust)->postJson('/api/public/reviews', ['vendor' => 'yasmin', 'rating' => 4, 'text' => 'again'])->assertStatus(429);
    }

    public function test_role_boundaries(): void
    {
        $this->getJson('/api/admin/overview')->assertUnauthorized();
        $this->withToken($this->tokenFor('yasmin@merchant.monarch.app'))->getJson('/api/admin/overview')->assertForbidden();
        $this->withToken($this->customer())->getJson('/api/merchant/me')->assertForbidden();
        $this->withToken($this->tokenFor('owner@monarch.app'))->getJson('/api/admin/overview')->assertOk();
    }

    public function test_spa_fallback_does_not_mask_missing_files(): void
    {
        $this->get('/.env')->assertNotFound();
        $this->get('/missing.js')->assertNotFound();
        $this->get('/api/nope')->assertNotFound();
        if (is_file(public_path('index.html'))) $this->get('/offer/12')->assertOk();
    }
}
