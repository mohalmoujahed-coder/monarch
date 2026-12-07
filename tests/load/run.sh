#!/usr/bin/env bash
# Isolated load run. Refuses to touch the development database name "monarch".
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
BACKEND="$ROOT/backend"
OUT="$ROOT/tests/load/results"
mkdir -p "$OUT"
MYSQL="${MYSQL_BIN:-/Applications/XAMPP/xamppfiles/bin/mysql}"
DUMP="${MYSQLDUMP_BIN:-/Applications/XAMPP/xamppfiles/bin/mysqldump}"
[ -x "$MYSQL" ] || MYSQL="mysql"
[ -x "$DUMP" ] || DUMP="mysqldump"

echo "copy monarch -> monarch_load"
"$MYSQL" -u root -e "DROP DATABASE IF EXISTS monarch_load; CREATE DATABASE monarch_load CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
"$DUMP" -u root --single-transaction monarch | "$MYSQL" -u root monarch_load
"$MYSQL" -u root -e "GRANT ALL PRIVILEGES ON monarch_load.* TO 'monarch'@'localhost'; GRANT ALL PRIVILEGES ON monarch_load.* TO 'monarch'@'127.0.0.1'; FLUSH PRIVILEGES;" || true

echo "prepare fixtures"
(cd "$BACKEND" && DB_DATABASE=monarch_load php "$ROOT/tests/load/prepare.php")
OFFER_ID="$(php -r 'echo json_decode(file_get_contents($argv[1]))->offer_id;' "$ROOT/tests/load/fixtures.json")"

PORT=8011
BASE="http://127.0.0.1:$PORT"
cd "$BACKEND"
DB_DATABASE=monarch_load MONARCH_RATE_API=1000000 MONARCH_RATE_CLAIMS=1000000 MONARCH_RATE_SCAN=1000000 \
  php artisan serve --host=127.0.0.1 --port="$PORT" --no-reload >"$OUT/server.log" 2>&1 &
SERVER_PID=$!
cleanup() { kill "$SERVER_PID" 2>/dev/null || true; wait "$SERVER_PID" 2>/dev/null || true; }
trap cleanup EXIT
for _ in 1 2 3 4 5 6 7 8 9 10; do
  curl -sf "$BASE/up" >/dev/null && break
  sleep 0.5
done
curl -sf "$BASE/up" >/dev/null

dbstat() {
  "$MYSQL" -u root -N -e "SHOW GLOBAL STATUS WHERE Variable_name IN ('Threads_connected','Max_used_connections','Innodb_row_lock_waits','Innodb_row_lock_time');" >"$1"
}

OFFSET=0
for LEVEL in 50 100 250 500; do
  echo "bootstrap $LEVEL"
  dbstat "$OUT/db-before-bootstrap-$LEVEL.txt"
  k6 run --quiet --summary-export "$OUT/bootstrap-$LEVEL.json" \
    -e BASE="$BASE" -e FIXTURES="$ROOT/tests/load/fixtures.json" -e SCENARIO=bootstrap -e VUS="$LEVEL" \
    "$ROOT/tests/load/monarch.js"
  dbstat "$OUT/db-after-bootstrap-$LEVEL.txt"
  ps -o rss=,pcpu= -p "$SERVER_PID" >"$OUT/ps-bootstrap-$LEVEL.txt" || true

  echo "claim $LEVEL offset $OFFSET"
  dbstat "$OUT/db-before-claim-$LEVEL.txt"
  k6 run --quiet --summary-export "$OUT/claim-$LEVEL.json" \
    -e BASE="$BASE" -e FIXTURES="$ROOT/tests/load/fixtures.json" -e SCENARIO=claim -e VUS="$LEVEL" -e OFFSET="$OFFSET" \
    "$ROOT/tests/load/monarch.js"
  dbstat "$OUT/db-after-claim-$LEVEL.txt"
  (cd "$BACKEND" && DB_DATABASE=monarch_load php "$ROOT/tests/load/integrity.php" "$OFFER_ID") | tee "$OUT/integrity-claim-$LEVEL.json"

  echo "redeem $LEVEL offset $OFFSET"
  dbstat "$OUT/db-before-redeem-$LEVEL.txt"
  k6 run --quiet --summary-export "$OUT/redeem-$LEVEL.json" \
    -e BASE="$BASE" -e FIXTURES="$ROOT/tests/load/fixtures.json" -e SCENARIO=redeem -e VUS="$LEVEL" -e OFFSET="$OFFSET" \
    "$ROOT/tests/load/monarch.js"
  dbstat "$OUT/db-after-redeem-$LEVEL.txt"
  (cd "$BACKEND" && DB_DATABASE=monarch_load php "$ROOT/tests/load/integrity.php" "$OFFER_ID") | tee "$OUT/integrity-redeem-$LEVEL.json"
  ps -o rss=,pcpu= -p "$SERVER_PID" >"$OUT/ps-redeem-$LEVEL.txt" || true
  OFFSET=$((OFFSET + LEVEL))
done

echo "recovery: stop and start the HTTP process"
kill "$SERVER_PID" || true
wait "$SERVER_PID" 2>/dev/null || true
set +e
curl -sf -m 2 "$BASE/up" >/dev/null
DOWN=$?
set -e
DB_DATABASE=monarch_load MONARCH_RATE_API=1000000 MONARCH_RATE_CLAIMS=1000000 MONARCH_RATE_SCAN=1000000 \
  php artisan serve --host=127.0.0.1 --port="$PORT" --no-reload >"$OUT/server-restart.log" 2>&1 &
SERVER_PID=$!
for _ in 1 2 3 4 5 6 7 8 9 10; do
  curl -sf "$BASE/up" >/dev/null && break
  sleep 0.5
done
curl -sf "$BASE/up" >/dev/null
echo "down_during_kill=$DOWN" | tee "$OUT/recovery.txt"
(cd "$BACKEND" && DB_DATABASE=monarch_load php "$ROOT/tests/load/integrity.php" "$OFFER_ID") | tee "$OUT/integrity-after-restart.json"

echo "queue worker stop and resume"
(cd "$BACKEND" && DB_DATABASE=monarch_load php -r '
require "vendor/autoload.php";
$app = require "bootstrap/app.php";
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
if (DB::connection()->getDatabaseName() !== "monarch_load") exit(1);
$id = DB::table("notifications")->insertGetId(["title_ar"=>"حمل","body_ar"=>"اختبار","target_type"=>"user","target_value"=>"1","recipients"=>1,"created_at"=>App\Support\Monarch::now()]);
App\Jobs\DispatchFcmNotification::dispatch($id, [1]);
echo $id, "\n";
') | tee "$OUT/queue-notification-id.txt"
(cd "$BACKEND" && DB_DATABASE=monarch_load php artisan queue:work --stop-when-empty --max-time=20 --tries=1 >"$OUT/queue-worker.log" 2>&1) || true
JOBS="$(cd "$BACKEND" && DB_DATABASE=monarch_load php -r 'require "vendor/autoload.php"; $app=require "bootstrap/app.php"; $app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap(); echo DB::table("jobs")->count();')"
echo "jobs_left=$JOBS" | tee -a "$OUT/recovery.txt"
echo "done"
