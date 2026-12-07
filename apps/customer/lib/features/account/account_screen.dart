import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/chrome.dart';
import '../../core/refresh.dart';
import '../../core/scope.dart';
import '../coupons/coupons_screen.dart';
import 'auth_screens.dart';
import 'loyalty_screen.dart';
import 'notifications_screen.dart';
import 'support_screen.dart';

class AccountScreen extends StatelessWidget {
  const AccountScreen({super.key});

  Future<void> _confirmDelete(BuildContext context) async {
    final word = TextEditingController();
    var armed = false;
    final go = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Theme.of(context).colorScheme.surface,
      shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(28))),
      builder: (sheet) => Padding(
        padding: EdgeInsets.fromLTRB(20, 16, 20, 20 + MediaQuery.viewInsetsOf(sheet).bottom),
        child: StatefulBuilder(
          builder: (sheet, setSheet) => Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(context.t('حذف الحساب', 'Delete account'), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            Text(
              context.t('سيُمسح الاسم والهاتف والعمر والجنس والمفضلة، ولا يمكن استرجاع الحساب. اكتب كلمة حذف للتأكيد.',
                  'Name, phone, age, gender and favorites will be erased. The account cannot be restored. Type حذف to confirm.'),
              style: const TextStyle(height: 1.6),
            ),
            const SizedBox(height: 14),
            TextField(
              controller: word,
              autofocus: true,
              decoration: InputDecoration(hintText: context.t('اكتب: حذف', 'Type: حذف')),
              onChanged: (v) => setSheet(() => armed = v.trim() == 'حذف'),
            ),
            const SizedBox(height: 14),
            FilledButton(
              style: FilledButton.styleFrom(backgroundColor: MColors.red, minimumSize: const Size.fromHeight(50)),
              onPressed: armed ? () => Navigator.pop(sheet, true) : null,
              child: Text(context.t('حذف حسابي', 'Delete my account')),
            ),
          ]),
        ),
      ),
    );
    if (go != true || !context.mounted) return;
    final store = StoreScope.read(context);
    try {
      await store.api.delete('/public/me', {'confirm': 'حذف'});
      await store.api.setToken(null);
      await store.start();
      if (context.mounted) showMsg(context, context.t('تم حذف حسابك', 'Your account was deleted'));
    } catch (e) {
      if (context.mounted) showMsg(context, errorText(context, e), error: true);
    }
  }

  Future<void> _editName(BuildContext context) async {
    final store = StoreScope.read(context);
    final c = TextEditingController(text: store.user['name'] ?? '');
    final v = await showDialog<String>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text(context.t('تعديل الاسم', 'Edit name')),
        content: TextField(controller: c, autofocus: true, maxLength: 80),
        actions: [
          TextButton(onPressed: () => Navigator.pop(d), child: Text(context.t('إلغاء', 'Cancel'))),
          FilledButton(onPressed: () => Navigator.pop(d, c.text.trim()), child: Text(context.t('حفظ', 'Save')))
        ],
      ),
    );
    if (v == null || v.isEmpty) return;
    try {
      await store.api.patch('/public/me', {'name': v});
      await store.refreshMe();
    } catch (e) {
      if (context.mounted) showMsg(context, errorText(context, e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    final settings = SettingsScope.of(context);
    final u = store.user;
    final ar = context.isAr;
    void go(Widget w) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => w));
    final redeemed = store.claims.where((c) => c['status'] == 'redeemed').length;
    final name = store.registered ? '${u['name'] ?? ''}' : context.t('زائر', 'Guest');
    final initial = name.trim().isEmpty ? 'M' : name.trim().characters.first;
    final dark = MColors.darkOf(context);
    final onCard = dark ? Colors.white : MColors.night;
    const segStyle = ButtonStyle(
      visualDensity: VisualDensity.compact,
      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
      minimumSize: WidgetStatePropertyAll(Size(0, 32)),
      padding: WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: 10)),
      textStyle: WidgetStatePropertyAll(TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600)),
    );
    return MRefresh(
      onRefresh: () => monarchRefresh(context),
      child: ListView(padding: EdgeInsets.fromLTRB(18, 8, 18, CustomerChrome.tabClearance(context)), children: [
      Text(context.t('حسابي', 'My account'), style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700, height: 1.2)),
      const SizedBox(height: 14),
      Container(
        padding: const EdgeInsets.fromLTRB(20, 22, 20, 18),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(30),
          color: dark ? null : Theme.of(context).colorScheme.surface,
          gradient: dark
              ? const RadialGradient(center: Alignment(1, -1), radius: 1.2, colors: [Color(0xFF4A1BA0), Color(0xFF23104F), Color(0xFF0D0D1A)], stops: [0, .45, 1])
              : const RadialGradient(center: Alignment(1, -1), radius: 1.2, colors: [Color(0xFFF1EAFD), Color(0xFFFAF8FF), Color(0xFFFFFFFF)], stops: [0, .55, 1]),
          border: dark ? null : Border.all(color: MColors.gold.withValues(alpha: .28)),
          boxShadow: dark ? null : MColors.sh1(context),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Container(
              width: 66,
              height: 66,
              padding: const EdgeInsets.all(3),
              decoration: const BoxDecoration(shape: BoxShape.circle, gradient: SweepGradient(colors: [Color(0xFFF3E2B0), Color(0xFFD6B46A), Color(0xFF8E6A2A), Color(0xFFF3E2B0)])),
              child: DecoratedBox(
                decoration: const BoxDecoration(shape: BoxShape.circle, gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF7C3CEC), Color(0xFF3E128F)])),
                child: Center(child: Text(initial, style: const TextStyle(color: Colors.white, fontSize: 26, fontWeight: FontWeight.w700))),
              ),
            ),
            const SizedBox(width: 14),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: onCard, fontSize: 20, fontWeight: FontWeight.w700)),
                const SizedBox(height: 6),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(borderRadius: BorderRadius.circular(9), gradient: const LinearGradient(colors: [Color(0xFFF2DEA6), Color(0xFFD6B46A)])),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    const MIcon('crown', size: 12, color: Color(0xFF2A1C05)),
                    const SizedBox(width: 5),
                    Text(store.registered ? context.t('عضو MONARCH', 'MONARCH member') : context.t('زائر', 'Guest'), style: const TextStyle(color: Color(0xFF2A1C05), fontSize: 11.5, fontWeight: FontWeight.w600)),
                  ]),
                ),
                if (store.registered) ...[
                  const SizedBox(height: 4),
                  Text('${u['phone'] ?? ''}', textDirection: TextDirection.ltr, style: TextStyle(color: dark ? Colors.white60 : MColors.faintOf(context), fontSize: 12.5)),
                  const SizedBox(height: 2),
                  Text(
                    '${u['age'] ?? '—'} · ${u['gender'] == 'female' ? context.t('أنثى', 'Female') : context.t('ذكر', 'Male')}',
                    style: TextStyle(color: dark ? Colors.white60 : MColors.faintOf(context), fontSize: 12.5),
                  ),
                ],
              ]),
            ),
            if (store.registered) IconButton(onPressed: () => _editName(context), icon: Icon(Icons.edit_outlined, color: dark ? MColors.gold2 : MColors.gold)),
          ]),
          const SizedBox(height: 20),
          Container(height: 1, color: dark ? Colors.white.withValues(alpha: .1) : MColors.lineOf(context)),
          const SizedBox(height: 16),
          Row(children: [
            _Stat('${store.favs.length}', context.t('مفضلة', 'Favorites'), first: true),
            _Stat('$redeemed', context.t('كوبون مستخدم', 'Coupons used')),
            _Stat(Fmt.money(store.saved, ar: ar), context.t('وفّرت', 'Saved'), wide: true),
          ]),
        ]),
      ),
      const SizedBox(height: 14),
      if (!store.registered)
        Container(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 14),
          decoration: BoxDecoration(
            color: Theme.of(context).colorScheme.surface,
            borderRadius: BorderRadius.circular(22),
            border: Border.all(color: MColors.lineOf(context)),
            boxShadow: MColors.sh1(context),
          ),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(context.t('ادخل برقم هاتفك لحفظ كوبوناتك ومفضلتك. بلا كلمة مرور.', 'Enter your phone to keep coupons and favorites. No password.'),
                style: const TextStyle(height: 1.5, fontSize: 13.5)),
            const SizedBox(height: 14),
            FilledButton(style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)), onPressed: () => go(const AuthFlow()), child: Text(context.t('دخول أو إنشاء حساب', 'Sign in or create account'))),
          ]),
        ),
      if (!store.registered) const SizedBox(height: 14),
      _Menu([
        _MenuRow(icon: const MIcon('ticket', size: 19), title: context.t('كوبوناتي', 'My coupons'), onTap: () async {
          if (!await requireAccount(context) || !context.mounted) return;
          go(const CouponsScreen());
        }),
        _MenuRow(icon: const MIcon('star', size: 19), title: context.t('نقاط الولاء', 'Loyalty points'), onTap: () async {
          if (!await requireAccount(context) || !context.mounted) return;
          go(const LoyaltyScreen());
        }),
        _MenuRow(
          icon: const MIcon('bell', size: 19),
          title: context.t('الإشعارات', 'Notifications'),
          badge: store.unread > 0 ? store.unread : null,
          onTap: () => go(const NotificationsScreen()),
        ),
        _MenuRow(
          icon: const MIcon('pin', size: 19),
          title: context.t('منطقتي', 'My area'),
          sub: store.locality == null ? context.t('غير محددة', 'Not set') : store.geo!.label(store.locality, ar),
          onTap: () async {
            final n = await pickGeo(context, store.geo!);
            if (n != null) await store.setLocality(n.id);
          },
        ),
        _MenuRow(icon: const MIcon('chat', size: 19), title: context.t('الدعم والمساعدة', 'Help & support'), onTap: () => go(const SupportScreen())),
      ]),
      const SizedBox(height: 14),
      _Menu([
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          child: Row(children: [
            _MiIc(Icon(Icons.translate_rounded, size: 19, color: MColors.mutedOf(context))),
            const SizedBox(width: 12),
            Text(context.t('اللغة', 'Language'), style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w500)),
            const SizedBox(width: 8),
            Flexible(
              child: Align(
                alignment: AlignmentDirectional.centerEnd,
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: AlignmentDirectional.centerEnd,
                  child: DecoratedBox(
                decoration: BoxDecoration(color: MColors.surface2Of(context), borderRadius: BorderRadius.circular(15)),
                child: Padding(
                  padding: const EdgeInsets.all(4),
                  child: SegmentedButton<String>(
                style: segStyle,
                segments: const [ButtonSegment(value: 'ar', label: Text('ع')), ButtonSegment(value: 'en', label: Text('EN'))],
                selected: {settings.lang},
                showSelectedIcon: false,
                onSelectionChanged: (s) {
                  settings.setLang(s.first);
                  store.api.patch('/public/me', {'lang': s.first}).catchError((_) => null);
                },
              ),
                ),
              ),
            ),
              ),
            ),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          child: Row(children: [
            _MiIc(Icon(Icons.dark_mode_outlined, size: 19, color: MColors.mutedOf(context))),
            const SizedBox(width: 12),
            Text(context.t('المظهر', 'Appearance'), style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w500)),
            const SizedBox(width: 8),
            Flexible(
              child: Align(
                alignment: AlignmentDirectional.centerEnd,
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: AlignmentDirectional.centerEnd,
                  child: DecoratedBox(
                decoration: BoxDecoration(color: MColors.surface2Of(context), borderRadius: BorderRadius.circular(15)),
                child: Padding(
                  padding: const EdgeInsets.all(4),
                  child: SegmentedButton<ThemeMode>(
                style: segStyle,
                segments: [
                  ButtonSegment(value: ThemeMode.system, label: Text(context.t('تلقائي', 'Auto'))),
                  ButtonSegment(value: ThemeMode.light, label: Text(context.t('فاتح', 'Light'))),
                  ButtonSegment(value: ThemeMode.dark, label: Text(context.t('داكن', 'Dark'))),
                ],
                selected: {settings.theme},
                showSelectedIcon: false,
                onSelectionChanged: (s) => settings.setTheme(s.first),
              ),
                ),
              ),
            ),
              ),
            ),
          ]),
        ),
      ]),
      const SizedBox(height: 14),
      _Menu([
        for (final p in [
          ('terms', context.t('الشروط والأحكام', 'Terms & conditions')),
          ('privacy', context.t('سياسة الخصوصية', 'Privacy policy')),
          ('about', context.t('عن MONARCH', 'About MONARCH')),
          ('faq', context.t('الأسئلة الشائعة', 'FAQ'))
        ])
          _MenuRow(icon: const MIcon('list', size: 19), title: p.$2, onTap: () => go(PageScreen(pageKey: p.$1, title: p.$2))),
      ]),
      if (store.complete) ...[
        const SizedBox(height: 14),
        _Menu([
          _MenuRow(
            icon: const MIcon('logout', size: 19, color: Color(0xFFD23A3A)),
            title: context.t('تسجيل الخروج', 'Sign out'),
            danger: true,
            onTap: () async {
              await store.logout();
              if (context.mounted) showMsg(context, context.t('تم تسجيل الخروج', 'Signed out'));
            },
          ),
        ]),
        const SizedBox(height: 14),
        _Menu([
          _MenuRow(
            icon: const Icon(Icons.delete_outline_rounded, color: MColors.red, size: 19),
            title: context.t('حذف الحساب', 'Delete account'),
            danger: true,
            onTap: () => _confirmDelete(context),
          ),
        ]),
      ],
      const SizedBox(height: 20),
      Center(child: Text('MONARCH · ${MonarchConfig.apiBase}', style: TextStyle(fontSize: 11.5, color: MColors.faintOf(context)))),
    ]),
    );
  }
}

class _Menu extends StatelessWidget {
  const _Menu(this.children);
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => Container(
        decoration: BoxDecoration(
          color: Theme.of(context).colorScheme.surface,
          borderRadius: BorderRadius.circular(22),
          border: Border.all(color: MColors.lineOf(context)),
          boxShadow: MColors.sh1(context),
        ),
        child: Material(
          color: Colors.transparent,
          clipBehavior: Clip.antiAlias,
          borderRadius: BorderRadius.circular(22),
          child: Column(children: [
            for (var i = 0; i < children.length; i++) ...[
              if (i > 0) Divider(height: 1, color: MColors.lineOf(context)),
              children[i],
            ],
          ]),
        ),
      );
}

class _MenuRow extends StatelessWidget {
  const _MenuRow({required this.icon, required this.title, this.sub, this.badge, this.onTap, this.danger = false});
  final Widget icon;
  final String title;
  final String? sub;
  final int? badge;
  final VoidCallback? onTap;
  final bool danger;
  @override
  Widget build(BuildContext context) {
    final color = danger ? const Color(0xFFD23A3A) : null;
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        child: Row(children: [
          _MiIc(icon, danger: danger),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w500, color: color)),
              if (sub != null) Text(sub!, style: TextStyle(fontSize: 12.5, color: MColors.faintOf(context))),
            ]),
          ),
          if (badge != null)
            Container(
              constraints: const BoxConstraints(minWidth: 24),
              height: 22,
              margin: const EdgeInsetsDirectional.only(end: 8),
              padding: const EdgeInsets.symmetric(horizontal: 7),
              alignment: Alignment.center,
              decoration: BoxDecoration(color: MColors.purpleSoftOf(context), borderRadius: BorderRadius.circular(8)),
              child: Text('$badge', style: TextStyle(fontFamily: MonarchTheme.latin, fontSize: 11.5, fontWeight: FontWeight.w700, color: MColors.accentOf(context))),
            ),
          MIcon('fwd', size: 17, color: color ?? MColors.faintOf(context)),
        ]),
      ),
    );
  }
}

class _MiIc extends StatelessWidget {
  const _MiIc(this.child, {this.danger = false});
  final Widget child;
  final bool danger;
  @override
  Widget build(BuildContext context) => Container(
        width: 38,
        height: 38,
        alignment: Alignment.center,
        decoration: BoxDecoration(color: danger ? const Color(0x14D23A3A) : MColors.surface2Of(context), borderRadius: BorderRadius.circular(13)),
        child: child,
      );
}

class _Stat extends StatelessWidget {
  const _Stat(this.value, this.label, {this.wide = false, this.first = false});
  final String value, label;
  final bool wide, first;
  @override
  Widget build(BuildContext context) {
    final dark = MColors.darkOf(context);
    return Expanded(
        flex: wide ? 16 : 10,
        child: Container(
          padding: EdgeInsetsDirectional.only(start: first ? 0 : 14),
          decoration: first ? null : BoxDecoration(border: BorderDirectional(start: BorderSide(color: dark ? Colors.white.withValues(alpha: .1) : MColors.lineOf(context)))),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            FittedBox(fit: BoxFit.scaleDown, alignment: AlignmentDirectional.centerStart, child: Text(value, maxLines: 1, style: TextStyle(color: wide ? (dark ? MColors.gold2 : const Color(0xFFA9823A)) : (dark ? Colors.white : MColors.night), fontWeight: FontWeight.w700, fontSize: wide ? 17 : 19, fontFamily: MonarchTheme.latin))),
            const SizedBox(height: 2),
            Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: dark ? const Color(0x99FFFFFF) : MColors.faintOf(context), fontSize: 11.5)),
          ]),
        ),
      );
  }
}
