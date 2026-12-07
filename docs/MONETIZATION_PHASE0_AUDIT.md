# MONARCH Phase 0 — Four-domain audit

Classified findings for subscriptions, commission, loyalty, and statistical invoice reporting. No production data was modified to produce this report.

Finding classes: **Verified in code** · **Verified in database** · **Inferred** · **Missing**

## 1. Schema and indexes

**Verified in database** (`backend/database/migrations/2026_11_24_000001_create_monarch_core_tables.php` and later files).

Domain tables exist for merchants, branches, offers, claims, transactions, payouts, expenses, banners, audit_log, notification_outbox. Timestamps are BIGINT epoch milliseconds. `transactions.claim_id` is UNIQUE. `transactions.gross` is unsigned BIGINT. `merchants.commission_rate` is DOUBLE.

**Missing:** subscription_*, merchant_entitlements, usage_*, visibility_*, loyalty_* (except none), merchant_invoice_reports, system_outbox, monetization_audit_logs.

## 2. Claim / Redeem boundaries

**Verified in code.**

- Claim: `PublicController::claim` — offer `FOR UPDATE`, no finance, no points.
- Redeem: `MerchantController::redeem` — claim `FOR UPDATE`, CAS on `status='claimed'`, one `transactions` insert. After commit: `audit_log` only.

## 3. Commission formula

**Verified in code:** `(int) round($o->price * $merchants.commission_rate / 100)`.

**Verified in database:** `gross` = offer price at Redeem. `discount` = old_price − price (analytics only).

## 4. Permissions

**Verified in code** (`Access.php`): admin PERMISSIONS, MERCHANT_PERMS (`max_offers` 50, `auto_publish` false), EMPLOYEE_PERMS. `max_offers` of 0 is coerced to 50. Admin offer create bypasses the cap.

## 5. Public catalog

**Verified in code:** `GET /public/bootstrap` → `Monarch::catalogParts`. Customer home/search/categories/vendor/offer all consume this payload. Additional leak surfaces: reviews, claims, banners, favorites, notification offer slugs.

## 6. Queue / outbox

**Verified in code:** `QUEUE_CONNECTION=database`; Hostinger `queue:work --stop-when-empty` every minute. `notification_outbox` is FCM-only.

## 7. Node / SQLite

**Verified in code:** `web/server` still exists. Monetization writes Laravel MySQL only.

## 8. Integration points (to implement)

| Domain | Hook |
|---|---|
| Commission | Inside Redeem TX, `CommissionService::quote` using `offers.price` |
| Loyalty | Same Redeem TX: snapshot + `system_outbox` before COMMIT |
| Visibility | `catalogParts`, claim, reviews, banners |
| Usage | `createOffer` / `createBranch` when `subscription_enforced` |
| Reporting | Optional POST after Redeem 200, separate table |

## 9. Compatibility

Default `merchants.subscription_enforced = 0`. Existing coupon tests must keep passing.

## 10. Deferred

Merchant-paid ads quotas — banners are admin-only. Do not invent `ads.*` limits.

## 11. Rollback

Drop additive monetization tables and nullable `transactions` snapshot columns. Do not touch historical `gross` / `commission` values.
