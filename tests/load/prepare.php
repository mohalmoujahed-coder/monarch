<?php
/**
 * Builds load-test accounts on the isolated monarch_load database only.
 * Run: DB_DATABASE=monarch_load php tests/load/prepare.php
 */
use App\Models\User;
use App\Support\Monarch;
use Illuminate\Support\Facades\DB;

require __DIR__ . '/../../backend/vendor/autoload.php';
$app = require __DIR__ . '/../../backend/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();

if (DB::connection()->getDatabaseName() !== 'monarch_load') {
    fwrite(STDERR, 'refusing: connected to ' . DB::connection()->getDatabaseName() . "\n");
    exit(1);
}

$merchant = DB::table('users')->where('email', 'yasmin@merchant.monarch.app')->first();
$offer = DB::table('offers')->where('merchant_id', $merchant->merchant_id)->where('status', 'active')->orderBy('id')->first();
if (!$merchant || !$offer) {
    fwrite(STDERR, "missing yasmin merchant or active offer\n");
    exit(1);
}
$sold = (int) DB::table('claims')->where('offer_id', $offer->id)->count();
DB::table('offers')->where('id', $offer->id)->update(['max_claims' => $sold + 2500]);

$now = Monarch::now();
$makeUsers = function (string $prefix, int $n) use ($now): array {
    $ids = [];
    foreach (array_chunk(range(0, $n - 1), 200) as $chunk) {
        $rows = [];
        foreach ($chunk as $i) {
            $claiming = $prefix === 'loadc';
            $rows[] = [
                'role' => 'customer', 'name' => $prefix . $i, 'email' => null,
                'phone' => $claiming ? ('lc' . str_pad((string) $i, 7, '0', STR_PAD_LEFT)) : null,
                'age' => $claiming ? 30 : null, 'gender' => $claiming ? 'male' : null, 'phone_verified_at' => $claiming ? $now : null,
                'password_hash' => null,
                'status' => 'active', 'is_owner' => 0, 'permissions' => '[]', 'device_id' => $prefix . $i, 'lang' => 'ar',
                'created_at' => $now, 'last_seen_at' => $now,
            ];
        }
        DB::table('users')->insert($rows);
    }
    return DB::table('users')->where('device_id', 'like', $prefix . '%')->orderBy('id')->pluck('id')->all();
};

fwrite(STDERR, "creating users\n");
$claimIds = $makeUsers('loadc', 900);
$redeemIds = $makeUsers('loadr', 900);

$tokens = [];
foreach ($claimIds as $i => $id) {
    $tokens[] = User::query()->find($id)->createToken('load', ['*'])->plainTextToken;
    if ($i % 100 === 0) fwrite(STDERR, "tokens $i\n");
}
$merchantToken = User::query()->find($merchant->id)->createToken('load-merchant', ['*'])->plainTextToken;

$codes = [];
foreach (array_chunk($redeemIds, 200) as $chunkIndex => $chunk) {
    $rows = [];
    foreach ($chunk as $n => $uid) {
        $seq = $chunkIndex * 200 + $n;
        $code = sprintf('MON-LD%06d', $seq);
        $codes[] = $code;
        $rows[] = [
            'code' => $code, 'offer_id' => $offer->id, 'user_id' => $uid, 'merchant_id' => $merchant->merchant_id,
            'status' => 'claimed', 'created_at' => $now,
        ];
    }
    DB::table('claims')->insert($rows);
}

$branchId = (int) DB::table('branches')->where('merchant_id', $merchant->merchant_id)->where('active', 1)->orderBy('id')->value('id');
$out = [
    'offer' => $offer->slug,
    'offer_id' => (int) $offer->id,
    'branch_id' => $branchId,
    'merchant' => $merchantToken,
    'customers' => $tokens,
    'codes' => $codes,
];
file_put_contents(__DIR__ . '/fixtures.json', json_encode($out));
echo 'prepared offer=' . $offer->slug . ' customers=' . count($tokens) . ' codes=' . count($codes) . "\n";
