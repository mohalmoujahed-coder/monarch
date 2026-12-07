#!/usr/bin/env bash
# Resets the DEV database to the imported legacy snapshot, then runs every API test suite against a running backend.
# NEVER point this at production: it wipes the database (refuses when APP_ENV=production).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; BASE="${BASE:-http://127.0.0.1:8000}"
cd "$ROOT/backend"
grep -q '^APP_ENV=production' .env && { echo "refusing: APP_ENV=production"; exit 1; }
[ -f bootstrap/cache/config.php ] && grep -q "'env' => 'production'" bootstrap/cache/config.php && { echo "refusing: cached production config"; exit 1; }
php artisan migrate:fresh --force >/dev/null
php -d memory_limit=1G artisan monarch:import-legacy ../database/legacy/export --force | tail -1
php artisan cache:clear >/dev/null
cd "$ROOT"
echo "== original regression suite (batch 0) =="; BASE="$BASE" node web/tests/batch0.test.mjs | tail -1
echo "== phase 4 suite =="; BASE="$BASE" node tests/api/phase4.test.mjs | tail -1
echo "== API parity vs original (optional: needs the original server on :4173) =="
curl -sf -o /dev/null http://127.0.0.1:4173/api/public/bootstrap && python3 tests/parity/compare.py http://127.0.0.1:4173 "$BASE" | tail -1 || echo "skipped (original server not running)"
