# What the owner still needs to provide or decide

The software is complete for the coupon platform. These items cannot be produced by the developer because they are
accounts, legal texts or business decisions that belong to the owner.

## Accounts and credentials
| Item | Why | Where it goes |
|---|---|---|
| Hosting (Hostinger Business or VPS), domain, SSL | production server | DEPLOY_HOSTINGER.md |
| SMS gateway (Syrian numbers) with an HTTP API | OTP sign-up / login / password reset | `.env` `MONARCH_SMS_*` (adapt `OtpService::deliver()` if the provider's format differs) |
| Google Play developer account + upload keystore | publish Android apps | MOBILE_APPS.md §1 |
| Apple Developer Program + a Mac with Xcode | build & publish iOS apps | MOBILE_APPS.md §2 |
| Firebase project (optional) | real push notifications | MOBILE_APPS.md §3 |
| Google Maps SDK key (optional) | only if an embedded map is wanted (links to Maps already work) | — |

## Content
* **Legal pages:** terms (a test version exists), **privacy policy** (required by Google Play / App Store), about, FAQ —
  write them in Admin → Content pages. Until published, the apps show "not published yet".
* Real merchants, offers, banners and photos for launch (production starts empty).
* App store texts, screenshots and icon approval (current icon: MONARCH crown on night purple).

## Business decisions still open (from batch 0)
1. **Orders / bookings / online payment / loyalty points:** not implemented. The platform works with coupons that are
   claimed for free and paid in the store. If you want in-app payment, table bookings or points, the rules must be
   defined (who pays, refunds, which payment provider works in Syria) — this is a new phase.
2. **Commission:** currently a percentage per store (set by the admin) charged on each redeemed coupon; payouts are
   recorded manually by finance. Confirm the rates and the payout cycle.
3. **Adra (عدرا) nahiya:** its exact position in the geography (which mantiqa) needs confirmation; it can be added or
   moved in Admin → Geography without code changes.
4. **Empty home sections:** today the offer rails on Home (exclusive, near you, ending soon, popular) are hidden when
   empty, while the section tiles (restaurants, cafés, products…) are always shown and open an empty-state screen if
   the chosen area has no offers. Confirm whether tiles should also hide per area. Sections can already be hidden
   globally in Admin → Categories & sections.
5. **Merchant self-registration:** open (stores register, then wait for approval) — can be closed in Admin settings.

## Before going public — checklist
- [ ] deployed with HTTPS, `APP_DEBUG=false`, cron installed, first backup downloaded
- [ ] owner password removed from `.env`; staff accounts created with presets/limited permissions
- [ ] SMS tested with a real number (sign-up, login with code, password reset)
- [ ] legal pages published
- [ ] apps built with `MONARCH_API=https://your-domain.com` and signed with your own keys
- [ ] one complete real test: merchant registers → admin approves → offer → customer claims → merchant scans → admin sees it
