<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('merchants', function (Blueprint $t) {
            $t->boolean('rollout_pilot')->default(false)->after('subscription_enforced');
        });

        Schema::create('merchant_subscription_rollouts', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('merchant_id')->unique();
            $t->unsignedBigInteger('plan_id')->nullable();
            $t->unsignedBigInteger('scheduled_at')->nullable();
            $t->string('status', 24)->default('draft');
            $t->json('last_check_json')->nullable();
            $t->unsignedBigInteger('enforced_at')->nullable();
            $t->unsignedBigInteger('created_by')->nullable();
            $t->string('notes', 500)->nullable();
            $t->unsignedBigInteger('created_at');
            $t->unsignedBigInteger('updated_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('merchant_subscription_rollouts');
        Schema::table('merchants', function (Blueprint $t) {
            $t->dropColumn('rollout_pilot');
        });
    }
};
