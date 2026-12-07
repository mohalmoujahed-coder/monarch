# MONARCH — The Ultimate Offers Experience

A connected offers / coupons platform for Syria. **One Laravel API and one MySQL database** serve all clients:

| Part | Folder | Technology | Who uses it |
|---|---|---|---|
| Backend API + web hosting | `backend/` | Laravel 12, Sanctum, MySQL/MariaDB | everything below |
| Customer web app (`/`) | `web/` → built into `backend/public` | React 18 + Vite | customers (browser) |
| Super Admin dashboard (`/admin`) | `web/src/dash/admin` | React | owner + admin staff |
| Merchant dashboard (`/merchant`) | `web/src/dash/merchant` | React | stores + employees |
| Customer mobile app | `apps/customer` | Flutter (Android + iOS) | customers |
| Merchant mobile app "MONARCH Partner" | `apps/merchant` | Flutter (Android + iOS) | stores + employees (QR scanner) |
| Shared Flutter package | `apps/monarch_core` | Dart | both apps (API client, theme, i18n, geo) |
| Legacy data import | `database/legacy/` | JSON export of the original SQLite DB | one-time migration |
| Tests | `tests/`, `backend/tests`, `apps/*/test` | Node, PHPUnit, Playwright, flutter_test | QA |

```
customer app ─┐
merchant app ─┤── HTTPS /api ──► Laravel ──► MySQL (single source of truth)
web (3 SPAs) ─┘
```

A coupon claimed in the customer app is the same row the merchant scans and the admin sees; the QR only carries
the code — the **server** validates it and marks it used atomically (a second scan returns `409 already_redeemed`).

## Documentation

| Guide | Contents |
|---|---|
| [`docs/RUN_GUIDE.md`](docs/RUN_GUIDE.md) | run everything locally (dev) |
| [`docs/DEPLOY_HOSTINGER.md`](docs/DEPLOY_HOSTINGER.md) | production deployment on Hostinger (or any PHP host) |
| [`docs/MOBILE_APPS.md`](docs/MOBILE_APPS.md) | build/sign the Android & iOS apps, Firebase push, store release |
| [`docs/API.md`](docs/API.md) | REST API reference |
| [`docs/BACKUP_RESTORE.md`](docs/BACKUP_RESTORE.md) | automatic backups and tested restore procedure |
| [`docs/TESTING.md`](docs/TESTING.md) | every test suite and how to run it |
| [`docs/OWNER_INPUTS.md`](docs/OWNER_INPUTS.md) | what the owner must still provide / decide |
| [`FINAL_REPORT_AR.md`](FINAL_REPORT_AR.md) | final delivery report (Arabic) |

## Security notes

* Never commit or ship `backend/.env`, keystores (`*.jks`, `key.properties`), Firebase service-account JSON files.
* The production database is separate from development/test databases; demo data is **not** loaded in production
  (`migrate` + `ReferenceDataSeeder` + `monarch:create-owner` only).
* Fonts: IBM Plex Sans Arabic and Playfair Display — SIL Open Font License (`apps/monarch_core/assets/fonts/OFL-*.txt`).
