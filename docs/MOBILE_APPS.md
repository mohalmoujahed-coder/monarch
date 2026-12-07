# Mobile apps — build, sign, publish

Two Flutter apps share `apps/monarch_core` (API client, theme, Arabic/English texts, geography, widgets):

| App | Folder | Android applicationId / iOS bundle id | Name on device | Special permissions |
|---|---|---|---|---|
| Customer | `apps/customer` | `app.monarch.customer` | MONARCH | notifications |
| Merchant | `apps/merchant` | `app.monarch.merchant` | MONARCH Partner | camera (QR scanner) |

Minimum: Android 7.0 (API 24 — the Flutter 3.35 minimum), iOS 13. Target: Android API 36. Both apps are RTL-first (Arabic) with English.
The API address is compiled in with `--dart-define=MONARCH_API=…` (default `http://10.0.2.2:8000` = emulator → dev PC).

## Included TEST builds (`builds/`)
`MONARCH-customer-TEST-release-debugsigned.apk` and `MONARCH-merchant-TEST-release-debugsigned.apk` are release-mode
builds pointing to `http://10.0.2.2:8000` (Android emulator + local server) and **signed with the debug key**.
They are for testing only — Google Play rejects them and they cannot be upgraded by a store build. Build your own
production APK/AAB as below.

## 1. Production Android build

1. Create an **upload keystore** once and keep it safe forever (losing it = you cannot update the app):
   ```bash
   keytool -genkey -v -keystore ~/monarch-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias monarch
   ```
2. Create `apps/customer/android/key.properties` (and the same in `apps/merchant/android/`) — never commit/zip it:
   ```properties
   storeFile=/home/you/monarch-upload.jks
   storePassword=…
   keyAlias=monarch
   keyPassword=…
   ```
3. Build with your HTTPS API:
   ```bash
   cd apps/customer
   flutter build appbundle --release --dart-define=MONARCH_API=https://your-domain.com     # .aab for Google Play
   flutter build apk --release --dart-define=MONARCH_API=https://your-domain.com           # .apk for direct install
   ```
   Output: `build/app/outputs/bundle/release/app-release.aab` / `build/app/outputs/flutter-apk/app-release.apk`.
   Bump `version:` in `pubspec.yaml` (e.g. `1.0.1+2`) for every store upload.
4. Google Play Console: create the app, enable Play App Signing, upload the `.aab`, fill the Data-safety form
   (phone number, name, approximate location chosen by the user, purchase history = claimed coupons), content rating,
   and the **privacy-policy URL** (publish it first in Admin → Content pages).

## 2. iOS build (requires a Mac)
iOS apps can only be built and signed on macOS with Xcode and an **Apple Developer Program** account (99 USD/year).
The `ios/` projects are configured (bundle ids, iOS 13, camera usage text for the merchant app, local-network ATS
exception for development only), but they have **not** been compiled here (no Mac in this environment).

```bash
cd apps/customer
flutter pub get && cd ios && pod install && cd ..
open ios/Runner.xcworkspace          # Xcode → Runner → Signing & Capabilities → choose your Team
flutter build ipa --release --dart-define=MONARCH_API=https://your-domain.com
```
Upload `build/ios/ipa/*.ipa` with Xcode Organizer or Transporter, then submit in App Store Connect.
For push on iOS also add the *Push Notifications* capability and upload an APNs key to Firebase.

## 3. Push notifications (Firebase) — optional
Without Firebase the apps work normally and show notifications inside the app (Notifications screen).
To enable real push:
1. Create a Firebase project → add an Android app `app.monarch.customer` → download `google-services.json` →
   put it in `apps/customer/android/app/`. The Gradle build applies the Google-services plugin automatically when the
   file exists. For iOS add `GoogleService-Info.plist` to `apps/customer/ios/Runner/` in Xcode.
2. Firebase → Project settings → Service accounts → *Generate new private key* → upload the JSON to the server
   **outside public_html** and set `MONARCH_FCM_PROJECT_ID` and `MONARCH_FCM_CREDENTIALS` in `.env`.
3. Rebuild the app. On first launch it asks for permission and registers its token (`POST /api/device-tokens`);
   admins send notifications from Admin → Notifications.

## 4. Maps
The apps open Google Maps / Apple Maps through links (no API key needed). Embedding an interactive map inside the
apps would need a Google Maps SDK key from the owner — not included.

## 5. What each app does
**Customer:** browse offers by category/section/area (Syrian governorate → city → area), search, offer details with
branch addresses and directions, claim a coupon (QR + code), my coupons (active / used / expired), favorites,
notifications, account (OTP sign-up/sign-in, password, delete account), support tickets, reviews (only after a coupon
was used at that store), Arabic/English, light/dark.

**Merchant (MONARCH Partner):** sign-in for store owners and employees, registration of a new store (pending until the
admin approves; documents upload), QR scanner + manual code entry → the server validates and redeems (single use,
branch check), dashboard KPIs, offers (create/edit with images, prices, dates, branches, terms; pause/resume; submit for
approval), branches, employees with permissions (owner only), coupon history with search, reports + Excel export,
reviews with replies, support messages, store profile. Every screen is hidden when the user lacks the permission, and
the server enforces the same permissions.

## 6. Tests
```bash
cd apps/monarch_core && flutter test          # 5 tests
cd apps/customer && flutter test              # 6 widget tests (real API fixtures, Arabic + English, 360×740 phone)
cd apps/merchant && flutter test              # 6 widget tests + 4 live tests (skipped unless a server is given)
cd apps/merchant && flutter test test/live_api_test.dart --dart-define=MONARCH_API=http://127.0.0.1:8000
```
The live test drives the real Dart API client against a running dev server: customer claims → merchant redeems →
second redeem refused (409), other store cannot see the coupon, cashier permissions enforced, Excel export downloads.
