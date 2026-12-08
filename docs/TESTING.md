# Tests

All suites below were executed during delivery; results are in `FINAL_REPORT_AR.md`. Suites that write data run only
against the **development** (`monarch`) or **test** (`monarch_test`) databases — never production.

| Suite | Command | What it proves |
|---|---|---|
| Original regression (batch 0) | part of `tests/run-api-tests.sh` (`web/tests/batch0.test.mjs`) | the 27 checks of the original platform still pass on the new Laravel backend |
| Phase 4 API suite | part of `tests/run-api-tests.sh` (`tests/api/phase4.test.mjs`) | 105 checks: security headers, OTP flows, coupon life cycle + double-use block, admin coupon control, branches/multi-branch offers, employees & permissions, merchant isolation, documents (private), registration → approval gate, finance & exports, staff roles, content pages, notifications, reviews eligibility, support, backups, account deletion |
| API parity | part of `tests/run-api-tests.sh` (`tests/parity/compare.py`) | 45 endpoints return the same JSON shape as the original Express server (needs the original on :4173, otherwise skipped) |
| Legacy data verification | `php artisan monarch:verify-legacy database/legacy/export` | every row and value of the 22 imported tables equals the original SQLite data |
| PHPUnit (in-process) | `bash tests/run-phpunit.sh` | 8 tests on `monarch_test`: redeem once / 409 on second, no second ledger row, other store cannot see/redeem, forged code, employee permissions, review eligibility, role boundaries, SPA fallback 404s |
| PHPUnit monetization P0–P5 | `cd backend && php artisan test --filter='MonetizationP0Test\|MonetizationEngineTest\|LoyaltyReliabilityTest\|CatalogIntegrityTest\|CatalogCacheTest\|MonetizationRaceTest'` | 57 tests on `monarch_test` InnoDB: اشتراك/حصة/صرف/ولاء/كتالوج/صلاحيات/سباق |
| PHPUnit subscription rollout | `cd backend && php artisan test --filter=SubscriptionRolloutTest` | فرض بوابة، تعيين بلا فرض، فيض حصة، pending، جدولة applyDue، تراجع توافق |
| Browser e2e — dashboards | `python3 tests/e2e/dashboards.py http://127.0.0.1:8000` | 42 checks with Chromium: every admin & merchant page renders without JS errors/5xx, real UI actions (expense + in-app confirm, content page, staff presets, offer with several branches, employee creation, employee sees only allowed areas), customer site loads |
| Browser e2e — customer web | `python3 tests/e2e/customer_web.py http://127.0.0.1:8000` | 7 checks: OTP sign-up (wrong code refused, account created), review without a used coupon shows the eligibility message above the page's CTA bar, no JS errors |
| Flutter core | `cd apps/monarch_core && flutter test` | 5 unit tests (real bootstrap geo rows, Arabic name normalisation, geo tree paths/search, formatting, image URLs) |
| Customer app | `cd apps/customer && flutter test` | 6 widget tests with real API fixtures, Arabic & English, 360×740 phone |
| Merchant app | `cd apps/merchant && flutter test` | 6 widget tests: login (wrong/right password), owner tabs, cashier sees only Scan/More, scanner manual entry → redeem → second use rejected, pending store gate, every page at 360×740 in ar/en without overflow |
| Merchant app — live | `flutter test test/live_api_test.dart --dart-define=MONARCH_API=http://127.0.0.1:8000` | the real Dart client against the running server (4 tests) |
| Production smoke (fresh install) | `python3 tests/smoke/production_smoke.py <URL>` | 24 checks on an empty production install: web apps served, `/.env` 404, no demo data, OTP code never exposed, owner login, store registration → approval → branch → offer → approval → claim → redeem → second scan 409 → admin sees it → backup |
| Static checks | `flutter analyze` (3 packages), `php -l` on all PHP, `node tools/jsxcheck.mjs $(find web/src -name "*.jsx")` / `vite build` | no analyzer issues, no syntax errors |

`tests/run-api-tests.sh` **resets the development database** (migrate:fresh + legacy import) before running, because
the suites create coupons, users and employees. Run it again with a 60-second pause in between, otherwise the per-IP
rate limits from the previous run are still active. The e2e scripts also add data (one expense, one employee, one
customer per run).

Not automated here: real iPhone/iOS build (needs a Mac), real camera scanning on a device (the scanner logic and manual
entry are tested; the camera plugin needs hardware), real SMS delivery and real Firebase push (need the owner's accounts).
