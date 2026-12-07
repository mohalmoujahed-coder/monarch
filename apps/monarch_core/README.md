# monarch_core

Shared Dart/Flutter package for the MONARCH customer and merchant apps:
API client (`Api`: tokens in secure storage, JSON, uploads, downloads, typed `ApiException`), `MonarchConfig.apiBase`
(`--dart-define=MONARCH_API`), theme (`MonarchTheme`, `MColors`, bundled fonts), settings (language/theme),
Arabic/English texts and error messages, formatting, the Syrian geography tree (`GeoTree`, `geoNorm`) and common widgets.

Fonts: IBM Plex Sans Arabic and Playfair Display, SIL Open Font License 1.1 (`assets/fonts/OFL-*.txt`).
Tests: `flutter test`.
