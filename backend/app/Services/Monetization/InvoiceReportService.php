<?php
namespace App\Services\Monetization;

use App\Support\Monarch;
use Illuminate\Support\Facades\DB;
use RuntimeException;

/** Statistical only. Never read by commission or loyalty engines. */
final class InvoiceReportService
{
    public static function upsert(int $merchantId, int $claimId, int $amount, int $actorId, ?string $reason = null): int
    {
        $tx = DB::selectOne('SELECT * FROM transactions WHERE claim_id=?', [$claimId]);
        if (!$tx || (int) $tx->merchant_id !== $merchantId) throw new RuntimeException('not_found');
        $now = Monarch::now();
        $ex = DB::selectOne('SELECT * FROM merchant_invoice_reports WHERE claim_id=?', [$claimId]);
        if (!$ex) {
            return DB::table('merchant_invoice_reports')->insertGetId([
                'merchant_id' => $merchantId, 'user_id' => $tx->user_id, 'claim_id' => $claimId,
                'transaction_id' => $tx->id, 'invoice_amount' => $amount, 'entered_by' => $actorId,
                'entered_at' => $now, 'correction_history' => json_encode([]),
            ]);
        }
        $hist = json_decode($ex->correction_history ?: '[]', true) ?: [];
        $hist[] = ['previous' => $ex->invoice_amount, 'new' => $amount, 'actor' => $actorId, 'at' => $now, 'reason' => $reason];
        DB::table('merchant_invoice_reports')->where('id', $ex->id)->update([
            'invoice_amount' => $amount, 'updated_at' => $now, 'correction_history' => json_encode($hist, JSON_UNESCAPED_UNICODE),
        ]);
        return (int) $ex->id;
    }

    public static function summary(int $merchantId): array
    {
        $rows = DB::select('SELECT invoice_amount, entered_at FROM merchant_invoice_reports WHERE merchant_id=?', [$merchantId]);
        $n = count($rows);
        $sum = 0;
        foreach ($rows as $r) $sum += (int) $r->invoice_amount;
        $redeems = (int) DB::table('transactions')->where('merchant_id', $merchantId)->count();
        return [
            'label' => 'merchant_reported_sales',
            'disclaimer' => 'Merchant-reported sales — not independently verified accounting records.',
            'total' => $sum,
            'count' => $n,
            'average' => $n ? (int) floor($sum / $n) : 0,
            'redemptions' => $redeems,
            'coverage' => $redeems ? round(100 * $n / $redeems, 1) : 0,
            'missing' => max(0, $redeems - $n),
        ];
    }
}
