# Run MONARCH locally (development)

Requirements: PHP 8.2+ (8.4 tested) with `pdo_mysql mbstring xml zip gd intl bcmath curl fileinfo`, Composer 2,
MariaDB 10.6+/MySQL 8, Node 20+, and for the apps Flutter 3.35+ with the Android SDK (Xcode on a Mac for iOS).

## 1. Database

```sql
CREATE DATABASE monarch       CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;  -- development
CREATE DATABASE monarch_test  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;  -- automated tests only
CREATE USER 'monarch'@'localhost' IDENTIFIED BY 'dev-local-only';
GRANT ALL ON monarch.* TO 'monarch'@'localhost';
GRANT ALL ON monarch_test.* TO 'monarch'@'localhost';
```

## 2. Backend

```bash
cd backend
composer install
cp .env.example .env            # then for DEV change: APP_ENV=local, APP_DEBUG=true, APP_URL=http://127.0.0.1:8000,
                                # DB_* = the dev database, MONARCH_OTP_DRIVER=log, MONARCH_OTP_EXPOSE_DEV=true
php artisan key:generate
php artisan migrate --force
```

Choose ONE data set:

* **Demo / legacy data** (all merchants, offers, coupons and users of the original platform):
  `php -d memory_limit=1G artisan monarch:import-legacy ../database/legacy/export --force`
  then `php artisan monarch:verify-legacy ../database/legacy/export` (must print "all rows and values identical").
* **Empty production-like data**: `php artisan db:seed --class=ReferenceDataSeeder --force` (geography, categories,
  sections) and `php artisan monarch:create-owner` (reads `MONARCH_OWNER_*` from `.env`).

Start: `php artisan serve --host=0.0.0.0 --port=8000 --no-reload`

## 3. Web front-ends

```bash
cd web && npm ci
bash scripts/deploy-to-laravel.sh      # builds customer + admin + merchant and copies them into backend/public
```

Open `http://127.0.0.1:8000/` (customer), `/admin`, `/merchant`.
For hot-reload development: `MONARCH_API=http://127.0.0.1:8000 npm run dev` (Vite proxies `/api`).

Demo accounts (legacy data only): owner `owner@monarch.app` / `Monarch@2026`, ops admin `ops@monarch.app` / `Admin@2026`,
merchants `<slug>@merchant.monarch.app` / `Merchant@2026` (e.g. `yasmin@…`). Customers sign in with OTP; with
`MONARCH_OTP_EXPOSE_DEV=true` the code is shown on screen ("DEV: 123456"). **Never use these in production.**

## 4. Mobile apps

```bash
cd apps/customer   # or apps/merchant
flutter pub get
flutter run --dart-define=MONARCH_API=http://10.0.2.2:8000     # Android emulator → host machine
# real phone over USB: forward the phone's port 8000 to your computer, then use localhost
adb reverse tcp:8000 tcp:8000 && flutter run --dart-define=MONARCH_API=http://127.0.0.1:8000
```

Debug/profile Android builds allow HTTP only to `10.0.2.2`, `localhost` and `127.0.0.1`. Release builds refuse
all HTTP and pin `monarch.domains` to Let's Encrypt ISRG Root X1/X2. The Dart client also drops any request or
image URL whose host is not `MONARCH_API`. Production must be `https://`. See [MOBILE_APPS.md](MOBILE_APPS.md).

## 5. Tests

See [TESTING.md](TESTING.md). Quick: `BASE=http://127.0.0.1:8000 bash tests/run-api-tests.sh` (resets the DEV database!).
