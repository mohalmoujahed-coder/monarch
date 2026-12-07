# MONARCH backend (Laravel 12 + Sanctum)

The single API and database for the customer app, merchant app and the three web front-ends.

* Setup (dev): [`../docs/RUN_GUIDE.md`](../docs/RUN_GUIDE.md) · Production: [`../docs/DEPLOY_HOSTINGER.md`](../docs/DEPLOY_HOSTINGER.md)
* API reference: [`../docs/API.md`](../docs/API.md) · Backups: [`../docs/BACKUP_RESTORE.md`](../docs/BACKUP_RESTORE.md)

| Path | Contents |
|---|---|
| `app/Http/Controllers/AuthController.php` | login (all portals), OTP, password reset, merchant registration, uploads, geo/category lists |
| `app/Http/Controllers/PublicController.php` | customer API: session, catalogue, claims, favorites, reviews, notifications, tickets, pages, events |
| `app/Http/Controllers/MerchantController.php` | merchant API: overview, offers, branches, coupons + redeem, reports/exports, reviews, tickets, employees, documents, store |
| `app/Http/Controllers/AdminController.php` | admin API: users, merchants, documents, offers, coupons, catalogue, geo, banners, notifications, finance, expenses, support, staff, audit, settings, backups, exports |
| `app/Http/Controllers/SpaController.php` | serves the built web apps (`/`, `/admin`, `/merchant`) |
| `app/Http/Middleware/` | token auth, role/permission checks, merchant scope (store status + employee permissions), security headers (CSP, HSTS) |
| `app/Support/` | `Access` (permissions, presets, sessions), `Passwords` (bcrypt + legacy scrypt upgrade), `Monarch` (helpers, catalogue cache), `Exporter` (xlsx / printable) |
| `app/Services/` | `OtpService` (SMS codes), `PushService` (FCM v1), `BackupService` (PHP SQL dump) |
| `app/Console/Commands/` | `monarch:create-owner`, `monarch:backup`, `monarch:import-legacy`, `monarch:verify-legacy` |
| `database/migrations`, `database/seeders/ReferenceDataSeeder.php` | schema (35 tables) and reference data (geo, categories, sections) |
| `tests/Feature`, `tests/Unit` | PHPUnit (run with `../tests/run-phpunit.sh`) |
