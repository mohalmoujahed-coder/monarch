<?php
// MONARCH core schema — a 1:1 MySQL port of the approved platform schema (same tables, columns and meanings),
// so existing data migrates without loss and every existing screen keeps working.
// Timestamps are epoch milliseconds (BIGINT) exactly like the original platform.
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::create('geo', function (Blueprint $t) {
            $t->id();
            $t->foreignId('parent_id')->nullable()->constrained('geo')->cascadeOnDelete();
            $t->string('level', 16)->comment('governorate|district|subdistrict|locality');
            $t->string('ar', 120); $t->string('en', 120); $t->string('slug', 60)->nullable(); $t->string('alt', 255)->nullable();
            $t->double('lat')->nullable(); $t->double('lng')->nullable();
            $t->boolean('active')->default(true); $t->integer('sort')->default(0);
            $t->index(['parent_id', 'sort']); $t->index('level');
        });
        Schema::create('sections', function (Blueprint $t) {
            $t->string('key', 32)->primary(); $t->string('ar', 80); $t->string('en', 80); $t->integer('sort')->default(0); $t->boolean('visible')->default(true);
        });
        Schema::create('categories', function (Blueprint $t) {
            $t->id(); $t->string('section', 32); $t->foreign('section')->references('key')->on('sections');
            $t->foreignId('parent_id')->nullable()->constrained('categories')->cascadeOnDelete();
            $t->string('key', 40); $t->string('ar', 80); $t->string('en', 80); $t->string('img')->nullable();
            $t->integer('sort')->default(0); $t->boolean('visible')->default(true);
            $t->unique(['section', 'parent_id', 'key']);
        });
        Schema::create('merchants', function (Blueprint $t) {
            $t->id(); $t->string('slug', 40)->unique(); $t->enum('type', ['restaurant', 'cafe', 'store', 'tourism']);
            $t->string('category', 40)->nullable(); $t->string('sub', 40)->nullable();
            $t->string('name_ar', 120); $t->string('name_en', 120); $t->string('tagline_ar')->nullable(); $t->string('tagline_en')->nullable();
            $t->text('desc_ar')->nullable(); $t->text('desc_en')->nullable();
            $t->string('logo_text', 8)->nullable(); $t->string('logo_text_en', 8)->nullable(); $t->string('logo_color', 16)->default('#6C2BD9');
            $t->string('logo_img')->nullable(); $t->string('cover')->nullable(); $t->json('gallery')->nullable(); $t->string('video')->nullable();
            $t->string('phone', 32)->nullable(); $t->string('email', 120)->nullable(); $t->string('address_ar')->nullable(); $t->string('address_en')->nullable();
            $t->foreignId('locality_id')->nullable()->constrained('geo')->nullOnDelete();
            $t->double('lat')->nullable(); $t->double('lng')->nullable(); $t->string('hours', 60)->nullable();
            $t->json('socials')->nullable(); $t->json('services')->nullable(); $t->boolean('nationwide')->default(false); $t->json('operating_areas')->nullable();
            $t->enum('status', ['pending', 'active', 'suspended', 'rejected'])->default('pending');
            $t->double('commission_rate')->default(10); $t->json('permissions')->nullable();
            $t->double('rating_seed')->default(0)->comment('legacy, ignored: ratings come from reviews only'); $t->integer('reviews_seed')->default(0)->comment('legacy, ignored');
            $t->unsignedBigInteger('created_at'); $t->unsignedBigInteger('approved_at')->nullable();
            $t->index(['status', 'type']);
        });
        Schema::create('branches', function (Blueprint $t) {
            $t->id(); $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->string('name_ar', 120); $t->string('name_en', 120)->nullable();
            $t->foreignId('locality_id')->nullable()->constrained('geo')->nullOnDelete(); $t->string('address')->nullable();
            $t->double('lat')->nullable(); $t->double('lng')->nullable(); $t->string('hours', 60)->nullable(); $t->string('phone', 32)->nullable();
            $t->boolean('active')->default(true); $t->unsignedBigInteger('created_at')->nullable();
        });
        Schema::create('users', function (Blueprint $t) {
            $t->id(); $t->enum('role', ['super_admin', 'admin', 'merchant', 'customer']);
            $t->string('name', 120)->nullable(); $t->string('email', 120)->nullable()->unique(); $t->string('phone', 32)->nullable()->unique();
            $t->string('password_hash')->nullable();
            $t->enum('status', ['active', 'banned', 'disabled'])->default('active');
            $t->boolean('is_owner')->default(false); $t->json('permissions')->nullable();
            $t->foreignId('merchant_id')->nullable()->constrained('merchants')->cascadeOnDelete();
            $t->foreignId('locality_id')->nullable()->constrained('geo')->nullOnDelete();
            $t->string('device_id', 64)->nullable()->unique(); $t->string('lang', 2)->default('ar');
            $t->unsignedBigInteger('created_at'); $t->unsignedBigInteger('last_seen_at')->nullable();
            $t->index('role');
        });
        Schema::create('login_log', function (Blueprint $t) {
            $t->id(); $t->unsignedBigInteger('user_id')->nullable(); $t->string('identifier', 120)->nullable(); $t->boolean('success');
            $t->string('ip', 64)->nullable(); $t->string('ua', 255)->nullable(); $t->unsignedBigInteger('created_at'); $t->index('created_at');
        });
        Schema::create('audit_log', function (Blueprint $t) {
            $t->id(); $t->unsignedBigInteger('user_id')->nullable(); $t->string('action', 60); $t->string('entity', 40)->nullable(); $t->string('entity_id', 40)->nullable();
            $t->text('details')->nullable(); $t->string('ip', 64)->nullable(); $t->unsignedBigInteger('created_at'); $t->index('created_at');
        });
        Schema::create('offers', function (Blueprint $t) {
            $t->id(); $t->string('slug', 40)->unique(); $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->foreignId('branch_id')->nullable()->constrained('branches')->nullOnDelete();
            $t->string('title_ar', 160); $t->string('title_en', 160)->nullable(); $t->text('desc_ar')->nullable(); $t->text('desc_en')->nullable();
            $t->string('img')->nullable(); $t->json('gallery')->nullable();
            $t->unsignedBigInteger('old_price'); $t->unsignedBigInteger('price'); $t->json('terms_ar')->nullable(); $t->json('terms_en')->nullable();
            $t->unsignedBigInteger('starts_at'); $t->unsignedBigInteger('ends_at'); $t->unsignedInteger('max_claims')->nullable();
            $t->boolean('featured')->default(false); $t->boolean('exclusive')->default(false); $t->boolean('popular')->default(false); $t->integer('sold_seed')->default(0);
            $t->enum('status', ['draft', 'pending', 'active', 'paused', 'rejected'])->default('pending'); $t->string('reject_reason')->nullable();
            $t->unsignedBigInteger('created_by')->nullable(); $t->unsignedBigInteger('created_at')->nullable(); $t->unsignedBigInteger('updated_at')->nullable();
            $t->index(['status', 'starts_at', 'ends_at']);
        });
        Schema::create('claims', function (Blueprint $t) {
            $t->id(); $t->string('code', 20)->unique(); $t->foreignId('offer_id')->constrained('offers')->cascadeOnDelete();
            $t->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $t->unsignedBigInteger('merchant_id'); $t->unsignedBigInteger('branch_id')->nullable();
            $t->enum('status', ['claimed', 'redeemed', 'cancelled'])->default('claimed');
            $t->unsignedBigInteger('created_at'); $t->unsignedBigInteger('redeemed_at')->nullable(); $t->unsignedBigInteger('redeemed_by')->nullable();
            $t->index('created_at'); $t->index(['merchant_id', 'status']); $t->index(['offer_id', 'user_id', 'status']);
        });
        Schema::create('transactions', function (Blueprint $t) {
            $t->id(); $t->foreignId('claim_id')->nullable()->unique()->constrained('claims')->nullOnDelete()->comment('UNIQUE: one financial record per coupon');
            $t->unsignedBigInteger('merchant_id'); $t->unsignedBigInteger('offer_id')->nullable(); $t->unsignedBigInteger('user_id')->nullable(); $t->unsignedBigInteger('branch_id')->nullable();
            $t->unsignedBigInteger('gross'); $t->unsignedBigInteger('discount'); $t->double('commission_rate'); $t->unsignedBigInteger('commission'); $t->unsignedBigInteger('merchant_net');
            $t->unsignedBigInteger('created_at'); $t->index('created_at'); $t->index('merchant_id');
        });
        Schema::create('payouts', function (Blueprint $t) {
            $t->id(); $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete(); $t->unsignedBigInteger('amount');
            $t->enum('direction', ['merchant_to_platform', 'platform_to_merchant'])->default('merchant_to_platform');
            $t->string('method', 40)->nullable(); $t->string('reference', 120)->nullable(); $t->string('note')->nullable();
            $t->unsignedBigInteger('created_by')->nullable(); $t->unsignedBigInteger('created_at')->nullable();
        });
        Schema::create('events', function (Blueprint $t) {
            $t->id(); $t->string('type', 32); $t->unsignedBigInteger('user_id')->nullable(); $t->unsignedBigInteger('offer_id')->nullable(); $t->unsignedBigInteger('merchant_id')->nullable();
            $t->unsignedBigInteger('banner_id')->nullable(); $t->unsignedBigInteger('locality_id')->nullable(); $t->string('meta', 320)->nullable(); $t->unsignedBigInteger('created_at');
            $t->index(['type', 'created_at']); $t->index(['merchant_id', 'type']); $t->index('user_id'); $t->index('created_at');
        });
        Schema::create('favorites', function (Blueprint $t) {
            $t->foreignId('user_id')->constrained('users')->cascadeOnDelete(); $t->foreignId('offer_id')->constrained('offers')->cascadeOnDelete();
            $t->unsignedBigInteger('created_at')->nullable(); $t->primary(['user_id', 'offer_id']);
        });
        Schema::create('reviews', function (Blueprint $t) {
            $t->id(); $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete(); $t->unsignedBigInteger('user_id')->nullable();
            $t->unsignedTinyInteger('rating'); $t->text('text')->nullable(); $t->text('reply')->nullable(); $t->unsignedBigInteger('replied_at')->nullable();
            $t->boolean('hidden')->default(false); $t->unsignedBigInteger('created_at')->nullable(); $t->index(['merchant_id', 'hidden']);
        });
        Schema::create('banners', function (Blueprint $t) {
            $t->id(); $t->string('title_ar')->nullable(); $t->string('title_en')->nullable(); $t->string('sub_ar')->nullable(); $t->string('sub_en')->nullable();
            $t->string('media')->nullable(); $t->string('media_type', 10)->default('image'); $t->string('placement', 20)->default('home');
            $t->string('link_type', 20)->nullable(); $t->string('link_value', 120)->nullable(); $t->unsignedBigInteger('geo_id')->nullable(); $t->string('section', 32)->nullable();
            $t->unsignedBigInteger('starts_at')->nullable(); $t->unsignedBigInteger('ends_at')->nullable(); $t->integer('sort')->default(0); $t->boolean('active')->default(true); $t->unsignedBigInteger('created_at')->nullable();
        });
        Schema::create('notifications', function (Blueprint $t) {
            $t->id(); $t->string('title_ar')->nullable(); $t->string('title_en')->nullable(); $t->text('body_ar')->nullable(); $t->text('body_en')->nullable();
            $t->string('kind', 20)->nullable(); $t->string('target_type', 20)->nullable(); $t->string('target_value', 120)->nullable();
            $t->unsignedBigInteger('offer_id')->nullable(); $t->unsignedBigInteger('sent_by')->nullable(); $t->unsignedInteger('recipients')->default(0); $t->unsignedBigInteger('created_at')->nullable();
            $t->index('created_at');
        });
        Schema::create('notification_reads', function (Blueprint $t) {
            $t->unsignedBigInteger('notification_id'); $t->unsignedBigInteger('user_id'); $t->unsignedBigInteger('read_at')->nullable(); $t->primary(['notification_id', 'user_id']);
        });
        Schema::create('tickets', function (Blueprint $t) {
            $t->id(); $t->string('kind', 20); $t->string('channel', 20); $t->unsignedBigInteger('from_user_id')->nullable(); $t->unsignedBigInteger('merchant_id')->nullable(); $t->unsignedBigInteger('offer_id')->nullable();
            $t->string('subject', 160)->nullable(); $t->string('status', 16)->default('open'); $t->string('priority', 16)->default('normal');
            $t->unsignedBigInteger('created_at')->nullable(); $t->unsignedBigInteger('updated_at')->nullable();
        });
        Schema::create('ticket_messages', function (Blueprint $t) {
            $t->id(); $t->foreignId('ticket_id')->constrained('tickets')->cascadeOnDelete(); $t->unsignedBigInteger('user_id')->nullable(); $t->string('author_role', 20)->nullable();
            $t->text('body')->nullable(); $t->unsignedBigInteger('created_at')->nullable();
        });
        Schema::create('settings', function (Blueprint $t) { $t->string('key', 60)->primary(); $t->longText('value')->nullable(); });
        Schema::create('schema_migrations', function (Blueprint $t) { $t->string('id', 80)->primary(); $t->unsignedBigInteger('applied_at'); $t->string('note')->nullable(); });
    }

    public function down(): void
    {
        foreach (['schema_migrations', 'settings', 'ticket_messages', 'tickets', 'notification_reads', 'notifications', 'banners', 'reviews', 'favorites', 'events', 'payouts', 'transactions', 'claims', 'offers', 'audit_log', 'login_log', 'users', 'branches', 'merchants', 'categories', 'sections', 'geo'] as $t) Schema::dropIfExists($t);
    }
};
