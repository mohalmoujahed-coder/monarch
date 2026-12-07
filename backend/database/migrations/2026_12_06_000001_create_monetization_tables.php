<?php
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Additive monetization schema. Does not drop or rename existing tables.
 * Epoch milliseconds for created_at/updated_at. SYP amounts are BIGINT. Rates are DECIMAL.
 */
return new class extends Migration {
    public function up(): void
    {
        Schema::table('merchants', function (Blueprint $t) {
            $t->boolean('subscription_enforced')->default(false)->after('permissions');
        });
        Schema::table('transactions', function (Blueprint $t) {
            $t->string('commission_model', 32)->nullable()->after('commission_rate');
            $t->unsignedBigInteger('commission_fixed_amount')->nullable()->after('commission_model');
            $t->unsignedBigInteger('commission_rule_id')->nullable()->after('commission_fixed_amount');
        });

        Schema::create('subscription_features', function (Blueprint $t) {
            $t->id();
            $t->string('feature_key', 80)->unique();
            $t->string('name_ar', 120);
            $t->string('name_en', 120);
            $t->string('value_type', 24); // boolean|quantity|duration|percentage|enum|config
            $t->string('unit', 24)->nullable();
            $t->string('category', 40);
            $t->boolean('is_active')->default(true);
            $t->unsignedInteger('sort_order')->default(0);
            $t->unsignedBigInteger('created_at');
        });
        Schema::create('subscription_plans', function (Blueprint $t) {
            $t->id();
            $t->string('name_ar', 120);
            $t->string('name_en', 120);
            $t->string('slug', 60)->unique();
            $t->text('description_ar')->nullable();
            $t->text('description_en')->nullable();
            $t->string('billing_model', 32); // commission_only|fixed_subscription|hybrid_subscription
            $t->string('billing_period', 24); // monthly|quarterly|yearly|custom
            $t->unsignedInteger('period_days')->nullable();
            $t->unsignedBigInteger('price')->default(0); // SYP integer
            $t->char('currency', 3)->default('SYP');
            $t->unsignedInteger('trial_days')->default(0);
            $t->unsignedInteger('grace_days')->default(7);
            $t->string('commission_model', 32)->default('percentage');
            $t->decimal('commission_rate', 8, 4)->nullable();
            $t->unsignedBigInteger('commission_fixed_amount')->nullable();
            $t->boolean('loyalty_eligible')->default(false);
            $t->boolean('is_active')->default(true);
            $t->boolean('is_public')->default(true);
            $t->unsignedInteger('sort_order')->default(0);
            $t->unsignedBigInteger('created_at');
            $t->unsignedBigInteger('updated_at')->nullable();
        });
        Schema::create('subscription_plan_versions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('plan_id')->constrained('subscription_plans')->cascadeOnDelete();
            $t->unsignedInteger('version');
            $t->json('snapshot_json');
            $t->boolean('is_current')->default(true);
            $t->unsignedBigInteger('published_at');
            $t->unsignedBigInteger('created_by')->nullable();
            $t->unique(['plan_id', 'version']);
        });
        Schema::create('subscription_plan_features', function (Blueprint $t) {
            $t->id();
            $t->foreignId('plan_version_id')->constrained('subscription_plan_versions')->cascadeOnDelete();
            $t->foreignId('feature_id')->constrained('subscription_features')->cascadeOnDelete();
            $t->json('value_json');
            $t->unique(['plan_version_id', 'feature_id']);
        });
        Schema::create('merchant_subscriptions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->foreignId('plan_id')->constrained('subscription_plans');
            $t->foreignId('plan_version_id')->constrained('subscription_plan_versions');
            $t->string('billing_model', 32);
            $t->string('status', 24); // pending|trial|active|past_due|grace|suspended|expired|cancelled
            $t->boolean('auto_renew')->default(true);
            $t->unsignedBigInteger('starts_at');
            $t->unsignedBigInteger('current_period_starts_at');
            $t->unsignedBigInteger('current_period_ends_at');
            $t->unsignedBigInteger('ends_at')->nullable();
            $t->unsignedBigInteger('grace_period_ends_at')->nullable();
            $t->unsignedBigInteger('trial_ends_at')->nullable();
            $t->unsignedBigInteger('cancelled_at')->nullable();
            $t->string('cancel_reason', 255)->nullable();
            $t->unsignedBigInteger('pending_plan_id')->nullable();
            $t->unsignedBigInteger('pending_plan_version_id')->nullable();
            $t->unsignedBigInteger('created_by')->nullable();
            $t->unsignedBigInteger('created_at');
            $t->unsignedBigInteger('updated_at')->nullable();
            $t->index(['merchant_id', 'status']);
            $t->index('current_period_ends_at');
        });
        Schema::create('merchant_entitlements', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->unsignedBigInteger('subscription_id')->nullable();
            $t->foreignId('feature_id')->constrained('subscription_features');
            $t->json('value_json');
            $t->string('source_type', 32); // subscription|addon|admin_override|promotional_grant|compatibility
            $t->unsignedBigInteger('source_id')->nullable();
            $t->unsignedBigInteger('valid_from');
            $t->unsignedBigInteger('valid_until')->nullable();
            $t->unsignedBigInteger('created_at');
            $t->index(['merchant_id', 'feature_id']);
        });
        Schema::create('merchant_subscription_overrides', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->foreignId('feature_id')->constrained('subscription_features');
            $t->json('override_value');
            $t->unsignedBigInteger('starts_at');
            $t->unsignedBigInteger('ends_at')->nullable();
            $t->string('reason', 255);
            $t->boolean('security_block')->default(false);
            $t->unsignedBigInteger('created_by')->nullable();
            $t->unsignedBigInteger('created_at');
        });
        Schema::create('subscription_invoices', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->unsignedBigInteger('subscription_id')->nullable();
            $t->string('invoice_number', 40)->unique();
            $t->string('kind', 24)->default('subscription'); // subscription|upgrade|addon|adjustment
            $t->unsignedBigInteger('subtotal');
            $t->unsignedBigInteger('discount')->default(0);
            $t->unsignedBigInteger('tax')->default(0);
            $t->unsignedBigInteger('total');
            $t->char('currency', 3)->default('SYP');
            $t->unsignedBigInteger('period_starts_at')->nullable();
            $t->unsignedBigInteger('period_ends_at')->nullable();
            $t->string('status', 24); // draft|issued|pending_payment|paid|overdue|void|refunded
            $t->json('snapshot_json')->nullable();
            $t->unsignedBigInteger('issued_at')->nullable();
            $t->unsignedBigInteger('due_at')->nullable();
            $t->unsignedBigInteger('paid_at')->nullable();
            $t->unsignedBigInteger('created_at');
            $t->unsignedBigInteger('updated_at')->nullable();
            $t->index(['merchant_id', 'status']);
        });
        Schema::create('subscription_payments', function (Blueprint $t) {
            $t->id();
            $t->foreignId('invoice_id')->constrained('subscription_invoices');
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->unsignedBigInteger('amount');
            $t->char('currency', 3)->default('SYP');
            $t->string('payment_method', 40)->nullable();
            $t->string('payment_reference', 120)->nullable();
            $t->string('proof_file')->nullable();
            $t->string('status', 24); // submitted|confirmed|rejected|cancelled
            $t->unsignedBigInteger('received_at')->nullable();
            $t->unsignedBigInteger('confirmed_by')->nullable();
            $t->unsignedBigInteger('confirmed_at')->nullable();
            $t->text('notes')->nullable();
            $t->unsignedBigInteger('created_at');
        });
        Schema::create('merchant_commission_rules', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->string('calculation_type', 32); // percentage|fixed_per_redemption|hybrid
            $t->decimal('commission_rate', 8, 4)->nullable();
            $t->unsignedBigInteger('fixed_amount')->nullable();
            $t->boolean('enabled')->default(true);
            $t->unsignedBigInteger('starts_at');
            $t->unsignedBigInteger('ends_at')->nullable();
            $t->unsignedBigInteger('created_by')->nullable();
            $t->unsignedBigInteger('created_at');
            $t->index(['merchant_id', 'starts_at']);
        });
        Schema::create('merchant_usage_periods', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->unsignedBigInteger('subscription_id')->nullable();
            $t->unsignedBigInteger('period_starts_at');
            $t->unsignedBigInteger('period_ends_at');
            $t->string('status', 16)->default('open');
            $t->unsignedBigInteger('created_at');
            $t->unique(['merchant_id', 'period_starts_at'], 'mup_merchant_period_unique');
        });
        Schema::create('merchant_usage_counters', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->foreignId('feature_id')->constrained('subscription_features');
            $t->foreignId('usage_period_id')->constrained('merchant_usage_periods')->cascadeOnDelete();
            $t->unsignedInteger('consumed')->default(0);
            $t->unsignedInteger('reserved')->default(0);
            $t->unsignedInteger('limit_value')->nullable();
            $t->string('limit_mode', 16)->default('limited');
            $t->unsignedBigInteger('created_at');
            $t->unsignedBigInteger('updated_at')->nullable();
            $t->unique(['merchant_id', 'feature_id', 'usage_period_id'], 'muc_merchant_feature_period_unique');
        });
        Schema::create('merchant_usage_ledger', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->unsignedBigInteger('subscription_id')->nullable();
            $t->foreignId('feature_id')->constrained('subscription_features');
            $t->unsignedBigInteger('usage_period_id')->nullable();
            $t->string('operation', 16);
            $t->integer('quantity');
            $t->string('reference_type', 40)->nullable();
            $t->string('reference_id', 40)->nullable();
            $t->string('idempotency_key', 80)->unique();
            $t->json('metadata_json')->nullable();
            $t->unsignedBigInteger('created_at');
            $t->index(['merchant_id', 'feature_id']);
        });
        Schema::create('merchant_visibility_periods', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->unsignedBigInteger('subscription_id')->nullable();
            $t->unsignedBigInteger('starts_at');
            $t->unsignedBigInteger('ends_at')->nullable();
            $t->string('visibility_level', 24)->default('standard');
            $t->string('priority_level', 24)->default('normal');
            $t->string('source_type', 32)->default('subscription');
            $t->string('status', 16)->default('active');
            $t->unsignedBigInteger('created_by')->nullable();
            $t->unsignedBigInteger('created_at');
            $t->index(['merchant_id', 'status', 'starts_at', 'ends_at'], 'mvp_merchant_window_idx');
        });
        Schema::create('subscription_addons', function (Blueprint $t) {
            $t->id();
            $t->string('name_ar', 120);
            $t->string('name_en', 120);
            $t->string('slug', 60)->unique();
            $t->string('feature_key', 80);
            $t->unsignedInteger('units')->default(1);
            $t->unsignedBigInteger('price');
            $t->unsignedInteger('duration_days')->nullable();
            $t->boolean('is_active')->default(true);
            $t->unsignedBigInteger('created_at');
        });
        Schema::create('merchant_addon_purchases', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->foreignId('addon_id')->constrained('subscription_addons');
            $t->unsignedBigInteger('invoice_id')->nullable();
            $t->unsignedInteger('units');
            $t->unsignedBigInteger('starts_at');
            $t->unsignedBigInteger('ends_at')->nullable();
            $t->string('status', 16)->default('active');
            $t->unsignedBigInteger('created_at');
        });
        Schema::create('loyalty_programs', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->string('name_ar', 120)->nullable();
            $t->string('name_en', 120)->nullable();
            $t->string('status', 16)->default('inactive'); // inactive|active|paused
            $t->decimal('loyalty_rate', 8, 4)->nullable();
            $t->unsignedInteger('currency_per_point')->nullable();
            $t->string('points_rounding_mode', 16)->default('floor');
            $t->unsignedInteger('minimum_points_per_redemption')->nullable();
            $t->unsignedInteger('maximum_points_per_redemption')->nullable();
            $t->unsignedInteger('points_expiry_days')->nullable();
            $t->unsignedInteger('conversion_rule_version')->default(1);
            $t->unsignedBigInteger('effective_from')->nullable();
            $t->unsignedBigInteger('effective_until')->nullable();
            $t->unsignedBigInteger('created_at');
            $t->unsignedBigInteger('updated_at')->nullable();
            $t->unique('merchant_id');
        });
        Schema::create('loyalty_balances', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->unsignedBigInteger('user_id');
            $t->integer('available_points')->default(0);
            $t->integer('pending_points')->default(0);
            $t->integer('reserved_points')->default(0);
            $t->unsignedBigInteger('updated_at');
            $t->unique(['merchant_id', 'user_id']);
        });
        Schema::create('loyalty_transactions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->unsignedBigInteger('user_id');
            $t->unsignedBigInteger('program_id')->nullable();
            $t->unsignedBigInteger('claim_id')->nullable();
            $t->unsignedBigInteger('transaction_id')->nullable();
            $t->string('type', 16); // earn|redeem|expire|reversal|adjustment
            $t->integer('points');
            $t->string('idempotency_key', 80)->unique();
            $t->json('snapshot_json')->nullable();
            $t->string('description', 255)->nullable();
            $t->unsignedBigInteger('expires_at')->nullable();
            $t->unsignedBigInteger('created_by')->nullable();
            $t->unsignedBigInteger('created_at');
            $t->index(['merchant_id', 'user_id', 'type']);
            $t->unique(['merchant_id', 'claim_id', 'type']);
        });
        Schema::create('loyalty_rewards', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->unsignedBigInteger('program_id')->nullable();
            $t->string('name_ar', 160);
            $t->string('name_en', 160)->nullable();
            $t->text('description_ar')->nullable();
            $t->unsignedInteger('points_required');
            $t->string('reward_type', 24)->default('custom');
            $t->string('reward_value', 120)->nullable();
            $t->unsignedInteger('quantity_limit')->nullable();
            $t->unsignedInteger('quantity_redeemed')->default(0);
            $t->string('status', 16)->default('active');
            $t->unsignedBigInteger('starts_at')->nullable();
            $t->unsignedBigInteger('ends_at')->nullable();
            $t->unsignedBigInteger('created_at');
            $t->unsignedBigInteger('updated_at')->nullable();
        });
        Schema::create('loyalty_redemptions', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->unsignedBigInteger('user_id');
            $t->foreignId('reward_id')->constrained('loyalty_rewards');
            $t->unsignedInteger('points_used');
            $t->string('status', 16)->default('completed');
            $t->string('redemption_reference', 40)->unique();
            $t->string('idempotency_key', 80)->unique();
            $t->unsignedBigInteger('redeemed_at');
            $t->unsignedBigInteger('created_at');
        });
        Schema::create('merchant_invoice_reports', function (Blueprint $t) {
            $t->id();
            $t->foreignId('merchant_id')->constrained('merchants')->cascadeOnDelete();
            $t->unsignedBigInteger('user_id')->nullable();
            $t->unsignedBigInteger('claim_id')->unique();
            $t->unsignedBigInteger('transaction_id')->nullable();
            $t->unsignedBigInteger('invoice_amount');
            $t->unsignedBigInteger('entered_by');
            $t->unsignedBigInteger('entered_at');
            $t->unsignedBigInteger('updated_at')->nullable();
            $t->json('correction_history')->nullable();
        });
        Schema::create('system_outbox', function (Blueprint $t) {
            $t->id();
            $t->string('event_type', 64);
            $t->string('aggregate_type', 40);
            $t->string('aggregate_id', 40);
            $t->string('idempotency_key', 80)->unique();
            $t->unsignedInteger('payload_version')->default(1);
            $t->json('payload_json');
            $t->string('status', 16)->default('pending'); // pending|processing|processed|failed
            $t->unsignedInteger('attempts')->default(0);
            $t->unsignedBigInteger('available_at');
            $t->unsignedBigInteger('locked_at')->nullable();
            $t->unsignedBigInteger('processed_at')->nullable();
            $t->text('last_error')->nullable();
            $t->unsignedBigInteger('created_at');
            $t->index(['status', 'available_at']);
        });
        Schema::create('monetization_audit_logs', function (Blueprint $t) {
            $t->id();
            $t->unsignedBigInteger('actor_id')->nullable();
            $t->string('entity', 40);
            $t->string('entity_id', 40)->nullable();
            $t->string('action', 60);
            $t->json('old_value')->nullable();
            $t->json('new_value')->nullable();
            $t->string('reason', 255)->nullable();
            $t->unsignedBigInteger('created_at');
            $t->index(['entity', 'entity_id']);
        });

        $now = (int) floor(microtime(true) * 1000);
        $features = [
            ['store.visibility.enabled', 'ظهور المتجر', 'Store visibility', 'boolean', null, 'visibility', 10],
            ['store.visibility.duration_days', 'مدة ظهور المتجر', 'Store visibility days', 'duration', 'days', 'visibility', 20],
            ['store.visibility.priority', 'أولوية الظهور', 'Visibility priority', 'enum', null, 'visibility', 30],
            ['store.branches.limit', 'عدد الفروع', 'Branch limit', 'quantity', 'count', 'store', 40],
            ['offers.active.limit', 'العروض النشطة', 'Active offers', 'quantity', 'count', 'offers', 50],
            ['offers.monthly.created.limit', 'عروض جديدة في الدورة', 'Offers created per period', 'quantity', 'count', 'offers', 60],
            ['staff.accounts.limit', 'حسابات الموظفين', 'Staff accounts', 'quantity', 'count', 'store', 70],
            ['loyalty.enabled', 'برنامج الولاء', 'Loyalty program', 'boolean', null, 'loyalty', 80],
            ['loyalty.rewards.limit', 'عدد المكافآت', 'Rewards limit', 'quantity', 'count', 'loyalty', 90],
            ['analytics.advanced.enabled', 'تحليلات متقدمة', 'Advanced analytics', 'boolean', null, 'analytics', 100],
            ['reports.export.enabled', 'تصدير التقارير', 'Export reports', 'boolean', null, 'analytics', 110],
        ];
        foreach ($features as $i => $f) {
            DB::table('subscription_features')->insert([
                'feature_key' => $f[0], 'name_ar' => $f[1], 'name_en' => $f[2], 'value_type' => $f[3],
                'unit' => $f[4], 'category' => $f[5], 'is_active' => 1, 'sort_order' => $f[6], 'created_at' => $now,
            ]);
        }
    }

    public function down(): void
    {
        foreach ([
            'monetization_audit_logs', 'system_outbox', 'merchant_invoice_reports', 'loyalty_redemptions', 'loyalty_rewards',
            'loyalty_transactions', 'loyalty_balances', 'loyalty_programs', 'merchant_addon_purchases', 'subscription_addons',
            'merchant_visibility_periods', 'merchant_usage_ledger', 'merchant_usage_counters', 'merchant_usage_periods',
            'merchant_commission_rules', 'subscription_payments', 'subscription_invoices', 'merchant_subscription_overrides',
            'merchant_entitlements', 'merchant_subscriptions', 'subscription_plan_features', 'subscription_plan_versions',
            'subscription_plans', 'subscription_features',
        ] as $t) Schema::dropIfExists($t);
        Schema::table('transactions', function (Blueprint $t) {
            $t->dropColumn(['commission_model', 'commission_fixed_amount', 'commission_rule_id']);
        });
        Schema::table('merchants', function (Blueprint $t) {
            $t->dropColumn('subscription_enforced');
        });
    }
};
