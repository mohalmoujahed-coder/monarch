#!/usr/bin/env bash
# PHPUnit feature tests on the separate TEST database (monarch_test): reset + legacy import, then phpunit.
# Safety: refuses on production, and verifies the database Laravel will really use BEFORE wiping it
# (with `php artisan config:cache` active, environment overrides are ignored and the main database would be used).
set -euo pipefail
cd "$(cd "$(dirname "$0")/.." && pwd)/backend"
grep -q '^APP_ENV=production' .env && { echo "refusing: APP_ENV=production"; exit 1; }
export DB_DATABASE="${TEST_DB:-monarch_test}" APP_ENV=testing
REAL=$(php artisan tinker --execute 'echo DB::connection()->getDatabaseName();' 2>/dev/null | tail -1)
if [ "$REAL" != "$DB_DATABASE" ]; then
  echo "refusing: Laravel would use database '$REAL', not '$DB_DATABASE' (config cached? run: php artisan config:clear)"; exit 1
fi
php artisan migrate:fresh --force >/dev/null
php -d memory_limit=1G artisan monarch:import-legacy ../database/legacy/export --force | tail -1
php -d memory_limit=1G vendor/bin/phpunit "$@"
