import 'dart:async';

import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

/// Merchant session: token (secure storage) + `/merchant/me` context. All permissions are ALSO enforced by the
/// server (MerchantScope + gates); the app only hides what the user cannot do.
class MerchantSession extends ChangeNotifier {
  MerchantSession(this.api) {
    _sub = api.onUnauthorized.listen((_) => _expire());
  }
  final Api api;
  late final StreamSubscription _sub;
  Map<String, dynamic>? user; // {id, name, email, role}
  Map<String, dynamic>? store; // {id, name_ar, name_en, status, type, logo_text, logo_color, logo_img}
  Map<String, dynamic> storePerms = const {}; // create_offers, auto_publish, max_offers, manage_branches, export_reports
  Map<String, dynamic>? employee; // null = store owner; {id, branch_id, permissions[]}
  bool ready = false;
  String? notice;

  static const employeePerms = ['redeem', 'claims.view', 'offers.manage', 'branches.manage', 'reports.view', 'reviews.reply', 'support', 'store.edit', 'loyalty.manage', 'subscription.view', 'invoice_reports.enter'];

  bool get loggedIn => store != null;
  bool get isOwner => employee == null;
  bool get active => store?['status'] == 'active';
  int? get employeeBranch => (employee?['branch_id'] as num?)?.toInt();

  /// Mirrors the server gate: owners can do everything, employees only what the owner granted.
  bool can(String perm) => isOwner || ((employee?['permissions'] as List?) ?? const []).contains(perm);
  bool storeAllows(String key) => storePerms[key] != false;

  Future<void> restore() async {
    await api.loadToken();
    if (api.hasToken) {
      try {
        await refresh();
      } on ApiException catch (e) {
        if (e.isUnauthorized || e.status == 403) await api.setToken(null);
      } catch (_) {}
    }
    ready = true;
    notifyListeners();
  }

  Future<void> login(String identifier, String password) async {
    final r = await api.post('/auth/login', {'identifier': identifier.trim(), 'password': password, 'portal': 'merchant'});
    await api.setToken(r['token']);
    user = Map<String, dynamic>.from(r['user'] ?? {});
    try {
      await refresh();
    } catch (e) {
      await api.setToken(null);
      store = null;
      rethrow;
    }
  }

  Future<void> refresh() async {
    final m = await api.get('/merchant/me');
    store = Map<String, dynamic>.from(m['store']);
    storePerms = m['permissions'] is Map ? Map<String, dynamic>.from(m['permissions']) : const {};
    employee = m['employee'] is Map ? Map<String, dynamic>.from(m['employee']) : null;
    if (user == null) {
      try {
        final me = await api.get('/auth/me');
        user = Map<String, dynamic>.from(me['user'] ?? me);
      } catch (_) {}
    }
    notifyListeners();
  }

  Future<void> logout() async {
    try {
      await api.post('/auth/logout');
    } catch (_) {}
    await api.setToken(null);
    store = null;
    employee = null;
    user = null;
    notifyListeners();
  }

  void _expire() {
    if (store == null) return;
    store = null;
    employee = null;
    notice = 'expired';
    api.setToken(null);
    notifyListeners();
  }

  @override
  void dispose() {
    _sub.cancel();
    super.dispose();
  }
}

class SessionScope extends InheritedNotifier<MerchantSession> {
  const SessionScope({super.key, required MerchantSession session, required super.child}) : super(notifier: session);
  static MerchantSession of(BuildContext c) => c.dependOnInheritedWidgetOfExactType<SessionScope>()!.notifier!;
  static MerchantSession read(BuildContext c) => c.getInheritedWidgetOfExactType<SessionScope>()!.notifier!;
}

/// Shared helpers for merchant screens.
extension MerchantCtx on BuildContext {
  MerchantSession get session => SessionScope.read(this);
  Api get api => SessionScope.read(this).api;

  /// Runs an API action, shows a localized success / error message, returns true on success.
  Future<bool> act(Future<dynamic> Function() f, {String? ok}) async {
    try {
      await f();
      if (ok != null && mounted) showMsg(this, ok);
      return true;
    } catch (e) {
      if (mounted) showMsg(this, errorText(this, e), error: true);
      return false;
    }
  }

  Future<bool> confirm(String text, {bool danger = false}) async =>
      await showDialog<bool>(
        context: this,
        builder: (d) => AlertDialog(
          content: Text(text),
          actions: [
            TextButton(onPressed: () => Navigator.pop(d, false), child: Text(t('إلغاء', 'Cancel'))),
            FilledButton(style: danger ? FilledButton.styleFrom(backgroundColor: MColors.red) : null, onPressed: () => Navigator.pop(d, true), child: Text(t('تأكيد', 'Confirm'))),
          ],
        ),
      ) ==
      true;
}

String permLabel(BuildContext c, String p) => switch (p) {
      'redeem' => c.t('مسح وتأكيد الكوبونات', 'Scan & redeem coupons'),
      'claims.view' => c.t('عرض سجل الكوبونات', 'View coupon history'),
      'offers.manage' => c.t('إدارة العروض', 'Manage offers'),
      'branches.manage' => c.t('إدارة الفروع', 'Manage branches'),
      'reports.view' => c.t('التقارير والمالية', 'Reports & finance'),
      'reviews.reply' => c.t('الرد على التقييمات', 'Reply to reviews'),
      'support' => c.t('الدعم والرسائل', 'Support & messages'),
      'store.edit' => c.t('تعديل ملف المتجر', 'Edit store profile'),
      'loyalty.manage' => c.t('مكافآت الولاء', 'Loyalty rewards'),
      'subscription.view' => c.t('عرض الاشتراك', 'View subscription'),
      'invoice_reports.enter' => c.t('إدخال فاتورة إحصائية', 'Enter reported invoice'),
      _ => p,
    };
