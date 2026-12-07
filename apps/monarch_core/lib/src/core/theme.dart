import 'package:flutter/material.dart';

/// Approved MONARCH identity — night · purple · luxe grey · soft gold. Do not change values.
class MColors {
  static const purple = Color(0xFF6C2BD9);
  static const purple600 = Color(0xFF5A1FC0);
  static const purple700 = Color(0xFF3E128F);
  static const purple50 = Color(0xFFF1EAFD);
  static const night = Color(0xFF0D0D1A);
  static const grey = Color(0xFFF5F4F8);
  static const gold = Color(0xFFD6B46A);
  static const gold2 = Color(0xFFEBD59C);
  static const text2 = Color(0xFF5C5B70);
  static const text3 = Color(0xFF9C9AAE);
  static const green = Color(0xFF1E8A5A);
  static const red = Color(0xFFC2412D);
  static const amber = Color(0xFFB07A12);
  // section identities
  static const restaurants = Color(0xFFB4532A);
  static const cafes = Color(0xFF7A5235);
  static const products = Color(0xFF6C2BD9);
  static const tourism = Color(0xFF17695F);

  static Color section(String? type) => switch (type) {
        'restaurant' || 'restaurants' => restaurants,
        'cafe' || 'cafes' => cafes,
        'tourism' => tourism,
        _ => products,
      };

  static bool darkOf(BuildContext c) => Theme.of(c).brightness == Brightness.dark;

  static Color surface2Of(BuildContext c) => darkOf(c) ? const Color(0xFF1C1C31) : grey;
  static Color surface3Of(BuildContext c) => darkOf(c) ? const Color(0xFF25253D) : const Color(0xFFEDEBF3);
  static Color purpleSoftOf(BuildContext c) => darkOf(c) ? const Color(0x2E7C42E6) : purple50;
  static Color mutedOf(BuildContext c) => darkOf(c) ? const Color(0xFFB3B0C8) : text2;
  static Color faintOf(BuildContext c) => darkOf(c) ? const Color(0xFF7A7893) : text3;
  static Color lineOf(BuildContext c) => darkOf(c) ? const Color(0x12FFFFFF) : const Color(0x120D0D1A);
  static Color saveOf(BuildContext c) => darkOf(c) ? const Color(0xFF5FD3A0) : const Color(0xFF1D8A5B);
  static Color saveBgOf(BuildContext c) => darkOf(c) ? const Color(0x1A5FD3A0) : const Color(0x1A1D8A5B);
  static Color accentOf(BuildContext c) => darkOf(c) ? const Color(0xFF8B55F0) : purple;

  /// HTML `--glass`: white frost in light, night frost in dark.
  static Color glassOf(BuildContext c) => darkOf(c) ? const Color(0xA8161628) : const Color(0xB8FFFFFF);
  static Color glassIconOf(BuildContext c) => darkOf(c) ? const Color(0xFFF4F2FA) : night;

  /// HTML `--sh-1`.
  static List<BoxShadow> sh1(BuildContext c) => darkOf(c)
      ? const [BoxShadow(color: Color(0x4D000000), blurRadius: 2, offset: Offset(0, 1)), BoxShadow(color: Color(0x80000000), blurRadius: 20, offset: Offset(0, 8), spreadRadius: -8)]
      : const [BoxShadow(color: Color(0x0A0D0D1A), blurRadius: 2, offset: Offset(0, 1)), BoxShadow(color: Color(0x140D0D1A), blurRadius: 18, offset: Offset(0, 6), spreadRadius: -6)];

  /// HTML `--sh-2` (hero / elevated cards).
  static List<BoxShadow> sh2(BuildContext c) => darkOf(c)
      ? const [BoxShadow(color: Color(0xB3000000), blurRadius: 44, offset: Offset(0, 22), spreadRadius: -18)]
      : const [BoxShadow(color: Color(0x470D0D1A), blurRadius: 40, offset: Offset(0, 18), spreadRadius: -18), BoxShadow(color: Color(0x0A0D0D1A), blurRadius: 6, offset: Offset(0, 2))];

  static Color toneSurface2(BuildContext c, String? type) {
    final d = darkOf(c);
    return switch (type) {
      'restaurant' || 'restaurants' => d ? const Color(0xFF281C16) : const Color(0xFFF8EEE5),
      'cafe' || 'cafes' => d ? const Color(0xFF2B2019) : const Color(0xFFEFE4D6),
      'tourism' => d ? const Color(0xFF1A2A26) : const Color(0xFFE4EEEA),
      _ => surface2Of(c),
    };
  }

  static Color accentSoftOf(BuildContext c, String? type) {
    final d = darkOf(c);
    return switch (type) {
      'restaurant' || 'restaurants' => d ? const Color(0x24E2814F) : const Color(0xFFFBE9DC),
      'cafe' || 'cafes' => d ? const Color(0x24CFA67F) : const Color(0xFFEADBC7),
      'tourism' => d ? const Color(0x2456BBA9) : const Color(0xFFDDEDE8),
      _ => purpleSoftOf(c),
    };
  }

  static Color sectionAccent(BuildContext c, String? type) {
    final d = darkOf(c);
    return switch (type) {
      'restaurant' || 'restaurants' => d ? const Color(0xFFE2814F) : restaurants,
      'cafe' || 'cafes' => d ? const Color(0xFFCFA67F) : cafes,
      'tourism' => d ? const Color(0xFF56BBA9) : tourism,
      _ => d ? const Color(0xFF8B55F0) : products,
    };
  }

  static Color priceOf(BuildContext c, [String? type]) {
    final d = darkOf(c);
    return switch (type) {
      'restaurant' || 'restaurants' => d ? const Color(0xFFF09A6B) : const Color(0xFFA1441D),
      'cafe' || 'cafes' => d ? const Color(0xFFE0B88F) : const Color(0xFF6E4529),
      'tourism' => d ? const Color(0xFF74CDBC) : const Color(0xFF136157),
      _ => d ? const Color(0xFFA57BF5) : purple,
    };
  }

  static Color? bandOf(BuildContext c, String key) {
    final d = darkOf(c);
    return switch (key) {
      'restaurants' => d ? const Color(0xFF1C130E) : const Color(0xFFFFF4EA),
      'cafes' => d ? const Color(0xFF1A130E) : const Color(0xFFF4EBDF),
      'tourism' => d ? const Color(0xFF0D1816) : const Color(0xFFEEF4F1),
      _ => null,
    };
  }

  static Color bandTitleOf(BuildContext c, String key) {
    if (key == 'cafes') return darkOf(c) ? const Color(0xFFF4EADF) : const Color(0xFF3B271A);
    return darkOf(c) ? const Color(0xFFF4F2FA) : night;
  }

  static Color bandSubOf(BuildContext c, String key) {
    if (key == 'cafes') return darkOf(c) ? const Color(0xFF8C7966) : const Color(0xFF9B8470);
    return faintOf(c);
  }
}

/// Motion taken from the reference: cubic-bezier(.22, 1, .36, 1) and the documented durations.
class MMotion {
  static const curve = Cubic(.22, 1, .36, 1);
  static const fast = Duration(milliseconds: 220);
  static const tab = Duration(milliseconds: 280);
  static const normal = Duration(milliseconds: 380);
  static const drawer = Duration(milliseconds: 350);
  static const screen = Duration(milliseconds: 550);
  static const splashHold = Duration(milliseconds: 2900);
  static const splashExit = Duration(milliseconds: 700);
}

/// Horizontal push matching the reference: 0.55s, cubic-bezier(.22, 1, .36, 1), from the inline end.
class MonarchPageTransitionsBuilder extends PageTransitionsBuilder {
  const MonarchPageTransitionsBuilder();

  @override
  Duration get transitionDuration => MMotion.screen;

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    final rtl = Directionality.of(context) == TextDirection.rtl;
    final curved = CurvedAnimation(parent: animation, curve: MMotion.curve);
    return SlideTransition(position: Tween<Offset>(begin: Offset(rtl ? -1 : 1, 0), end: Offset.zero).animate(curved), child: child);
  }
}

class MonarchTheme {
  /// CSS family names, prefixed the way Flutter loads fonts shipped by this package.
  static const font = 'packages/monarch_core/IBM Plex Sans Arabic';
  static const latin = 'packages/monarch_core/Inter';
  static const display = 'packages/monarch_core/Playfair Display';

  static ThemeData light({bool english = false}) => _base(Brightness.light, english);
  static ThemeData dark({bool english = false}) => _base(Brightness.dark, english);

  static ThemeData _base(Brightness b, bool english) {
    final dark = b == Brightness.dark;
    final family = english ? latin : font;
    final fallback = english ? const <String>[font] : const <String>[latin];
    final bg = dark ? MColors.night : Colors.white;
    final card = dark ? const Color(0xFF161628) : Colors.white;
    final text = dark ? const Color(0xFFF4F2FA) : MColors.night;
    final muted = dark ? const Color(0xFFB3B0C8) : MColors.text2;
    final line = dark ? const Color(0x12FFFFFF) : const Color(0x120D0D1A);
    final surface2 = dark ? const Color(0xFF1C1C31) : MColors.grey;
    final surface3 = dark ? const Color(0xFF25253D) : const Color(0xFFEDEBF3);
    final scheme = ColorScheme.fromSeed(seedColor: MColors.purple, brightness: b).copyWith(
      primary: MColors.purple,
      onPrimary: Colors.white,
      primaryContainer: dark ? const Color(0x2E7C42E6) : MColors.purple50,
      onPrimaryContainer: dark ? const Color(0xFFB596F7) : MColors.purple700,
      secondary: MColors.gold,
      onSecondary: MColors.night,
      secondaryContainer: dark ? surface3 : Colors.white,
      onSecondaryContainer: text,
      tertiaryContainer: dark ? surface2 : MColors.purple50,
      onTertiaryContainer: dark ? const Color(0xFFB596F7) : MColors.purple700,
      surface: card,
      onSurface: text,
      onSurfaceVariant: muted,
      surfaceContainerLowest: card,
      surfaceContainerLow: card,
      surfaceContainer: surface2,
      surfaceContainerHigh: surface3,
      surfaceContainerHighest: surface2,
      outline: line,
      outlineVariant: line,
      error: MColors.red,
    );
    final radius = BorderRadius.circular(16);
    return ThemeData(
      useMaterial3: true,
      brightness: b,
      colorScheme: scheme,
      scaffoldBackgroundColor: bg,
      fontFamily: family,
      fontFamilyFallback: fallback,
      splashFactory: InkSparkle.splashFactory,
      appBarTheme: AppBarTheme(
        backgroundColor: bg,
        foregroundColor: text,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: TextStyle(fontFamily: family, fontFamilyFallback: fallback, fontSize: 18, fontWeight: FontWeight.w700, color: text),
      ),
      cardTheme: CardThemeData(color: card, elevation: 0, margin: EdgeInsets.zero, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20))),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: MColors.purple,
          foregroundColor: Colors.white,
          minimumSize: const Size(64, 52),
          shape: RoundedRectangleBorder(borderRadius: radius),
          textStyle: TextStyle(fontFamily: family, fontFamilyFallback: fallback, fontSize: 15, fontWeight: FontWeight.w600),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(64, 48),
          shape: RoundedRectangleBorder(borderRadius: radius),
          side: BorderSide(color: dark ? Colors.white24 : const Color(0x1A0D0D1A)),
          foregroundColor: text,
          textStyle: TextStyle(fontFamily: family, fontFamilyFallback: fallback, fontWeight: FontWeight.w600),
        ),
      ),
      textButtonTheme: TextButtonThemeData(style: TextButton.styleFrom(foregroundColor: MColors.purple, textStyle: TextStyle(fontFamily: family, fontFamilyFallback: fallback, fontWeight: FontWeight.w600))),
      iconButtonTheme: IconButtonThemeData(style: IconButton.styleFrom(foregroundColor: text)),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: ButtonStyle(
          visualDensity: VisualDensity.compact,
          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
          backgroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? (dark ? surface3 : Colors.white) : Colors.transparent),
          foregroundColor: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? text : muted),
          side: const WidgetStatePropertyAll(BorderSide.none),
          elevation: WidgetStateProperty.resolveWith((s) => s.contains(WidgetState.selected) ? 1 : 0),
          shadowColor: WidgetStatePropertyAll(dark ? Colors.black54 : const Color(0x140D0D1A)),
          shape: WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: BorderRadius.circular(11))),
          textStyle: WidgetStatePropertyAll(TextStyle(fontFamily: family, fontFamilyFallback: fallback, fontSize: 12.5, fontWeight: FontWeight.w600)),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: surface2,
        border: OutlineInputBorder(borderRadius: radius, borderSide: BorderSide.none),
        enabledBorder: OutlineInputBorder(borderRadius: radius, borderSide: BorderSide(color: line)),
        focusedBorder: OutlineInputBorder(borderRadius: radius, borderSide: const BorderSide(color: MColors.purple, width: 1.4)),
        contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      ),
      chipTheme: ChipThemeData(
        shape: const StadiumBorder(),
        side: BorderSide(color: line),
        selectedColor: MColors.purple,
        backgroundColor: card,
        labelStyle: TextStyle(fontFamily: family, fontFamilyFallback: fallback, color: text, fontSize: 13),
        secondaryLabelStyle: TextStyle(fontFamily: family, fontFamilyFallback: fallback, color: Colors.white, fontSize: 13),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: card,
        indicatorColor: MColors.purple.withValues(alpha: dark ? .25 : .12),
        labelTextStyle: WidgetStatePropertyAll(TextStyle(fontFamily: family, fontFamilyFallback: fallback, fontSize: 11.5, fontWeight: FontWeight.w600, color: text)),
      ),
      dividerTheme: DividerThemeData(color: line, space: 1),
      snackBarTheme: SnackBarThemeData(behavior: SnackBarBehavior.floating, backgroundColor: MColors.night, contentTextStyle: TextStyle(fontFamily: family, fontFamilyFallback: fallback, color: Colors.white)),
      pageTransitionsTheme: const PageTransitionsTheme(builders: {
        TargetPlatform.android: MonarchPageTransitionsBuilder(),
        TargetPlatform.iOS: MonarchPageTransitionsBuilder(),
      }),
    );
  }
}
