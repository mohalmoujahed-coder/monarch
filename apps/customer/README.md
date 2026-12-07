# MONARCH — customer app

Browse offers by area and category, claim QR coupons, favorites, notifications, account with OTP, reviews and support.

```bash
flutter pub get
flutter run                                                        # production API https://monarch.domains
flutter run --dart-define=MONARCH_API=http://10.0.2.2:8000          # local Laravel via Android emulator
flutter test                                                       # widget tests with real API fixtures
flutter build appbundle --release --dart-define=MONARCH_API=https://monarch.domains
```

Shared code lives in `../monarch_core`. Release signing, iOS, Firebase and store publishing: [`../../docs/MOBILE_APPS.md`](../../docs/MOBILE_APPS.md).
