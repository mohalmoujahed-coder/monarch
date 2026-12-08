<?php

namespace Tests\Feature;

use App\Models\User;
use App\Support\Monarch;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class CatalogCacheTest extends TestCase
{
    use DatabaseTransactions;

    private function seedLiveOffer(): array
    {
        $t = Monarch::now();
        $mid = DB::table('merchants')->where('slug', 'yasmin')->value('id');
        if (!$mid) {
            $mid = DB::table('merchants')->insertGetId([
                'slug' => 'yasmin', 'type' => 'restaurant', 'name_ar' => 'ياسمين', 'name_en' => 'Yasmin',
                'status' => 'active', 'commission_rate' => 2, 'created_at' => $t, 'approved_at' => $t,
            ]);
        }
        $bid = DB::table('branches')->where('merchant_id', $mid)->value('id')
            ?: DB::table('branches')->insertGetId(['merchant_id' => $mid, 'name_ar' => 'رئيسي', 'name_en' => 'Main', 'active' => 1, 'created_at' => $t]);
        $oid = DB::table('offers')->insertGetId([
            'slug' => 'cacheo' . $t . random_int(10, 99), 'merchant_id' => $mid, 'branch_id' => $bid,
            'title_ar' => 'عرض كاش', 'title_en' => 'Cache', 'old_price' => 20000, 'price' => 10000,
            'starts_at' => $t - 1000, 'ends_at' => $t + 86400000 * 30, 'status' => 'active', 'created_at' => $t, 'updated_at' => $t,
        ]);
        DB::table('offers')->where('id', $oid)->update(['slug' => 'c' . $oid]);
        Monarch::bustCatalog();
        return ['mid' => $mid, 'oid' => $oid, 'slug' => 'c' . $oid];
    }

    private function admin(): string
    {
        $t = Monarch::now();
        $id = DB::table('users')->insertGetId([
            'role' => 'super_admin', 'name' => 'A', 'email' => 'cca' . $t . '@t.sy', 'password_hash' => 'x',
            'status' => 'active', 'is_owner' => 1, 'created_at' => $t,
        ]);
        return User::query()->find($id)->createToken('phpunit')->plainTextToken;
    }

    private function customer(): string
    {
        $r = $this->postJson('/api/public/session', ['device' => 'phpunit-' . uniqid()])->assertOk();
        $id = $r->json('user.id');
        DB::table('users')->where('id', $id)->update([
            'name' => 'PHPUnit', 'phone' => 't' . $id, 'age' => 30, 'gender' => 'male', 'phone_verified_at' => Monarch::now(),
        ]);
        return $r->json('token');
    }

    public function test_ordinary_claim_keeps_the_catalog_structure_cache(): void
    {
        $this->seedLiveOffer();
        $offer = $this->getJson('/api/public/bootstrap')->assertOk()->json('offers')[0];
        DB::table('offers')->where('slug', $offer['id'])->update(['max_claims' => null]);
        Cache::put('monarch.catalog.structure', ['sentinel' => true], 300);
        Cache::put('monarch.catalog.counts', ['sentinel' => true], 15);

        $this->withToken($this->customer())->postJson('/api/public/claims', ['offer' => $offer['id']])->assertOk();

        $this->assertSame(['sentinel' => true], Cache::get('monarch.catalog.structure'));
        $this->assertSame(['sentinel' => true], Cache::get('monarch.catalog.counts'));
    }

    public function test_selling_out_forgets_only_the_availability_cache(): void
    {
        $this->seedLiveOffer();
        $offer = $this->getJson('/api/public/bootstrap')->assertOk()->json('offers')[0];
        $row = DB::table('offers')->where('slug', $offer['id'])->first();
        $sold = DB::table('claims')->where('offer_id', $row->id)->count();
        DB::table('offers')->where('id', $row->id)->update(['max_claims' => $sold + 1]);
        Cache::put('monarch.catalog.structure', ['sentinel' => true], 300);
        Cache::put('monarch.catalog.counts', ['sentinel' => true], 15);

        $res = $this->withToken($this->customer())->postJson('/api/public/claims', ['offer' => $offer['id']])->assertOk();
        $this->assertArrayNotHasKey('sold_out', $res->json());

        $this->assertSame(['sentinel' => true], Cache::get('monarch.catalog.structure'));
        $this->assertNull(Cache::get('monarch.catalog.counts'));
    }

    public function test_review_does_not_rebuild_the_catalog(): void
    {
        $this->seedLiveOffer();
        $session = $this->postJson('/api/public/session', ['device' => 'phpunit-' . uniqid()])->assertOk();
        $token = $session->json('token');
        $userId = $session->json('user.id');
        $merchant = DB::table('merchants')->where('slug', 'yasmin')->first();
        $offer = DB::table('offers')->where('merchant_id', $merchant->id)->value('id');
        DB::table('claims')->insert([
            'code' => 'MON-PU' . strtoupper(substr(uniqid(), -6)), 'offer_id' => $offer, 'user_id' => $userId, 'merchant_id' => $merchant->id,
            'status' => 'redeemed', 'created_at' => Monarch::now(), 'redeemed_at' => Monarch::now(),
        ]);
        Cache::put('monarch.catalog.structure', ['sentinel' => true], 300);

        $this->withToken($token)->postJson('/api/public/reviews', ['vendor' => 'yasmin', 'rating' => 5, 'text' => 'جيد'])->assertOk();

        $this->assertSame(['sentinel' => true], Cache::get('monarch.catalog.structure'));
    }

    public function test_rejected_claim_does_not_touch_the_availability_cache(): void
    {
        $seed = $this->seedLiveOffer();
        $offer = $this->getJson('/api/public/bootstrap')->assertOk()->json('offers')[0];
        $row = DB::table('offers')->where('slug', $offer['id'])->first();
        $cust = $this->postJson('/api/public/session', ['device' => 'phpunit-fill-' . uniqid()])->assertOk();
        $uid = $cust->json('user.id');
        DB::table('claims')->insert([
            'code' => 'MON-FL' . strtoupper(substr(uniqid(), -6)), 'offer_id' => $row->id, 'user_id' => $uid,
            'merchant_id' => $seed['mid'], 'status' => 'claimed', 'created_at' => Monarch::now(),
        ]);
        $sold = DB::table('claims')->where('offer_id', $row->id)->count();
        DB::table('offers')->where('id', $row->id)->update(['max_claims' => $sold]);
        Cache::put('monarch.catalog.structure', ['sentinel' => true], 300);
        Cache::put('monarch.catalog.counts', ['sentinel' => true], 15);

        $this->withToken($this->customer())->postJson('/api/public/claims', ['offer' => $offer['id']])->assertStatus(409);

        $this->assertSame(['sentinel' => true], Cache::get('monarch.catalog.structure'));
        $this->assertSame(['sentinel' => true], Cache::get('monarch.catalog.counts'));
        $this->assertSame($sold, DB::table('claims')->where('offer_id', $row->id)->count());
    }

    public function test_exception_before_commit_keeps_the_cache_and_drops_the_claim(): void
    {
        $this->seedLiveOffer();
        $offer = $this->getJson('/api/public/bootstrap')->assertOk()->json('offers')[0];
        $row = DB::table('offers')->where('slug', $offer['id'])->first();
        DB::table('offers')->where('id', $row->id)->update(['max_claims' => null]);
        $before = DB::table('claims')->where('offer_id', $row->id)->count();
        Cache::put('monarch.catalog.structure', ['sentinel' => true], 300);
        Cache::put('monarch.catalog.counts', ['sentinel' => true], 15);
        $armed = true;
        DB::beforeExecuting(function ($query) use (&$armed) {
            if (!$armed || !preg_match('/insert\s+into\s+`?claims`?/i', $query)) return;
            $armed = false;
            throw new \RuntimeException('fail before commit');
        });

        try {
            $this->withToken($this->customer())->postJson('/api/public/claims', ['offer' => $offer['id']])->assertStatus(500);
        } finally {
            $armed = false;
        }

        $this->assertSame(['sentinel' => true], Cache::get('monarch.catalog.structure'));
        $this->assertSame(['sentinel' => true], Cache::get('monarch.catalog.counts'));
        $this->assertSame($before, DB::table('claims')->where('offer_id', $row->id)->count());
    }

    public function test_cancel_forgets_availability_and_keeps_structure(): void
    {
        $this->seedLiveOffer();
        $offer = $this->getJson('/api/public/bootstrap')->assertOk()->json('offers')[0];
        $code = $this->withToken($this->customer())->postJson('/api/public/claims', ['offer' => $offer['id']])->assertOk()->json('code');
        $id = DB::table('claims')->where('code', $code)->value('id');
        Cache::put('monarch.catalog.structure', ['sentinel' => true], 300);
        Cache::put('monarch.catalog.counts', ['sentinel' => true], 15);
        $owner = $this->admin();

        $this->withToken($owner)->patchJson('/api/admin/claims/' . $id, ['reason' => 'اختبار'])->assertOk();

        $this->assertSame(['sentinel' => true], Cache::get('monarch.catalog.structure'));
        $this->assertNull(Cache::get('monarch.catalog.counts'));
    }

    public function test_rebuilt_counter_matches_committed_claims_not_the_stale_cache(): void
    {
        $this->seedLiveOffer();
        $offer = $this->getJson('/api/public/bootstrap')->assertOk()->json('offers')[0];
        $row = DB::table('offers')->where('slug', $offer['id'])->first();
        DB::table('offers')->where('id', $row->id)->update(['max_claims' => null]);
        $before = DB::table('claims')->where('offer_id', $row->id)->count();
        Cache::put('monarch.catalog.counts', [$row->id => 999999], 15);

        $this->withToken($this->customer())->postJson('/api/public/claims', ['offer' => $offer['id']])->assertOk();

        $this->assertSame($before + 1, DB::table('claims')->where('offer_id', $row->id)->count());
        $this->assertSame([$row->id => 999999], Cache::get('monarch.catalog.counts'));
        Monarch::bustAvailability();
        $this->assertSame($before + 1, Monarch::claimCounts()[$row->id]);
        Cache::forget('monarch.catalog.structure');
        $found = collect(Monarch::cachedCatalog()['offers'])->firstWhere('id', $offer['id']);
        $this->assertNotNull($found);
        $this->assertSame($before + 1, $found['sold']);
    }

    public function test_database_lock_is_shared_until_it_expires(): void
    {
        $this->assertSame(30, Monarch::CATALOG_LOCK_SECONDS);
        $this->assertSame(10, Monarch::CATALOG_LOCK_WAIT);
        $previous = config('cache.default');
        config(['cache.default' => 'database']);
        app()->forgetInstance('cache');
        app()->forgetInstance('cache.store');
        try {
            $name = 'catalog-guard-' . uniqid();
            $first = Cache::lock($name, Monarch::CATALOG_LOCK_SECONDS);
            $this->assertTrue($first->get());
            $key = Cache::getStore()->getPrefix() . $name;
            $row = DB::table('cache_locks')->where('key', $key)->first();
            $this->assertNotNull($row);
            $this->assertGreaterThan(time(), (int) $row->expiration);
            $this->assertTrue(Monarch::cacheLockActive($name));
            $second = Cache::lock($name, Monarch::CATALOG_LOCK_SECONDS);
            $this->assertFalse($second->get());
            DB::table('cache_locks')->where('key', $key)->update(['expiration' => time() - 5]);
            $this->assertFalse(Monarch::cacheLockActive($name));
            $this->assertTrue($second->get());
            $second->release();
        } finally {
            config(['cache.default' => $previous]);
            app()->forgetInstance('cache');
            app()->forgetInstance('cache.store');
        }
    }
}
