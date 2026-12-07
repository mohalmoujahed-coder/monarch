# MONARCH Partner — merchant app

QR scanner with server-side validation, dashboard, offers, branches, employees & permissions, coupon history, reports/Excel, reviews, support, store profile and documents.

```bash
flutter pub get
flutter run --dart-define=MONARCH_API=http://10.0.2.2:8000          # dev (emulator → local Laravel)
flutter test                                                       # widget tests with real API fixtures
flutter build appbundle --release --dart-define=MONARCH_API=https://your-domain.com
```

Shared code lives in `../monarch_core`. Release signing, iOS, Firebase and store publishing: [`../../docs/MOBILE_APPS.md`](../../docs/MOBILE_APPS.md).
