import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:monarch_core/monarch_core.dart';
import 'package:monarch_merchant/core/session.dart';
import 'package:monarch_merchant/features/home/more_screen.dart';
import 'package:monarch_merchant/features/scan/scan_screen.dart';
import 'package:monarch_merchant/main.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Widget tests of the merchant app driven by REAL responses captured from the Laravel API (test/fixtures).
String fx(String n) => File('test/fixtures/$n.json').readAsStringSync();

void main() {
  late List<String> calls;
  late Map<String, dynamic> me;
  late int redeemCount;
  late String storeStatus;

  MockClient client() => MockClient((req) async {
        calls.add('${req.method} ${req.url.path}');
        final p = req.url.path.replaceFirst('/api', '');
        final h = {'content-type': 'application/json; charset=utf-8'};
        http.Response j(Object o, [int s = 200]) => http.Response(jsonEncode(o), s, headers: h);
        if (p == '/auth/login') {
          final b = jsonDecode(req.body);
          return b['password'] == 'Merchant@2026' ? http.Response(fx('login'), 200, headers: h) : j({'error': 'invalid_credentials'}, 401);
        }
        if (p == '/merchant/me') return j({...me, 'store': {...me['store'], 'status': storeStatus}});
        if (p == '/merchant/redeem') {
          redeemCount++;
          return redeemCount == 1 ? j({'ok': true, 'gross': 52500, 'discount': 22500, 'commission': 4200, 'title': 'x'}) : j({'error': 'already_redeemed'}, 409);
        }
        if (p.startsWith('/merchant/claims/')) return http.Response(fx('claim'), 200, headers: h);
        final name = p.replaceFirst('/merchant/', '');
        final f = File('test/fixtures/$name.json');
        if (req.method == 'GET' && f.existsSync()) return http.Response(f.readAsStringSync(), 200, headers: h);
        if (p == '/geo/all') return j([]);
        return j({'ok': true});
      });

  setUp(() {
    ScanScreen.cameraEnabled = false; // no native camera under `flutter test`
    calls = [];
    redeemCount = 0;
    storeStatus = 'active';
    me = jsonDecode(fx('me'));
    SharedPreferences.setMockInitialValues({'lang': 'ar'});
  });

  Future<MerchantSession> boot(WidgetTester t, {bool login = true}) async {
    final settings = AppSettings();
    await settings.load();
    final s = MerchantSession(Api(tokenKey: 't', client: client()));
    await t.pumpWidget(PartnerApp(settings: settings, session: s));
    await t.runAsync(() => s.restore());
    await t.pump();
    if (login) {
      await t.enterText(find.byType(TextField).at(0), 'yasmin@merchant.monarch.app');
      await t.enterText(find.byType(TextField).at(1), 'Merchant@2026');
      await t.tap(find.text('دخول'));
      for (var i = 0; i < 20 && !s.loggedIn; i++) {
        await t.runAsync(() => Future.delayed(const Duration(milliseconds: 50)));
        await t.pump();
      }
      await settle(t);
    }
    return s;
  }

  testWidgets('login with a wrong password shows the server error; correct password opens the owner shell', (t) async {
    final s = await boot(t, login: false);
    expect(find.text('بوابة الشركاء'), findsOneWidget);
    await t.enterText(find.byType(TextField).at(0), 'yasmin@merchant.monarch.app');
    await t.enterText(find.byType(TextField).at(1), 'nope');
    await t.tap(find.text('دخول'));
    await settle(t);
    expect(s.loggedIn, isFalse);
    expect(find.byType(SnackBar), findsOneWidget);
    await t.enterText(find.byType(TextField).at(1), 'Merchant@2026');
    await t.tap(find.text('دخول'));
    await settle(t);
    expect(s.loggedIn, isTrue);
    expect(calls, containsAll(['POST /api/auth/login', 'GET /api/merchant/me']));
    for (final tab in ['الرئيسية', 'مسح', 'العروض', 'المزيد']) {
      expect(find.descendant(of: find.byKey(dashNavKey), matching: find.text(tab)), findsOneWidget);
    }
    expect(calls, contains('GET /api/merchant/overview'));
  });

  testWidgets('a cashier (redeem only) sees just Scan + More; owner-only pages are hidden', (t) async {
    me['employee'] = {'id': 9, 'branch_id': 1, 'permissions': ['redeem']};
    await boot(t);
    final nav = find.byKey(dashNavKey);
    expect(find.descendant(of: nav, matching: find.text('مسح')), findsOneWidget);
    expect(find.descendant(of: nav, matching: find.text('العروض')), findsNothing);
    expect(find.descendant(of: nav, matching: find.text('الرئيسية')), findsNothing);
    await t.tap(find.byKey(dashBurgerKey));
    await settle(t);
    await t.tap(find.descendant(of: nav, matching: find.text('المزيد')));
    await settle(t);
    expect(find.byType(MoreScreen), findsOneWidget);
    expect(find.text('الموظفون والصلاحيات'), findsNothing);
    expect(find.text('الوثائق'), findsNothing);
    expect(find.text('التقارير والمالية'), findsNothing);
  });

  testWidgets('scanner: manual code → server lookup → confirm → redeemed; the same code again → "already used"', (t) async {
    await boot(t);
    await t.tap(find.byKey(dashBurgerKey));
    await settle(t);
    await t.tap(find.descendant(of: find.byKey(dashNavKey), matching: find.text('مسح')));
    await settle(t);
    expect(find.byType(ScanScreen), findsOneWidget);
    Future<void> scan() async {
      await t.enterText(find.widgetWithText(TextField, 'إدخال يدوي'), 'mon-5qx5-fmdg');
      await t.tap(find.text('تحقق'));
      await settle(t);
    }

    await scan();
    expect(calls, contains('GET /api/merchant/claims/MON-5QX5-FMDG'));
    expect(find.text('MON-5QX5-FMDG'), findsWidgets);
    await t.tap(find.text('تأكيد الاستخدام'));
    await settle(t);
    expect(calls.where((c) => c == 'POST /api/merchant/redeem').length, 1);
    expect(find.text('تم تأكيد الاستخدام ✓'), findsOneWidget);
    await t.tap(find.text('مسح التالي'));
    await settle(t);

    await scan();
    await t.tap(find.text('تأكيد الاستخدام'));
    await settle(t);
    expect(calls.where((c) => c == 'POST /api/merchant/redeem').length, 2);
    expect(find.byIcon(Icons.error_rounded), findsOneWidget, reason: 'second use rejected by the server (409 already_redeemed)');
  });

  testWidgets('a pending store only gets documents + profile (as the server allows)', (t) async {
    storeStatus = 'pending';
    await boot(t);
    expect(find.byType(PendingStore), findsOneWidget);
    expect(find.byKey(dashNavKey), findsNothing);
  });

  for (final lang in ['ar', 'en']) {
    testWidgets('phone 360×740 [$lang]: every tab and every "More" page renders without overflow', (t) async {
      t.view.physicalSize = const Size(1080, 2220);
      t.view.devicePixelRatio = 3;
      addTearDown(t.view.reset);
      final settings = AppSettings();
      SharedPreferences.setMockInitialValues({'lang': lang});
      await settings.load();
      final s = MerchantSession(Api(tokenKey: 't', client: client()));
      await t.pumpWidget(PartnerApp(settings: settings, session: s));
      await t.runAsync(() async {
        await s.restore();
        await s.login('yasmin@merchant.monarch.app', 'Merchant@2026');
      });
      await settle(t);
      final tabs = lang == 'ar' ? ['مسح', 'العروض', 'الرئيسية', 'المزيد'] : ['Scan', 'Offers', 'Home', 'More'];
      for (final tab in tabs) {
        await t.tap(find.byKey(dashBurgerKey));
        await settle(t);
        final item = find.descendant(of: find.byKey(dashNavKey), matching: find.text(tab));
        await t.scrollUntilVisible(item, 80, scrollable: find.descendant(of: find.byKey(dashNavKey), matching: find.byType(Scrollable)).first);
        await t.tap(item);
        await settle(t);
      }
      final pages = lang == 'ar'
          ? ['التقارير والمالية', 'الاشتراك والعمولة', 'الولاء', 'سجل الكوبونات', 'الفروع', 'التقييمات', 'الرسائل والدعم', 'ملف المتجر', 'الموظفون والصلاحيات', 'الوثائق']
          : ['Reports & finance', 'Subscription & commission', 'Loyalty', 'Coupon history', 'Branches', 'Reviews', 'Messages & support', 'Store profile', 'Employees & permissions', 'Documents'];
      for (final p in pages) {
        final item = find.descendant(of: find.byType(MoreScreen), matching: find.text(p));
        await t.scrollUntilVisible(item, 120, scrollable: find.descendant(of: find.byType(MoreScreen), matching: find.byType(Scrollable)).first);
        Scrollable.ensureVisible(t.element(item), alignment: .5);
        await settle(t);
        await t.tap(item);
        await settle(t);
        expect(find.byType(MoreScreen), findsNothing, reason: '$p opened');
        expect(find.byType(ErrorView), findsNothing, reason: '$p loaded from the API fixtures');
        await t.binding.handlePopRoute(); // system back
        await settle(t);
      }
      // open the offer form sheet
      await t.tap(find.byKey(dashBurgerKey));
      await settle(t);
      final offers = find.descendant(of: find.byKey(dashNavKey), matching: find.text(tabs[1]));
      await t.scrollUntilVisible(offers, 80, scrollable: find.descendant(of: find.byKey(dashNavKey), matching: find.byType(Scrollable)).first);
      await t.tap(offers);
      await settle(t);
      await t.tap(find.byType(FloatingActionButton));
      await settle(t);
      expect(find.byType(FilterChip), findsWidgets, reason: 'branch chips in the offer form');
    });
  }
}

Future<void> settle(WidgetTester t) async {
  for (var i = 0; i < 12; i++) {
    await t.runAsync(() => Future.delayed(const Duration(milliseconds: 30)));
    await t.pump(const Duration(milliseconds: 120));
  }
}
