<?php
// Additive modules required by the owner specification (nothing existing is changed or removed):
// OTP verification, merchant employees & documents, coupon cancellation, operating expenses,
// offers valid at several branches, push device tokens and account deletion.
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up(): void
    {
        Schema::table('users', function (Blueprint $t) {
            $t->unsignedBigInteger('phone_verified_at')->nullable()->after('phone');
            $t->unsignedBigInteger('deleted_at')->nullable()->comment('account deletion (personal data anonymised)');
            $t->unsignedBigInteger('employee_branch_id')->nullable()->comment('merchant employee: restricted to this branch (null = all)');
        });
        Schema::table('claims', function (Blueprint $t) {
            $t->string('cancel_reason', 200)->nullable(); $t->unsignedBigInteger('cancelled_at')->nullable(); $t->unsignedBigInteger('cancelled_by')->nullable();
        });
        Schema::create('otp_codes', function (Blueprint $t) {
            $t->id(); $t->string('phone', 32); $t->enum('purpose', ['verify', 'login', 'reset', 'delete']);
            $t->string('code_hash', 64)->comment('sha256 — the code itself is never stored'); $t->unsignedTinyInteger('attempts')->default(0);
            $t->unsignedBigInteger('expires_at'); $t->unsignedBigInteger('used_at')->nullable(); $t->string('ip', 64)->nullable(); $t->unsignedBigInteger('created_at');
            $t->index(['phone', 'purpose', 'created_at']);
        });
        Schema::create('merchant_employees', function (Blueprint $t) {
            $t->id(); $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->foreignId('user_id')->unique()->constrained('users')->cascadeOnDelete();
            $t->foreignId('branch_id')->nullable()->constrained('branches')->nullOnDelete();
            $t->json('permissions')->comment('e.g. ["redeem","claims.view","offers.manage","reports.view"]');
            $t->boolean('active')->default(true); $t->unsignedBigInteger('created_at');
        });
        Schema::create('merchant_documents', function (Blueprint $t) {
            $t->id(); $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->string('kind', 40)->comment('commercial_register | license | id | other'); $t->string('file'); $t->string('original_name')->nullable();
            $t->enum('status', ['pending', 'approved', 'rejected'])->default('pending'); $t->string('review_note')->nullable();
            $t->unsignedBigInteger('reviewed_by')->nullable(); $t->unsignedBigInteger('reviewed_at')->nullable(); $t->unsignedBigInteger('created_at');
        });
        Schema::create('expenses', function (Blueprint $t) {
            $t->id(); $t->string('category', 40); $t->string('description')->nullable(); $t->unsignedBigInteger('amount');
            $t->date('spent_on'); $t->string('reference', 120)->nullable(); $t->unsignedBigInteger('created_by')->nullable(); $t->unsignedBigInteger('created_at');
            $t->index('spent_on');
        });
        Schema::create('offer_branches', function (Blueprint $t) {
            $t->foreignId('offer_id')->constrained('offers')->cascadeOnDelete();
            $t->foreignId('branch_id')->constrained('branches')->cascadeOnDelete();
            $t->primary(['offer_id', 'branch_id']);
        });
        Schema::create('device_tokens', function (Blueprint $t) {
            $t->id(); $t->foreignId('user_id')->constrained('users')->cascadeOnDelete(); $t->string('token', 255)->unique(); $t->string('platform', 10);
            $t->unsignedBigInteger('created_at'); $t->unsignedBigInteger('last_used_at')->nullable();
        });
    }

    public function down(): void
    {
        foreach (['device_tokens', 'offer_branches', 'expenses', 'merchant_documents', 'merchant_employees', 'otp_codes'] as $t) Schema::dropIfExists($t);
        Schema::table('claims', fn (Blueprint $t) => $t->dropColumn(['cancel_reason', 'cancelled_at', 'cancelled_by']));
        Schema::table('users', fn (Blueprint $t) => $t->dropColumn(['phone_verified_at', 'deleted_at', 'employee_branch_id']));
    }
};
