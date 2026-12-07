import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/session.dart';
import '../branches/branches_screen.dart';
import '../inbox/claims_screen.dart';
import '../inbox/reviews_screen.dart';
import '../inbox/tickets_screen.dart';
import '../reports/reports_screen.dart';
import '../store/store_screen.dart';
import '../loyalty/loyalty_screen.dart';
import '../subscription/subscription_screen.dart';
import '../team/documents_screen.dart';
import '../team/employees_screen.dart';

/// Every entry is shown only if the signed-in owner/employee has the matching permission (the server checks again).
class MoreScreen extends StatelessWidget {
  const MoreScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final s = SessionScope.of(context);
    final settings = SettingsScope.of(context);
    void go(Widget w) => Navigator.of(context).push(MaterialPageRoute(builder: (_) => w));
    final items = <(IconData, String, Widget, bool)>[
      (Icons.insights_outlined, context.t('التقارير والمالية', 'Reports & finance'), const ReportsScreen(), s.can('reports.view')),
      (Icons.workspace_premium_outlined, context.t('الاشتراك والعمولة', 'Subscription & commission'), const SubscriptionScreen(), s.can('subscription.view')),
      (Icons.stars_outlined, context.t('الولاء', 'Loyalty'), const LoyaltyScreen(), s.can('loyalty.manage') || s.can('reports.view')),
      (Icons.receipt_long_outlined, context.t('سجل الكوبونات', 'Coupon history'), const ClaimsScreen(), s.can('claims.view')),
      (Icons.storefront_outlined, context.t('الفروع', 'Branches'), const BranchesScreen(), s.can('branches.manage') || s.isOwner),
      (Icons.star_outline_rounded, context.t('التقييمات', 'Reviews'), const ReviewsScreen(), s.can('reviews.reply')),
      (Icons.forum_outlined, context.t('الرسائل والدعم', 'Messages & support'), const TicketsScreen(), s.can('support')),
      (Icons.edit_note_rounded, context.t('ملف المتجر', 'Store profile'), const StoreScreen(), s.can('store.edit')),
      (Icons.badge_outlined, context.t('الموظفون والصلاحيات', 'Employees & permissions'), const EmployeesScreen(), s.isOwner),
      (Icons.verified_outlined, context.t('الوثائق', 'Documents'), const DocumentsScreen(), s.isOwner),
    ];
    return ListView(padding: const EdgeInsets.all(16), children: [
      Card(
        child: ListTile(
          leading: CircleAvatar(backgroundColor: MColors.night, child: Text('${s.store?['logo_text'] ?? 'M'}', style: const TextStyle(color: MColors.gold))),
          title: Text(context.isAr ? '${s.store?['name_ar']}' : '${s.store?['name_en'] ?? s.store?['name_ar']}', style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text('${s.user?['name'] ?? ''} · ${s.isOwner ? context.t('مالك المتجر', 'Store owner') : context.t('موظف', 'Employee')}'),
          trailing: StatusChip('${s.store?['status']}'),
        ),
      ),
      Card(
        child: Column(children: [
          for (final it in items.where((i) => i.$4)) ListTile(leading: Icon(it.$1), title: Text(it.$2), trailing: const Icon(Icons.chevron_right), onTap: () => go(it.$3)),
        ]),
      ),
      Card(
        child: Column(children: [
          ListTile(
            leading: const Icon(Icons.translate_rounded),
            title: Text(context.t('اللغة', 'Language')),
            trailing: SegmentedButton<String>(segments: const [ButtonSegment(value: 'ar', label: Text('ع')), ButtonSegment(value: 'en', label: Text('EN'))], selected: {settings.lang}, showSelectedIcon: false, onSelectionChanged: (v) => settings.setLang(v.first)),
          ),
          ListTile(
            leading: const Icon(Icons.dark_mode_outlined),
            title: Text(context.t('المظهر', 'Appearance')),
            trailing: DropdownButton<ThemeMode>(
              value: settings.theme,
              underline: const SizedBox(),
              onChanged: (m) => settings.setTheme(m ?? ThemeMode.system),
              items: [
                DropdownMenuItem(value: ThemeMode.system, child: Text(context.t('تلقائي', 'System'))),
                DropdownMenuItem(value: ThemeMode.light, child: Text(context.t('فاتح', 'Light'))),
                DropdownMenuItem(value: ThemeMode.dark, child: Text(context.t('داكن', 'Dark'))),
              ],
            ),
          ),
          ListTile(
            leading: const Icon(Icons.logout_rounded, color: MColors.red),
            title: Text(context.t('تسجيل الخروج', 'Sign out'), style: const TextStyle(color: MColors.red)),
            onTap: () async {
              if (await context.confirm(context.t('تسجيل الخروج من هذا الجهاز؟', 'Sign out of this device?'))) await s.logout();
            },
          ),
        ]),
      ),
      Center(child: Text('MONARCH Partner · ${MonarchConfig.apiBase}', style: const TextStyle(fontSize: 11, color: MColors.text3))),
    ]);
  }
}
