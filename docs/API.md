# MONARCH REST API

Base URL: `https://<your-domain>/api` — JSON in, JSON out, UTF-8. All clients (customer web/app, merchant
dashboard/app, admin dashboard) use this same API and database.

## Conventions
* **Auth:** `Authorization: Bearer <token>` (Laravel Sanctum personal access tokens). Token lifetime: customers 180
  days, merchants 14 days, admins 2 days. `POST /api/auth/logout` revokes the current token.
* **Timestamps:** milliseconds since epoch (UTC). Reports group days in Damascus time (UTC+3).
* **Money:** integers in Syrian pounds (no decimals).
* **Errors:** HTTP status + `{"error": "<code>"}`; clients translate the code. Common codes:

| HTTP | `error` | meaning |
|---|---|---|
| 400 | `invalid`, `invalid_file`, `locality_invalid`, `weak_password`, `confirm_required` | missing / invalid input |
| 400 | `otp_required`, `otp_invalid`, `otp_expired` | phone verification needed / wrong or expired code |
| 401 | `unauthorized`, `invalid_credentials`, `wrong_password` | no / bad token, wrong password |
| 403 | `forbidden`, `no_permission`, `owner_only` | role or permission missing (employee / owner-only action) |
| 403 | `store_pending`, `store_rejected`, `store_suspended` | merchant store not active (only profile & documents allowed while pending) |
| 403 | `account_disabled` | employee or user disabled |
| 403 | `not_eligible` | review without a redeemed coupon at that store |
| 403 | `registration_closed` | merchant self-registration turned off by the admin |
| 404 | `not_found` | unknown record — also returned for another store's coupon (no data leak) |
| 409 | `already_redeemed`, `invalid_status`, `expired`, `wrong_branch` | coupon cannot be used |
| 409 | `sold_out`, `exists`, `offer_limit`, `in_use`, `has_transactions`, `has_merchants` | conflicts (e.g. deleting a record still in use) |
| 502 | `sms_failed` | the SMS gateway did not accept the OTP message |
| 413 | `file_too_large` | upload above `MONARCH_UPLOAD_MAX_MB` |
| 429 | `too_many`, `too_soon`, `too_many_attempts`, `otp_locked` | rate limit / OTP throttling |

* **Rate limits** (per IP per minute, configurable): api 240, auth 30, otp 5, claims 30, scan 120, uploads 30.
  OTP also: 1 code / 60 s and 5 / hour per phone, 20 / hour per IP; 5 wrong attempts lock the code.
  Repeated wrong passwords for one identifier → 429 lockout.

## Key flows

### Customer
```http
POST /api/public/session            {"device":"<random id>"}            → {"token": "...", "user": {...}}  (anonymous account)
GET  /api/public/bootstrap                                               → catalogue: geo, categories, sections, merchants, offers, banners
POST /api/auth/otp/request          {"phone":"+9639…","purpose":"verify|login|reset|delete"}
POST /api/auth/otp/verify           {"phone":"…","purpose":"…","code":"123456"}  → {"otp_token":"…"}
POST /api/public/register           {"name","phone","email?","password","otp_token"}  (upgrades the device account)
POST /api/public/login              {"identifier","password"}   |  POST /api/public/login-otp {"phone","otp_token"}
POST /api/public/claims             {"offer": <id>}                      → {"code":"MON-XXXX-XXXX", ...}  (409 sold_out)
GET  /api/public/claims/{code}                                           → coupon status (claimed / redeemed / expired / cancelled)
POST /api/public/reviews            {"vendor","rating":1-5,"text"}       (403 not_eligible, 429 one per day per store)
```

### Merchant — scanning a coupon
```http
GET  /api/merchant/claims/MON-XXXX-XXXX     → coupon + offer details (404 if it belongs to another store)
POST /api/merchant/redeem  {"code":"MON-XXXX-XXXX","branch_id":1?}
     200 {"ok":true,"gross":52500,"discount":22500,"commission":4200,...}
     409 {"error":"already_redeemed"}   ← second scan; the update is atomic, so two simultaneous scans cannot both succeed
```
The QR code only contains the coupon code; the app never decides validity itself.

### Merchant store status gate
A store that is not `active` gets `403 store_<status>` on every merchant endpoint except `GET /me`, `GET|PATCH /store`
and `/documents*` (so a pending store can complete its profile and upload documents).

### Employee permissions (granted by the store owner)
`redeem, claims.view, offers.manage, branches.manage, reports.view, reviews.reply, support, store.edit`.
Owner-only: employees, documents. Admin store-level limits (`create_offers, auto_publish, max_offers,
manage_branches, export_reports`) apply on top.

### Admin permissions
`dashboard.view, users.view, users.manage, merchants.view, merchants.manage, offers.view, offers.manage, offers.approve,
categories.manage, geo.manage, ads.manage, finance.view, finance.manage, notifications.send, support.manage,
staff.manage, audit.view, settings.manage, backup.manage`. The owner (super admin) has all of them and cannot be
edited or deleted by other admins; an admin can never grant a permission they do not hold. Ready-made presets:
`GET /api/admin/staff → presets`.

### Exports
`GET /api/merchant/export/{offers|ledger|daily|weekly|monthly}.{xlsx|pdf}?lang=ar|en` and
`GET /api/admin/export/{users|merchants|offers|transactions|daily|monthly|expenses|profit}.{xlsx|pdf}`.
`xlsx` = real Excel workbook (RTL sheet in Arabic); `pdf` = printable report page (opens the print dialog → Save as PDF).

## All endpoints
<!-- ENDPOINTS -->
<!-- generated by tools/gen_api_doc.py — do not edit by hand -->

### Authentication & OTP (8)

| Method | Path | Access | Handler |
|---|---|---|---|
| POST | `/api/auth/login` | limit `auth` | Auth@login |
| POST | `/api/auth/logout` | public / token optional | Auth@logout |
| GET | `/api/auth/me` | public / token optional | Auth@me |
| POST | `/api/auth/otp/request` | limit `auth` | Auth@otpRequest |
| POST | `/api/auth/otp/verify` | limit `auth` | Auth@otpVerify |
| POST | `/api/auth/password` | public / token optional | Auth@password |
| POST | `/api/auth/password/reset` | limit `auth` | Auth@passwordReset |
| POST | `/api/auth/register-merchant` | limit `auth` | Auth@registerMerchant |

### Customer (public) (19)

| Method | Path | Access | Handler |
|---|---|---|---|
| GET | `/api/public/bootstrap` | public / token optional | Public@bootstrap |
| POST | `/api/public/claims` | limit `claims` | Public@claim |
| GET | `/api/public/claims/{code}` | public / token optional | Public@claimShow |
| POST | `/api/public/events` | public / token optional | Public@events |
| POST | `/api/public/favorites` | public / token optional | Public@favorites |
| POST | `/api/public/login` | limit `auth` | Public@login |
| POST | `/api/public/login-otp` | limit `auth` | Public@loginOtp |
| DELETE | `/api/public/me` | public / token optional | Public@deleteMe |
| GET | `/api/public/me` | public / token optional | Public@me |
| PATCH | `/api/public/me` | public / token optional | Public@updateMe |
| GET | `/api/public/notifications` | public / token optional | Public@notifications |
| POST | `/api/public/notifications/read` | public / token optional | Public@notificationsRead |
| GET | `/api/public/pages/{key}` | public / token optional | closure |
| POST | `/api/public/register` | limit `auth` | Public@register |
| POST | `/api/public/reviews` | public / token optional | Public@review |
| GET | `/api/public/reviews/{vendor}` | public / token optional | Public@reviews |
| POST | `/api/public/session` | limit `auth` | Public@session |
| GET | `/api/public/tickets` | public / token optional | Public@tickets |
| POST | `/api/public/tickets` | public / token optional | Public@ticket |

### Shared (5)

| Method | Path | Access | Handler |
|---|---|---|---|
| GET | `/api/catalog/categories` | public / token optional | Auth@categories |
| POST | `/api/device-tokens` | public / token optional | Public@deviceToken |
| GET | `/api/geo/all` | public / token optional | Auth@geoAll |
| GET | `/api/geo/search` | public / token optional | Auth@geoSearch |
| POST | `/api/upload` | role: super_admin / admin / merchant, limit `uploads` | Auth@upload |

### Merchant (owner & employees) (33)

| Method | Path | Access | Handler |
|---|---|---|---|
| GET | `/api/merchant/branches` | role: merchant | Merchant@branches |
| POST | `/api/merchant/branches` | role: merchant | Merchant@createBranch |
| DELETE | `/api/merchant/branches/{id}` | role: merchant | Merchant@deleteBranch |
| PATCH | `/api/merchant/branches/{id}` | role: merchant | Merchant@updateBranch |
| GET | `/api/merchant/claims` | role: merchant | Merchant@claims |
| GET | `/api/merchant/claims/{code}` | role: merchant, limit `scan` | Merchant@claimLookup |
| GET | `/api/merchant/documents` | role: merchant | Merchant@documents |
| POST | `/api/merchant/documents` | role: merchant | Merchant@uploadDocument |
| DELETE | `/api/merchant/documents/{id}` | role: merchant | Merchant@deleteDocument |
| GET | `/api/merchant/documents/{id}/file` | role: merchant | Merchant@documentFile |
| GET | `/api/merchant/employees` | role: merchant | Merchant@employees |
| POST | `/api/merchant/employees` | role: merchant | Merchant@createEmployee |
| DELETE | `/api/merchant/employees/{id}` | role: merchant | Merchant@deleteEmployee |
| PATCH | `/api/merchant/employees/{id}` | role: merchant | Merchant@updateEmployee |
| GET | `/api/merchant/export/{kind}.{fmt}` | role: merchant | Merchant@export |
| GET | `/api/merchant/ledger` | role: merchant | Merchant@ledger |
| GET | `/api/merchant/me` | role: merchant | Merchant@me |
| GET | `/api/merchant/offers` | role: merchant | Merchant@offers |
| POST | `/api/merchant/offers` | role: merchant | Merchant@createOffer |
| DELETE | `/api/merchant/offers/{id}` | role: merchant | Merchant@deleteOffer |
| PATCH | `/api/merchant/offers/{id}` | role: merchant | Merchant@updateOffer |
| GET | `/api/merchant/overview` | role: merchant | Merchant@overview |
| POST | `/api/merchant/redeem` | role: merchant, limit `scan` | Merchant@redeem |
| GET | `/api/merchant/reports` | role: merchant | Merchant@reports |
| GET | `/api/merchant/reviews` | role: merchant | Merchant@reviews |
| POST | `/api/merchant/reviews/{id}/reply` | role: merchant | Merchant@replyReview |
| GET | `/api/merchant/store` | role: merchant | Merchant@store |
| PATCH | `/api/merchant/store` | role: merchant | Merchant@updateStore |
| GET | `/api/merchant/tickets` | role: merchant | Merchant@tickets |
| POST | `/api/merchant/tickets` | role: merchant | Merchant@createTicket |
| GET | `/api/merchant/tickets/{id}` | role: merchant | Merchant@ticket |
| PATCH | `/api/merchant/tickets/{id}` | role: merchant | Merchant@updateTicket |
| POST | `/api/merchant/tickets/{id}/messages` | role: merchant | Merchant@ticketMessage |

### Super Admin / staff (62)

| Method | Path | Access | Handler |
|---|---|---|---|
| GET | `/api/admin/audit` | role: super_admin / admin, perm `audit.view` | Admin@audit |
| GET | `/api/admin/backups` | role: super_admin / admin, perm `backup.manage` | Admin@backups |
| POST | `/api/admin/backups` | role: super_admin / admin, perm `backup.manage` | Admin@createBackup |
| GET | `/api/admin/backups/{file}` | role: super_admin / admin, perm `backup.manage` | Admin@downloadBackup |
| GET | `/api/admin/banners` | role: super_admin / admin, perm `ads.manage` | Admin@banners |
| POST | `/api/admin/banners` | role: super_admin / admin, perm `ads.manage` | Admin@createBanner |
| DELETE | `/api/admin/banners/{id}` | role: super_admin / admin, perm `ads.manage` | Admin@deleteBanner |
| PATCH | `/api/admin/banners/{id}` | role: super_admin / admin, perm `ads.manage` | Admin@updateBanner |
| GET | `/api/admin/categories` | role: super_admin / admin, perm `offers.view` | Admin@categories |
| POST | `/api/admin/categories` | role: super_admin / admin, perm `categories.manage` | Admin@createCategory |
| DELETE | `/api/admin/categories/{id}` | role: super_admin / admin, perm `categories.manage` | Admin@deleteCategory |
| PATCH | `/api/admin/categories/{id}` | role: super_admin / admin, perm `categories.manage` | Admin@updateCategory |
| GET | `/api/admin/claims` | role: super_admin / admin, perm `offers.view` | Admin@claims |
| PATCH | `/api/admin/claims/{id}` | role: super_admin / admin, perm `offers.manage` | Admin@cancelClaim |
| GET | `/api/admin/documents` | role: super_admin / admin, perm `merchants.view` | Admin@documents |
| PATCH | `/api/admin/documents/{id}` | role: super_admin / admin, perm `merchants.manage` | Admin@updateDocument |
| GET | `/api/admin/documents/{id}/file` | role: super_admin / admin, perm `merchants.view` | Admin@documentFile |
| GET | `/api/admin/export/{kind}.{fmt}` | role: super_admin / admin | Admin@export |
| GET | `/api/admin/finance` | role: super_admin / admin, perm `finance.view` | Admin@finance |
| GET | `/api/admin/finance/expenses` | role: super_admin / admin, perm `finance.view` | Admin@expenses |
| POST | `/api/admin/finance/expenses` | role: super_admin / admin, perm `finance.manage` | Admin@createExpense |
| DELETE | `/api/admin/finance/expenses/{id}` | role: super_admin / admin, perm `finance.manage` | Admin@deleteExpense |
| GET | `/api/admin/finance/ledger` | role: super_admin / admin, perm `finance.view` | Admin@ledger |
| POST | `/api/admin/finance/payouts` | role: super_admin / admin, perm `finance.manage` | Admin@payout |
| GET | `/api/admin/finance/profit` | role: super_admin / admin, perm `finance.view` | Admin@profit |
| GET | `/api/admin/geo` | role: super_admin / admin, perm `dashboard.view` | Admin@geo |
| POST | `/api/admin/geo` | role: super_admin / admin, perm `geo.manage` | Admin@createGeo |
| GET | `/api/admin/geo/search` | role: super_admin / admin, perm `dashboard.view` | Admin@geoSearch |
| DELETE | `/api/admin/geo/{id}` | role: super_admin / admin, perm `geo.manage` | Admin@deleteGeo |
| PATCH | `/api/admin/geo/{id}` | role: super_admin / admin, perm `geo.manage` | Admin@updateGeo |
| GET | `/api/admin/geo/{id}/merchants` | role: super_admin / admin, perm `merchants.view` | Admin@geoMerchants |
| GET | `/api/admin/logins` | role: super_admin / admin, perm `audit.view` | Admin@logins |
| GET | `/api/admin/merchants` | role: super_admin / admin, perm `merchants.view` | Admin@merchants |
| POST | `/api/admin/merchants` | role: super_admin / admin, perm `merchants.manage` | Admin@createMerchant |
| GET | `/api/admin/merchants/{id}` | role: super_admin / admin, perm `merchants.view` | Admin@merchant |
| PATCH | `/api/admin/merchants/{id}` | role: super_admin / admin, perm `merchants.manage` | Admin@updateMerchant |
| GET | `/api/admin/notifications` | role: super_admin / admin, perm `notifications.send` | Admin@notifications |
| POST | `/api/admin/notifications` | role: super_admin / admin, perm `notifications.send` | Admin@sendNotif |
| GET | `/api/admin/offers` | role: super_admin / admin, perm `offers.view` | Admin@offers |
| POST | `/api/admin/offers` | role: super_admin / admin, perm `offers.manage` | Admin@createOffer |
| DELETE | `/api/admin/offers/{id}` | role: super_admin / admin, perm `offers.manage` | Admin@deleteOffer |
| PATCH | `/api/admin/offers/{id}` | role: super_admin / admin, perm `offers.view` | Admin@updateOffer |
| GET | `/api/admin/offers/{id}/beneficiaries` | role: super_admin / admin, perm `offers.view` | Admin@beneficiaries |
| GET | `/api/admin/overview` | role: super_admin / admin, perm `dashboard.view` | Admin@overview |
| GET | `/api/admin/pages` | role: super_admin / admin, perm `settings.manage` | Admin@pages |
| PUT | `/api/admin/pages/{key}` | role: super_admin / admin, perm `settings.manage` | Admin@updatePage |
| GET | `/api/admin/reviews` | role: super_admin / admin, perm `merchants.view` | Admin@reviews |
| PATCH | `/api/admin/reviews/{id}` | role: super_admin / admin, perm `merchants.manage` | Admin@updateReview |
| PATCH | `/api/admin/sections` | role: super_admin / admin, perm `categories.manage` | Admin@updateSections |
| GET | `/api/admin/settings` | role: super_admin / admin, perm `settings.manage` | Admin@settings |
| PUT | `/api/admin/settings` | role: super_admin / admin, perm `settings.manage` | Admin@updateSettings |
| GET | `/api/admin/staff` | role: super_admin / admin, perm `staff.manage` | Admin@staff |
| POST | `/api/admin/staff` | role: super_admin / admin, perm `staff.manage` | Admin@createStaff |
| DELETE | `/api/admin/staff/{id}` | role: super_admin / admin, perm `staff.manage` | Admin@deleteStaff |
| PATCH | `/api/admin/staff/{id}` | role: super_admin / admin, perm `staff.manage` | Admin@updateStaff |
| GET | `/api/admin/tickets` | role: super_admin / admin, perm `support.manage` | Admin@tickets |
| GET | `/api/admin/tickets/{id}` | role: super_admin / admin, perm `support.manage` | Admin@ticket |
| PATCH | `/api/admin/tickets/{id}` | role: super_admin / admin, perm `support.manage` | Admin@updateTicket |
| POST | `/api/admin/tickets/{id}/messages` | role: super_admin / admin, perm `support.manage` | Admin@ticketMessage |
| GET | `/api/admin/users` | role: super_admin / admin, perm `users.view` | Admin@users |
| GET | `/api/admin/users/{id}` | role: super_admin / admin, perm `users.view` | Admin@user |
| PATCH | `/api/admin/users/{id}` | role: super_admin / admin, perm `users.manage` | Admin@updateUser |
<!-- /ENDPOINTS -->
