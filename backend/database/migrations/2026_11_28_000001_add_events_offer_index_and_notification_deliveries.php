<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('events', function (Blueprint $t) {
            $t->index(['offer_id', 'type'], 'events_offer_id_type_index');
        });

        Schema::create('notification_deliveries', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('notification_id');
            $t->unsignedBigInteger('device_token_id');
            $t->string('status', 16)->default('pending');
            $t->unsignedSmallInteger('attempts')->default(0);
            $t->string('last_error', 255)->nullable();
            $t->unsignedBigInteger('updated_at')->nullable();
            $t->unique(['notification_id', 'device_token_id'], 'notification_deliveries_unique');
            $t->index(['notification_id', 'status'], 'notification_deliveries_status_index');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('notification_deliveries');
        Schema::table('events', function (Blueprint $t) {
            $t->dropIndex('events_offer_id_type_index');
        });
    }
};
