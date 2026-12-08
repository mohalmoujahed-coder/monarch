<?php
namespace App\Support;

use Illuminate\Support\Facades\DB;

/** Shared constants and helpers for the four monetization domains. */
final class Monetization
{
    public const BILLING = ['commission_only', 'fixed_subscription', 'hybrid_subscription'];
    public const COMMISSION = ['percentage', 'fixed_per_redemption', 'hybrid'];
    public const SUB_STATUS = ['pending', 'trial', 'active', 'past_due', 'grace', 'suspended', 'expired', 'cancelled'];
    public const FEATURES = [
        'store.visibility.enabled', 'store.visibility.duration_days', 'store.visibility.priority',
        'store.branches.limit', 'offers.active.limit', 'offers.monthly.created.limit',
        'staff.accounts.limit', 'loyalty.enabled', 'loyalty.rewards.limit',
        'analytics.advanced.enabled', 'reports.export.enabled',
    ];

    public static function modeValue($json): array
    {
        $v = is_string($json) ? json_decode($json, true) : (array) $json;
        $mode = $v['mode'] ?? 'limited';
        if (!in_array($mode, ['disabled', 'limited', 'unlimited'], true)) $mode = 'limited';
        return ['mode' => $mode, 'value' => $v['value'] ?? null];
    }

    public static function pack(string $mode, $value = null): string
    {
        return json_encode(['mode' => $mode, 'value' => $value], JSON_UNESCAPED_UNICODE);
    }

    public static function featureId(string $key): ?int
    {
        $id = DB::table('subscription_features')->where('feature_key', $key)->value('id');
        return $id ? (int) $id : null;
    }

    public static function isEnforced(int $merchantId): bool
    {
        return (bool) DB::table('merchants')->where('id', $merchantId)->value('subscription_enforced');
    }

    public static function audit(?int $actorId, string $entity, $entityId, string $action, $old, $new, ?string $reason = null): void
    {
        DB::table('monetization_audit_logs')->insert([
            'actor_id' => $actorId ?: null, 'entity' => $entity, 'entity_id' => $entityId === null ? null : (string) $entityId,
            'action' => $action, 'old_value' => $old === null ? null : json_encode($old, JSON_UNESCAPED_UNICODE),
            'new_value' => $new === null ? null : json_encode($new, JSON_UNESCAPED_UNICODE),
            'reason' => $reason, 'created_at' => Monarch::now(),
        ]);
    }

    public static function currentSubscription(int $merchantId): ?object
    {
        return DB::selectOne("SELECT * FROM merchant_subscriptions WHERE merchant_id=? AND status IN ('trial','active','grace','past_due') ORDER BY id DESC LIMIT 1", [$merchantId]);
    }

    /** Dashboard payload: includes pending and suspended (not catalog-visible). */
    public static function dashboardSubscription(int $merchantId): ?object
    {
        $in = \App\Services\Monetization\SubscriptionService::blockingIn();
        return DB::selectOne("SELECT * FROM merchant_subscriptions WHERE merchant_id=? AND status IN ($in) ORDER BY id DESC LIMIT 1", [$merchantId]);
    }

    /** Period length and remaining days from epoch-ms bounds. */
    public static function periodMeta(?object $sub): array
    {
        if (!$sub) return ['period_days' => null, 'days_left' => null];
        $start = (int) ($sub->current_period_starts_at ?? 0);
        $end = (int) ($sub->current_period_ends_at ?? 0);
        $now = Monarch::now();
        $periodDays = $end > $start ? (int) round(($end - $start) / 86400000) : 0;
        return ['period_days' => $periodDays, 'days_left' => (int) ceil(($end - $now) / 86400000)];
    }

    public static function latestInvoiceForSubscription(?int $subscriptionId): ?object
    {
        if (!$subscriptionId) return null;
        return DB::selectOne('SELECT id, subscription_id, invoice_number, status, total, paid_at, due_at, kind FROM subscription_invoices WHERE subscription_id=? ORDER BY id DESC LIMIT 1', [$subscriptionId]);
    }

    public static function latestInvoicesBySubscriptionIds(array $ids): array
    {
        $ids = array_values(array_unique(array_filter(array_map('intval', $ids))));
        if (!$ids) return [];
        $ph = implode(',', array_fill(0, count($ids), '?'));
        $rows = DB::select("SELECT i.id, i.subscription_id, i.invoice_number, i.status, i.total, i.paid_at, i.due_at, i.kind FROM subscription_invoices i INNER JOIN (SELECT subscription_id, MAX(id) id FROM subscription_invoices WHERE subscription_id IN ($ph) GROUP BY subscription_id) x ON x.id=i.id", $ids);
        $out = [];
        foreach ($rows as $r) $out[(int) $r->subscription_id] = $r;
        return $out;
    }

    /** paid | unpaid | pending | na (commission-only with no invoice). */
    public static function paidLabel(?object $sub, ?object $invoice): string
    {
        if (!$sub) return 'na';
        if (!$invoice) return (($sub->billing_model ?? '') === 'commission_only') ? 'na' : 'unpaid';
        return match ((string) $invoice->status) {
            'paid', 'refunded' => 'paid',
            'pending_payment' => 'pending',
            'void' => 'na',
            default => 'unpaid',
        };
    }

    public static function attachBillingState(object $sub, ?object $invoice = null): object
    {
        $inv = $invoice ?? self::latestInvoiceForSubscription((int) $sub->id);
        $meta = self::periodMeta($sub);
        $sub->period_days = $meta['period_days'];
        $sub->days_left = $meta['days_left'];
        $sub->paid_label = self::paidLabel($sub, $inv);
        $sub->invoice_status = $inv->status ?? null;
        $sub->invoice_total = isset($inv->total) ? (int) $inv->total : null;
        $sub->invoice_number = $inv->invoice_number ?? null;
        $sub->paid_at = $inv->paid_at ?? null;
        return $sub;
    }

    public static function attachBillingStateMany(array $subs): array
    {
        $invs = self::latestInvoicesBySubscriptionIds(array_map(fn ($s) => (int) $s->id, $subs));
        foreach ($subs as $s) self::attachBillingState($s, $invs[(int) $s->id] ?? null);
        return $subs;
    }
}
