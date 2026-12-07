<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('notification_deliveries', function (Blueprint $t) {
            $t->string('lease_token', 64)->nullable()->after('attempts');
            $t->unsignedBigInteger('lease_until')->nullable()->after('lease_token');
            $t->index(['status', 'lease_until'], 'notification_deliveries_lease_index');
        });

        Schema::create('notification_outbox', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('notification_id')->unique();
            $t->unsignedBigInteger('created_at');
            $t->unsignedBigInteger('dispatched_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('notification_outbox');
        Schema::table('notification_deliveries', function (Blueprint $t) {
            $t->dropIndex('notification_deliveries_lease_index');
            $t->dropColumn(['lease_token', 'lease_until']);
        });
    }
};
