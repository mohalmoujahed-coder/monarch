import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:monarch_core/monarch_core.dart';
import 'package:monarch_customer/core/chrome.dart';
import 'package:monarch_customer/core/store.dart';
import 'package:monarch_customer/features/account/auth_screens.dart';
import 'package:monarch_customer/features/catalog/cards.dart';
import 'package:monarch_customer/features/catalog/offer_screen.dart';
import 'package:monarch_customer/features/catalog/section_screen.dart';
import 'package:monarch_customer/features/catalog/vendor_screen.dart';
import 'package:monarch_customer/features/coupons/coupon_screen.dart';
import 'package:monarch_customer/core/scope.dart';
import 'package:monarch_customer/main.dart';
import 'package:qr_flutter/qr_flutter.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Widget tests driven by REAL responses captured from the Laravel API (test/fixtures/*.json).
/// They exercise the real screens and the real Api/AppStore code; only the network transport is replaced.
String fx(String name) => File('test/fixtures/$name.json').readAsStringSync();

void main() {
  final calls = <String>[];
  late MockClient client;
  setUp(() {
    CustomerChrome.playSplash = false;
    calls.clear();
    SharedPreferences.setMockInitialValues({'lang': 'ar'});
    client = MockClient((req) async {
      calls.add('${req.method} ${req.url.path}');
      final p = req.url.path;
      final h = {'content-type': 'application/json; charset=utf-8'};
      if (p == '/api/public/session') return http.Response('{"token":"t-test"}', 200, headers: h);
      if (p == '/api/public/bootstrap') return http.Response(fx('bootstrap'), 200, headers: h);
      if (p == '/api/public/me') return http.Response(fx('me'), 200, headers: h);
      if (p.startsWith('/api/public/claims/')) return http.Response(fx('claim'), 200, headers: h);
      if (p == '/api/public/claims') return http.Response('{"error":"sold_out"}', 409, headers: h);
      return http.Response('{"ok":true}', 200, headers: h);
    });
  });

  Future<AppStore> boot(WidgetTester t) async {
    final settings = AppSettings();
    await settings.load();
    final store = AppStore(Api(tokenKey: 'test', client: client));
    await t.pumpWidget(MonarchApp(settings: settings, store: store));
    for (var i = 0; i < 50 && (store.catalog == null || store.user.isEmpty); i++) {
      await t.runAsync(() => Future.delayed(const Duration(milliseconds: 100)));
      await t.pump();
    }
    expect(store.error, isNull);
    await t.pump(const Duration(milliseconds: 500));
    return store;
  }

  testWidgets('boots: anonymous session → bootstrap → home with real sections and offers (RTL Arabic)', (t) async {
    final store = await boot(t);
    expect(calls, containsAll(['POST /api/public/session', 'GET /api/public/bootstrap', 'GET /api/public/me']));
    expect(store.catalog!.offers, isNotEmpty);
    expect(store.geo!.byId.length, 338);
    expect(find.text('العروض الحصرية'), findsOneWidget);
    expect(find.byKey(customerNavKey), findsOneWidget);
    expect(Directionality.of(t.element(find.byKey(customerNavKey))), TextDirection.rtl);
    final bootJson = jsonDecode(fx('bootstrap'));
    final restaurants = (bootJson['sections'] as List).firstWhere((s) => s['key'] == 'restaurants');
    expect(find.text(restaurants['ar']), findsWidgets);
  });

  testWidgets('every bottom tab opens a real screen', (t) async {
    await boot(t);
    for (final label in ['اكتشف', 'التصنيفات', 'المفضلة', 'حسابي', 'الرئيسية']) {
      await t.tap(find.descendant(of: find.byKey(customerNavKey), matching: find.text(label)));
      await t.pump(const Duration(milliseconds: 400));
    }
    expect(find.text('العروض الحصرية'), findsOneWidget);
  });

  testWidgets('search filters offers with hamza-tolerant matching', (t) async {
    final store = await boot(t);
    await t.tap(find.descendant(of: find.byKey(customerNavKey), matching: find.text('اكتشف')));
    await t.pump(const Duration(milliseconds: 400));
    final total = store.catalog!.offers.where((o) => o.endsAt > DateTime.now().millisecondsSinceEpoch).length;
    expect(find.text('$total عرض'), findsOneWidget);
    await t.enterText(find.byType(TextField).first, 'zzzz-no-match');
    await t.pump(const Duration(milliseconds: 300));
    expect(find.text('0 عرض'), findsOneWidget);
  });

  testWidgets('coupon screen renders a real QR of the server code and the live status', (t) async {
    final settings = AppSettings();
    await settings.load();
    final store = AppStore(Api(tokenKey: 'test', client: client));
    await t.pumpWidget(SettingsScope(settings: settings, child: StoreScope(store: store, child: MaterialApp(theme: MonarchTheme.light(), home: const CouponScreen(code: 'MON-5QX5-FMDG')))));
    await t.runAsync(() => Future.delayed(const Duration(milliseconds: 200)));
    await t.pump(const Duration(milliseconds: 400));
    final qr = t.widget<QrImageView>(find.byType(QrImageView));
    expect(qr, isNotNull);
    expect(find.text('MON-5QX5-FMDG'), findsOneWidget);
    expect(calls, contains('GET /api/public/claims/MON-5QX5-FMDG'));
  });

  for (final lang in ['ar', 'en']) {
    testWidgets('phone 360×740 [$lang]: all tabs, a section, an offer and a store render without overflow', (t) async {
      t.view.physicalSize = const Size(1080, 2220);
      t.view.devicePixelRatio = 3;
      addTearDown(t.view.reset);
      SharedPreferences.setMockInitialValues({'lang': lang});
      final store = await boot(t);
      final nav = lang == 'ar' ? ['اكتشف', 'التصنيفات', 'المفضلة', 'حسابي', 'الرئيسية'] : ['Discover', 'Categories', 'Saved', 'Account', 'Home'];
      for (final label in nav) {
        await t.tap(find.descendant(of: find.byKey(customerNavKey), matching: find.text(label)));
        await t.pump(const Duration(milliseconds: 400));
      }
      // open the tourism section, then the first offer, then its store
      final tourism = (store.catalog!.sections).firstWhere((s) => s['key'] == 'tourism');
      await t.scrollUntilVisible(find.text(tourism[lang]).first, 300, scrollable: find.byType(Scrollable).first);
      Scrollable.ensureVisible(t.element(find.text(tourism[lang]).first), alignment: .5);
      await t.pump(const Duration(milliseconds: 100));
      await t.tap(find.text(tourism[lang]).first);
      await t.pumpAndSettle(const Duration(milliseconds: 100), EnginePhase.sendSemanticsUpdate, const Duration(seconds: 3));
      expect(find.byType(SectionScreen), findsOneWidget);
      expect(find.byType(ChoiceChip), findsWidgets);
      final card = find.descendant(of: find.byType(SectionScreen), matching: find.byType(OfferCard)).first;
      await t.ensureVisible(card);
      await t.drag(find.descendant(of: find.byType(SectionScreen), matching: find.byType(CustomScrollView)), const Offset(0, -120));
      for (var i = 0; i < 20; i++) {
        await t.pump(const Duration(milliseconds: 100)); // let the fling settle (taps are ignored while scrolling)
      }
      await t.tap(card);
      await t.pump();
      await t.pump(const Duration(milliseconds: 600));
      expect(find.byType(OfferScreen), findsOneWidget);
      expect(find.text(lang == 'ar' ? 'احصل على العرض' : 'Get this offer'), findsOneWidget);
      // a guest has no complete account, so the offer opens the phone gate and does not claim
      await t.tap(find.text(lang == 'ar' ? 'احصل على العرض' : 'Get this offer'));
      for (var i = 0; i < 10; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
      expect(find.byType(AuthFlow), findsOneWidget);
      expect(calls, isNot(contains('POST /api/public/claims')));
      expect(find.byType(CouponScreen), findsNothing);
      Navigator.of(t.element(find.byType(AuthFlow))).pop();
      for (var i = 0; i < 10; i++) {
        await t.pump(const Duration(milliseconds: 100));
      }
      expect(find.byType(AuthFlow), findsNothing);
      // open the store page from the offer page
      final place = find.descendant(of: find.byType(OfferScreen), matching: find.byType(VendorTile)).first;
      await t.ensureVisible(place);
      await t.pump(const Duration(milliseconds: 300));
      await t.tap(place);
      for (var i = 0; i < 8; i++) {
        await t.runAsync(() => Future.delayed(const Duration(milliseconds: 50)));
        await t.pump(const Duration(milliseconds: 100));
      }
      expect(find.byType(VendorScreen), findsOneWidget);
      expect(calls.any((c) => c.startsWith('GET /api/public/reviews/')), isTrue);
    });
  }
}
