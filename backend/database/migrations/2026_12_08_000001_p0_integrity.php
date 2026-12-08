<?php

use App\Services\Monetization\SubscriptionService;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('merchant_open_subscriptions', function (Blueprint $t) {
            $t->unsignedBigInteger('merchant_id')->primary();
            $t->unsignedBigInteger('subscription_id');
            $t->unsignedBigInteger('created_at');
        });

        Schema::table('merchant_subscriptions', function (Blueprint $t) {
            $t->string('status_before_suspend', 24)->nullable()->after('cancel_reason');
        });

        Schema::table('subscription_invoices', function (Blueprint $t) {
            $t->string('cycle_key', 80)->nullable()->after('kind');
            $t->unsignedBigInteger('applied_at')->nullable()->after('paid_at');
        });
        Schema::table('subscription_invoices', function (Blueprint $t) {
            $t->unique('cycle_key');
        });

        Schema::table('merchant_subscription_overrides', function (Blueprint $t) {
            $t->integer('extra_units')->nullable()->after('override_value');
            $t->integer('base_value_snapshot')->nullable()->after('extra_units');
            $t->integer('final_value')->nullable()->after('base_value_snapshot');
        });

        Schema::create('admin_quota_grants', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('merchant_id');
            $t->string('feature_key', 80);
            $t->string('idempotency_key', 80)->unique();
            $t->unsignedBigInteger('offer_id')->nullable();
            $t->unsignedInteger('base_value_snapshot')->nullable();
            $t->string('reason', 255);
            $t->string('status', 16);
            $t->unsignedBigInteger('created_by')->nullable();
            $t->unsignedBigInteger('created_at');
        });

        Schema::create('offer_user_claim_locks', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('offer_id');
            $t->unsignedBigInteger('user_id');
            $t->unsignedBigInteger('canonical_claim_id');
            $t->unsignedBigInteger('created_at');
            $t->unique(['offer_id', 'user_id']);
            $t->foreign('offer_id')->references('id')->on('offers')->cascadeOnDelete();
        });

        $blocking = SubscriptionService::BLOCKING_STATUSES;
        $ph = implode(',', array_fill(0, count($blocking), '?'));
        foreach (DB::select("SELECT merchant_id, MAX(id) id FROM merchant_subscriptions WHERE status IN ($ph) GROUP BY merchant_id", $blocking) as $row) {
            DB::table('merchant_open_subscriptions')->insertOrIgnore([
                'merchant_id' => $row->merchant_id, 'subscription_id' => $row->id, 'created_at' => (int) (microtime(true) * 1000),
            ]);
        }

        $pairs = DB::select('SELECT offer_id, user_id FROM claims WHERE user_id IS NOT NULL GROUP BY offer_id, user_id');
        $now = (int) (microtime(true) * 1000);
        foreach ($pairs as $p) {
            $canon = DB::selectOne(
                "SELECT c.id FROM claims c LEFT JOIN transactions t ON t.claim_id=c.id WHERE c.offer_id=? AND c.user_id=? ORDER BY (t.id IS NULL), FIELD(c.status,'redeemed','claimed','cancelled'), c.id LIMIT 1",
                [$p->offer_id, $p->user_id]
            );
            if (!$canon) continue;
            DB::table('offer_user_claim_locks')->insertOrIgnore([
                'offer_id' => $p->offer_id, 'user_id' => $p->user_id, 'canonical_claim_id' => $canon->id, 'created_at' => $now,
            ]);
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('offer_user_claim_locks');
        Schema::dropIfExists('admin_quota_grants');
        Schema::table('merchant_subscription_overrides', function (Blueprint $t) {
            $t->dropColumn(['extra_units', 'base_value_snapshot', 'final_value']);
        });
        Schema::table('subscription_invoices', function (Blueprint $t) {
            $t->dropUnique(['cycle_key']);
            $t->dropColumn(['cycle_key', 'applied_at']);
        });
        Schema::table('merchant_subscriptions', function (Blueprint $t) {
            $t->dropColumn('status_before_suspend');
        });
        Schema::dropIfExists('merchant_open_subscriptions');
    }
};
