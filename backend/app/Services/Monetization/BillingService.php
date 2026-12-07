<?php
namespace App\Services\Monetization;

use App\Support\Monarch;
use App\Support\Monetization;
use Illuminate\Support\Facades\DB;
use RuntimeException;

final class BillingService
{
    public static function issue(int $merchantId, ?int $subscriptionId, int $total, string $kind, ?int $from, ?int $to, array $snap = []): int
    {
        $now = Monarch::now();
        $n = 'MON-INV-' . gmdate('Y') . '-' . str_pad((string) (DB::table('subscription_invoices')->count() + 1), 6, '0', STR_PAD_LEFT);
        return DB::table('subscription_invoices')->insertGetId([
            'merchant_id' => $merchantId, 'subscription_id' => $subscriptionId, 'invoice_number' => $n, 'kind' => $kind,
            'subtotal' => $total, 'discount' => 0, 'tax' => 0, 'total' => $total, 'currency' => 'SYP',
            'period_starts_at' => $from, 'period_ends_at' => $to, 'status' => 'issued',
            'snapshot_json' => json_encode($snap, JSON_UNESCAPED_UNICODE),
            'issued_at' => $now, 'due_at' => $now + 7 * 86400000, 'created_at' => $now,
        ]);
    }

    public static function prorateUpgrade(object $sub, object $newPlan): int
    {
        $old = DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$sub->plan_id]);
        if (($old->billing_model ?? '') === 'commission_only' || ($newPlan->billing_model ?? '') === 'commission_only') {
            return (int) $newPlan->price;
        }
        $now = Monarch::now();
        $span = max(1, (int) $sub->current_period_ends_at - (int) $sub->current_period_starts_at);
        $left = max(0, (int) $sub->current_period_ends_at - $now);
        $credit = (int) floor(((int) $old->price) * ($left / $span));
        $charge = (int) $newPlan->price;
        if ($newPlan->billing_period === $old->billing_period) {
            $charge = (int) floor(((int) $newPlan->price) * ($left / $span));
        }
        return max(0, $charge - $credit);
    }

    public static function submitPayment(int $invoiceId, int $merchantId, int $amount, ?string $method, ?string $ref, ?string $proof): int
    {
        $inv = DB::selectOne('SELECT * FROM subscription_invoices WHERE id=? AND merchant_id=?', [$invoiceId, $merchantId]);
        if (!$inv) throw new RuntimeException('not_found');
        if (!in_array($inv->status, ['issued', 'pending_payment', 'overdue'], true)) throw new RuntimeException('invalid_status');
        $now = Monarch::now();
        DB::table('subscription_invoices')->where('id', $inv->id)->update(['status' => 'pending_payment', 'updated_at' => $now]);
        return DB::table('subscription_payments')->insertGetId([
            'invoice_id' => $inv->id, 'merchant_id' => $merchantId, 'amount' => $amount, 'currency' => 'SYP',
            'payment_method' => $method, 'payment_reference' => $ref, 'proof_file' => $proof,
            'status' => 'submitted', 'received_at' => $now, 'created_at' => $now,
        ]);
    }

    public static function confirmPayment(int $paymentId, int $actorId, ?string $notes = null): void
    {
        DB::transaction(function () use ($paymentId, $actorId, $notes) {
            $p = DB::selectOne('SELECT * FROM subscription_payments WHERE id=? FOR UPDATE', [$paymentId]);
            if (!$p) throw new RuntimeException('not_found');
            if ($p->status === 'confirmed') throw new RuntimeException('already_confirmed');
            if ($p->status !== 'submitted') throw new RuntimeException('invalid_status');
            $inv = DB::selectOne('SELECT * FROM subscription_invoices WHERE id=? FOR UPDATE', [$p->invoice_id]);
            if ($inv->status === 'paid') throw new RuntimeException('already_confirmed');
            $now = Monarch::now();
            DB::table('subscription_payments')->where('id', $p->id)->update([
                'status' => 'confirmed', 'confirmed_by' => $actorId, 'confirmed_at' => $now, 'notes' => $notes,
            ]);
            self::settlePaidInvoice($inv, $actorId, $now);
            Monetization::audit($actorId, 'payment', $p->id, 'confirm', ['status' => 'submitted'], ['status' => 'confirmed']);
        });
    }

    /** Admin records a cash/transfer payment without waiting for merchant proof. */
    public static function markInvoicePaid(int $invoiceId, int $actorId, ?string $notes = null): void
    {
        DB::transaction(function () use ($invoiceId, $actorId, $notes) {
            $inv = DB::selectOne('SELECT * FROM subscription_invoices WHERE id=? FOR UPDATE', [$invoiceId]);
            if (!$inv) throw new RuntimeException('not_found');
            if ($inv->status === 'paid') throw new RuntimeException('already_confirmed');
            if (!in_array($inv->status, ['issued', 'pending_payment', 'overdue', 'draft'], true)) throw new RuntimeException('invalid_status');
            $now = Monarch::now();
            DB::table('subscription_payments')->insert([
                'invoice_id' => $inv->id, 'merchant_id' => $inv->merchant_id, 'amount' => $inv->total, 'currency' => 'SYP',
                'payment_method' => 'admin_recorded', 'status' => 'confirmed',
                'received_at' => $now, 'confirmed_by' => $actorId, 'confirmed_at' => $now, 'notes' => $notes, 'created_at' => $now,
            ]);
            self::settlePaidInvoice($inv, $actorId, $now);
            Monetization::audit($actorId, 'invoice', $inv->id, 'mark_paid', ['status' => $inv->status], ['status' => 'paid'], $notes);
        });
    }

    private static function settlePaidInvoice(object $inv, int $actorId, int $now): void
    {
        DB::table('subscription_invoices')->where('id', $inv->id)->update(['status' => 'paid', 'paid_at' => $now, 'updated_at' => $now]);
        if (!$inv->subscription_id) return;
        $s = DB::selectOne('SELECT * FROM merchant_subscriptions WHERE id=?', [$inv->subscription_id]);
        if (!$s) return;
        if (in_array($s->status, ['pending', 'trial', 'grace', 'past_due', 'expired'], true)) {
            if ($inv->kind === 'upgrade' && $s->pending_plan_id) {
                DB::table('merchant_subscriptions')->where('id', $s->id)->update([
                    'plan_id' => $s->pending_plan_id, 'plan_version_id' => $s->pending_plan_version_id,
                    'pending_plan_id' => null, 'pending_plan_version_id' => null, 'updated_at' => $now,
                ]);
            }
            SubscriptionService::activate((int) $s->id, $actorId);
        } elseif ($s->status === 'active' && $inv->kind === 'upgrade' && $s->pending_plan_id) {
            $plan = DB::selectOne('SELECT * FROM subscription_plans WHERE id=?', [$s->pending_plan_id]);
            DB::table('merchant_subscriptions')->where('id', $s->id)->update([
                'plan_id' => $s->pending_plan_id, 'plan_version_id' => $s->pending_plan_version_id,
                'billing_model' => $plan->billing_model, 'pending_plan_id' => null, 'pending_plan_version_id' => null, 'updated_at' => $now,
            ]);
            EntitlementService::snapshotFromVersion((int) $s->merchant_id, (int) $s->id, (int) $s->pending_plan_version_id, $now, (int) $s->current_period_ends_at);
            Monarch::bustCatalog();
        }
    }

    public static function rejectPayment(int $paymentId, int $actorId, string $reason): void
    {
        $p = DB::selectOne('SELECT * FROM subscription_payments WHERE id=?', [$paymentId]);
        if (!$p || $p->status !== 'submitted') throw new RuntimeException('invalid_status');
        DB::table('subscription_payments')->where('id', $p->id)->update(['status' => 'rejected', 'notes' => $reason, 'confirmed_by' => $actorId, 'confirmed_at' => Monarch::now()]);
        Monetization::audit($actorId, 'payment', $p->id, 'reject', ['status' => 'submitted'], ['reason' => $reason]);
    }
}
