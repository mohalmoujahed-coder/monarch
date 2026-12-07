<?php

namespace Tests\Feature;

use App\Support\Monarch;
use Illuminate\Foundation\Testing\DatabaseTransactions;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** Pre-aggregated joins must not multiply views × claims × transactions. */
class OfferStatsTest extends TestCase
{
    use DatabaseTransactions;

    public function test_offer_stats_do_not_multiply_across_tables(): void
    {
        $merchantId = (int) DB::table('merchants')->where('slug', 'yasmin')->value('id');
        $now = Monarch::now();
        $offerId = DB::table('offers')->insertGetId([
            'slug' => 'stats-' . uniqid(), 'merchant_id' => $merchantId, 'title_ar' => 'اختبار', 'title_en' => 'Stats',
            'old_price' => 100, 'price' => 80, 'starts_at' => $now - 1000, 'ends_at' => $now + 86400000,
            'status' => 'active', 'created_at' => $now,
        ]);
        foreach ([1, 2, 3] as $i) {
            DB::table('events')->insert(['type' => 'offer_view', 'offer_id' => $offerId, 'merchant_id' => $merchantId, 'created_at' => $now + $i]);
        }
        $userIds = DB::table('users')->where('role', 'customer')->limit(2)->pluck('id')->all();
        $claimIds = [];
        foreach ($userIds as $i => $uid) {
            $claimIds[] = DB::table('claims')->insertGetId([
                'code' => 'MON-ST' . $i . substr(uniqid(), -6), 'offer_id' => $offerId, 'user_id' => $uid,
                'merchant_id' => $merchantId, 'status' => 'redeemed', 'created_at' => $now,
            ]);
        }
        foreach ([100, 40] as $i => $gross) {
            DB::table('transactions')->insert([
                'claim_id' => $claimIds[$i], 'merchant_id' => $merchantId, 'offer_id' => $offerId, 'user_id' => $userIds[$i],
                'gross' => $gross, 'discount' => 10, 'commission_rate' => 10, 'commission' => 10, 'merchant_net' => $gross - 10, 'created_at' => $now,
            ]);
        }

        $row = collect(Monarch::offerStats('o.id=?', [$offerId]))->first();
        $this->assertNotNull($row);
        $this->assertSame(3, (int) $row->views);
        $this->assertSame(2, (int) $row->claims);
        $this->assertSame(2, (int) $row->redemptions);
        $this->assertSame(140, (int) $row->revenue);
    }
}
