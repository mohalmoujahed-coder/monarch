<?php
/** Read-only integrity check against monarch_load. Exit 1 when coupon or money invariants fail. */
require __DIR__ . '/../../backend/vendor/autoload.php';
$app = require __DIR__ . '/../../backend/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

use Illuminate\Support\Facades\DB;

if (DB::connection()->getDatabaseName() !== 'monarch_load') {
    fwrite(STDERR, 'refusing: ' . DB::connection()->getDatabaseName() . "\n");
    exit(1);
}

$offerId = (int) ($argv[1] ?? 0);
$dup = DB::select('SELECT claim_id, COUNT(*) c FROM transactions WHERE claim_id IS NOT NULL GROUP BY claim_id HAVING c>1');
$redeemedWithoutTx = (int) DB::selectOne('SELECT COUNT(*) c FROM claims c LEFT JOIN transactions t ON t.claim_id=c.id WHERE c.status="redeemed" AND t.id IS NULL')->c;
$txWithoutRedeem = (int) DB::selectOne('SELECT COUNT(*) c FROM claims c JOIN transactions t ON t.claim_id=c.id WHERE c.status<>"redeemed"')->c;
$offer = DB::selectOne('SELECT id, max_claims, (SELECT COUNT(*) FROM claims WHERE offer_id=offers.id) sold FROM offers WHERE id=?', [$offerId]);
$over = $offer && $offer->max_claims !== null && (int) $offer->sold > (int) $offer->max_claims;
$loadRedeemed = (int) DB::selectOne('SELECT COUNT(*) c FROM claims WHERE code LIKE "MON-LD______" AND status="redeemed"')->c;
$loadTx = (int) DB::selectOne('SELECT COUNT(*) c FROM transactions t JOIN claims c2 ON c2.id=t.claim_id WHERE c2.code LIKE "MON-LD______"')->c;
$report = [
    'duplicate_transactions' => count($dup),
    'redeemed_without_transaction' => $redeemedWithoutTx,
    'transaction_without_redeemed_claim' => $txWithoutRedeem,
    'offer_id' => $offerId,
    'sold' => $offer ? (int) $offer->sold : null,
    'max_claims' => $offer ? ($offer->max_claims === null ? null : (int) $offer->max_claims) : null,
    'max_claims_exceeded' => (bool) $over,
    'load_redeemed' => $loadRedeemed,
    'load_transactions' => $loadTx,
    'load_redeem_mismatch' => $loadRedeemed !== $loadTx,
];
echo json_encode($report), "\n";
$bad = $report['duplicate_transactions'] || $report['redeemed_without_transaction'] || $report['transaction_without_redeemed_claim'] || $report['max_claims_exceeded'] || $report['load_redeem_mismatch'];
exit($bad ? 1 : 0);
