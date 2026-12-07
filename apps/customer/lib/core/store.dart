import 'dart:math';

import 'package:flutter/foundation.dart';
import 'package:monarch_core/monarch_core.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'models.dart';

/// Single source of truth of the customer app — everything comes from the Laravel API (same DB as the dashboards).
class AppStore extends ChangeNotifier {
  AppStore(this.api);
  final Api api;
  Catalog? catalog;
  GeoTree? geo;
  Map<String, dynamic> user = const {};
  Set<String> favs = {};
  List claims = const [];
  int unread = 0;
  int saved = 0;
  Object? error;

  bool get registered => user['registered'] == true;

  /// Verified phone plus name, age and gender. Favorites and coupons stay closed until this is true.
  bool get complete => registered;
  int? get locality => (user['locality'] as num?)?.toInt();

  /// Anonymous device session first (browse only). Favorites and coupons need a complete account.
  Future<void> start() async {
    error = null;
    try {
      await api.loadToken();
      if (!api.hasToken) await _newSession();
      await Future.wait([loadCatalog(), refreshMe()]);
    } on ApiException catch (e) {
      if (e.isUnauthorized) {
        await _newSession();
        await Future.wait([loadCatalog(), refreshMe()]);
      } else {
        error = e;
      }
    } catch (e) {
      error = e;
    }
    notifyListeners();
  }

  Future<String> _device() async {
    final p = await SharedPreferences.getInstance();
    var d = p.getString('device');
    if (d == null) {
      final r = Random.secure();
      d = 'app-${List.generate(24, (_) => r.nextInt(16).toRadixString(16)).join()}';
      await p.setString('device', d);
    }
    return d;
  }

  Future<void> _newSession() async {
    final r = await api.post('/public/session', {'device': await _device(), 'lang': 'ar'});
    await api.setToken(r['token']);
  }

  Future<void> loadCatalog() async {
    final j = await api.get('/public/bootstrap');
    catalog = Catalog.fromJson(j);
    geo = GeoTree.parse(catalog!.geoRows);
    notifyListeners();
  }

  Future<void> refreshMe() async {
    final m = await api.get('/public/me');
    user = Map<String, dynamic>.from(m['user'] ?? {});
    favs = {...(m['favs'] as List? ?? const []).map((e) => e.toString())};
    claims = m['claims'] as List? ?? const [];
    unread = (m['unread'] as num?)?.toInt() ?? 0;
    saved = (m['saved'] as num?)?.toInt() ?? 0;
    notifyListeners();
  }

  Future<void> toggleFav(String offer) async {
    if (!complete) return;
    final on = !favs.contains(offer);
    on ? favs.add(offer) : favs.remove(offer);
    notifyListeners();
    try {
      await api.post('/public/favorites', {'offer': offer, 'on': on});
    } catch (_) {
      on ? favs.remove(offer) : favs.add(offer);
      notifyListeners();
    }
  }

  /// Claims a coupon on the server (unique code, max-claims enforced in a DB transaction).
  Future<String> claim(String offer) async {
    if (!complete) throw StateError('account_required');
    final r = await api.post('/public/claims', {'offer': offer});
    await refreshMe();
    return r['code'];
  }

  Future<void> setLocality(int? id) async {
    await api.patch('/public/me', {'locality': id});
    await refreshMe();
  }

  Future<void> afterLogin(Map r) async {
    if (r['token'] != null) await api.setToken(r['token']);
    await refreshMe();
  }

  Future<void> logout() async {
    user = {};
    favs = {};
    claims = const [];
    unread = 0;
    saved = 0;
    notifyListeners();
    try {
      await api.post('/auth/logout');
    } catch (_) {}
    await api.setToken(null);
    await _newSession();
    await refreshMe();
  }

  /// Anonymous analytics events (views, claims) — batched by the server into the admin statistics.
  final List<Map<String, dynamic>> _events = [];
  void track(String type, String? offer, {String? vendor}) {
    _events.add({'type': type, if (offer != null) 'offer': offer, if (vendor != null) 'vendor': vendor, 'at': DateTime.now().millisecondsSinceEpoch});
    if (_events.length >= 10) flush();
  }

  Future<void> flush() async {
    if (_events.isEmpty) return;
    final batch = List.of(_events);
    _events.clear();
    try {
      await api.post('/public/events', {'events': batch});
    } catch (e) {
      if (kDebugMode) debugPrint('events not sent: $e');
    }
  }
}
