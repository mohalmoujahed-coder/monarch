@Tags(['live'])
library;

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:monarch_core/monarch_core.dart';
import 'package:monarch_merchant/core/session.dart';
import 'package:monarch_merchant/features/scan/scan_screen.dart' show extractCode;

/// LIVE end-to-end test of the real Dart networking code (Api, MerchantSession) against a running Laravel API.
///   flutter test test/live_api_test.dart --dart-define=MONARCH_API=http://127.0.0.1:8000
/// Uses the demo accounts of the development database (never run against production).
void main() {
  final live = MonarchConfig.apiBase.contains('127.0.0.1') || MonarchConfig.apiBase.contains('localhost');

  test('customer claims → merchant scans → redeems once → second scan is rejected (409)', () async {
    // customer app: anonymous device session + claim through the same endpoints the Flutter customer app uses
    final customer = Api(tokenKey: 'live-customer');
    final s = await customer.post('/public/session', {'device': 'live-test-${DateTime.now().millisecondsSinceEpoch}'});
    await customer.setToken(s['token']);
    final boot = await customer.get('/public/bootstrap');
    final offer = (boot['offers'] as List).firstWhere((o) => o['v'] == 'yasmin' && (o['left'] == null || o['left'] > 0));
    final claim = await customer.post('/public/claims', {'offer': offer['id']});
    final code = claim['code'] as String;
    expect(extractCode('https://monarch.app/c/$code'), code, reason: 'scanner extracts the code from the QR payload');

    // merchant app
    final m = MerchantSession(Api(tokenKey: 'live-merchant'));
    await m.login('yasmin@merchant.monarch.app', 'Merchant@2026');
    expect(m.loggedIn, isTrue);
    expect(m.isOwner, isTrue);
    expect(m.store!['status'], 'active');

    final lookup = await m.api.get('/merchant/claims/$code');
    expect(lookup['status'], 'claimed');
    expect(lookup['price'], offer['price']);
    final branches = await m.api.get('/merchant/branches') as List;
    final branchId = (branches.first as Map)['id'];

    final r = await m.api.post('/merchant/redeem', {'code': code, 'branch_id': branchId});
    expect(r['ok'], isTrue);
    expect(r['gross'], offer['price']);
    expect(r['commission'], greaterThan(0));

    // double use is blocked by the server
    await expectLater(m.api.post('/merchant/redeem', {'code': code, 'branch_id': branchId}), throwsA(isA<ApiException>().having((e) => e.status, 'status', 409).having((e) => e.code, 'code', 'already_redeemed')));
    final after = await m.api.get('/merchant/claims/$code');
    expect(after['status'], 'redeemed');

    // the customer sees the same record (one DB)
    final mine = await customer.get('/public/claims/$code');
    expect(mine['status'], 'redeemed');

    // another store cannot see / redeem this coupon (merchant isolation)
    final other = MerchantSession(Api(tokenKey: 'live-merchant-2'));
    await other.login('lumiere@merchant.monarch.app', 'Merchant@2026');
    await expectLater(other.api.get('/merchant/claims/$code'), throwsA(isA<ApiException>().having((e) => e.status, 'status', 404)));

    // unknown / forged codes
    await expectLater(m.api.post('/merchant/redeem', {'code': 'MON-ZZZZ-ZZZZ', 'branch_id': branchId}), throwsA(isA<ApiException>().having((e) => e.status, 'status', 404)));
    await m.logout();
    expect(m.loggedIn, isFalse);
  }, skip: live ? false : 'set --dart-define=MONARCH_API=http://127.0.0.1:8000 to run against a local server');

  test('wrong password is rejected; a customer token cannot use the merchant API', () async {
    final m = MerchantSession(Api(tokenKey: 'live-bad'));
    await expectLater(m.login('yasmin@merchant.monarch.app', 'wrong-password'), throwsA(isA<ApiException>().having((e) => e.status, 'status', 401)));
    final c = Api(tokenKey: 'live-cust2');
    final s = await c.post('/public/session', {'device': 'live-test-b-${DateTime.now().millisecondsSinceEpoch}'});
    await c.setToken(s['token']);
    await expectLater(c.get('/merchant/me'), throwsA(isA<ApiException>().having((e) => e.status, 'status', anyOf(401, 403))));
  }, skip: live ? false : 'live only');

  test('employee permissions are enforced by the server (cashier cannot manage offers)', () async {
    final owner = MerchantSession(Api(tokenKey: 'live-owner'));
    await owner.login('yasmin@merchant.monarch.app', 'Merchant@2026');
    final email = 'cashier.live${DateTime.now().millisecondsSinceEpoch}@test.sy';
    await owner.api.post('/merchant/employees', {'name': 'Live cashier', 'email': email, 'password': 'Cashier#2026', 'permissions': ['redeem']});
    final cashier = MerchantSession(Api(tokenKey: 'live-cashier'));
    await cashier.login(email, 'Cashier#2026');
    expect(cashier.isOwner, isFalse);
    expect(cashier.can('redeem'), isTrue);
    expect(cashier.can('offers.manage'), isFalse);
    await expectLater(cashier.api.post('/merchant/offers', {'title_ar': 'x', 'old_price': 100, 'price': 50}), throwsA(isA<ApiException>().having((e) => e.status, 'status', 403)));
    await expectLater(cashier.api.get('/merchant/employees'), throwsA(isA<ApiException>().having((e) => e.status, 'status', 403)));
    // clean up: the owner deletes the test employee (account anonymised, sessions destroyed)
    final emps = await owner.api.get('/merchant/employees');
    final id = (emps['rows'] as List).firstWhere((e) => e['email'] == email)['id'];
    await owner.api.delete('/merchant/employees/$id');
    await expectLater(cashier.api.get('/merchant/me'), throwsA(isA<ApiException>()));
  }, skip: live ? false : 'live only');

  test('server-generated Excel export downloads through Api.download', () async {
    final m = MerchantSession(Api(tokenKey: 'live-exp'));
    await m.login('yasmin@merchant.monarch.app', 'Merchant@2026');
    final f = await m.api.download('/merchant/export/offers.xlsx', {'lang': 'ar'});
    expect(f.bytes.length, greaterThan(1000));
    expect(String.fromCharCodes(f.bytes.take(2)), 'PK', reason: 'xlsx is a zip container');
    expect(f.name, endsWith('.xlsx'));
  }, skip: live ? false : 'live only');

  tearDownAll(() => HttpOverrides.global = null);
}
