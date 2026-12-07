import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:monarch_core/monarch_core.dart';

import 'core/session.dart';
import 'features/auth/login_screen.dart';
import 'features/branches/branches_screen.dart';
import 'features/home/more_screen.dart';
import 'features/home/overview_screen.dart';
import 'features/inbox/claims_screen.dart';
import 'features/inbox/reviews_screen.dart';
import 'features/inbox/tickets_screen.dart';
import 'features/offers/offers_screen.dart';
import 'features/reports/reports_screen.dart';
import 'features/scan/scan_screen.dart';
import 'features/store/store_screen.dart';
import 'features/team/documents_screen.dart';
import 'features/team/employees_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final settings = AppSettings();
  await settings.load();
  final session = MerchantSession(Api(tokenKey: 'monarch-merchant-token'));
  runApp(PartnerApp(settings: settings, session: session));
  session.restore();
}

class PartnerApp extends StatelessWidget {
  const PartnerApp({super.key, required this.settings, required this.session});
  final AppSettings settings;
  final MerchantSession session;
  @override
  Widget build(BuildContext context) => SettingsScope(
        settings: settings,
        child: SessionScope(
          session: session,
          child: ListenableBuilder(
            listenable: settings,
            builder: (c, _) => MaterialApp(
              title: 'MONARCH Partner',
              debugShowCheckedModeBanner: false,
              theme: MonarchTheme.light(english: !settings.isAr),
              darkTheme: MonarchTheme.dark(english: !settings.isAr),
              themeMode: settings.theme,
              locale: settings.locale,
              supportedLocales: const [Locale('ar'), Locale('en')],
              localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
              home: const Gate(),
            ),
          ),
        ),
      );
}

class Gate extends StatelessWidget {
  const Gate({super.key});
  @override
  Widget build(BuildContext context) {
    final s = SessionScope.of(context);
    if (!s.ready) return const Scaffold(backgroundColor: MColors.night, body: Center(child: CrownMark(size: 60)));
    if (!s.loggedIn) return const LoginScreen();
    if (!s.active) return const PendingStore();
    return const PartnerShell();
  }
}

/// Store not active yet (pending review / suspended / rejected): only documents and the profile are available,
/// exactly as the server allows.
class PendingStore extends StatelessWidget {
  const PendingStore({super.key});
  @override
  Widget build(BuildContext context) {
    final s = SessionScope.of(context);
    final st = '${s.store?['status']}';
    return Scaffold(
      appBar: AppBar(title: const MonarchWordmark(size: 18), actions: [IconButton(onPressed: s.logout, icon: const Icon(Icons.logout_rounded))]),
      body: RefreshIndicator(
        onRefresh: s.refresh,
        child: ListView(padding: const EdgeInsets.all(20), children: [
          Icon(st == 'pending' ? Icons.hourglass_top_rounded : Icons.block_rounded, size: 56, color: st == 'pending' ? MColors.gold : MColors.red),
          const SizedBox(height: 12),
          Text(
            st == 'pending'
                ? context.t('طلبك قيد المراجعة. ارفع وثائقك وأكمل ملف متجرك لتسريع الموافقة.', 'Your application is under review. Upload your documents and complete your profile to speed up approval.')
                : context.t('المتجر غير مفعّل حالياً ($st). تواصل مع دعم MONARCH.', 'The store is not active ($st). Please contact MONARCH support.'),
            textAlign: TextAlign.center,
            style: const TextStyle(fontSize: 15, height: 1.6),
          ),
          const SizedBox(height: 20),
          if (s.isOwner) FilledButton.icon(onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const DocumentsScreen())), icon: const Icon(Icons.upload_file), label: Text(context.t('الوثائق', 'Documents'))),
          const SizedBox(height: 8),
          OutlinedButton.icon(onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const StoreScreen())), icon: const Icon(Icons.storefront_outlined), label: Text(context.t('ملف المتجر', 'Store profile'))),
          TextButton(onPressed: s.refresh, child: Text(context.t('تحديث الحالة', 'Refresh status'))),
        ]),
      ),
    );
  }
}

const dashNavKey = ValueKey<String>('dash-nav');
const dashBurgerKey = ValueKey<String>('dash-burger');

class _NavItem {
  const _NavItem(this.icon, this.label, this.page);
  final String icon;
  final String label;
  final Widget page;
}

class PartnerShell extends StatefulWidget {
  const PartnerShell({super.key});
  @override
  State<PartnerShell> createState() => _PartnerShellState();
}

class _PartnerShellState extends State<PartnerShell> {
  int _i = 0;
  bool _open = false;

  List<_NavItem> _items(BuildContext context, MerchantSession s) => [
        if (s.can('reports.view')) _NavItem('grid', context.t('الرئيسية', 'Home'), const OverviewScreen()),
        if (s.can('redeem')) _NavItem('qr', context.t('مسح', 'Scan'), const ScanScreen()),
        if (s.can('offers.manage')) _NavItem('tag', context.t('العروض', 'Offers'), const OffersScreen()),
        if (s.can('branches.manage')) _NavItem('store', context.t('الفروع', 'Branches'), const BranchesScreen()),
        if (s.can('store.edit')) _NavItem('store', context.t('ملف المتجر', 'Store profile'), const StoreScreen()),
        if (s.isOwner) _NavItem('users', context.t('الموظفون والصلاحيات', 'Employees & permissions'), const EmployeesScreen()),
        if (s.isOwner) _NavItem('list', context.t('الوثائق', 'Documents'), const DocumentsScreen()),
        if (s.can('reports.view')) _NavItem('chart', context.t('التقارير والمالية', 'Reports & finance'), const ReportsScreen()),
        if (s.can('claims.view')) _NavItem('ticket', context.t('سجل الكوبونات', 'Coupon history'), const ClaimsScreen()),
        if (s.can('reviews.reply')) _NavItem('star', context.t('التقييمات', 'Reviews'), const ReviewsScreen()),
        if (s.can('support')) _NavItem('chat', context.t('الرسائل والدعم', 'Messages & support'), const TicketsScreen()),
        _NavItem('menu', context.t('المزيد', 'More'), const MoreScreen()),
      ];

  @override
  Widget build(BuildContext context) {
    final s = SessionScope.of(context);
    final items = _items(context, s);
    final i = _i.clamp(0, items.length - 1);
    final wide = MediaQuery.sizeOf(context).width >= 980;
    final rtl = Directionality.of(context) == TextDirection.rtl;
    final name = context.isAr ? '${s.store?['name_ar']}' : '${s.store?['name_en'] ?? s.store?['name_ar']}';
    final nav = _DashNav(
      items: items,
      index: i,
      onSelect: (v) => setState(() {
        _i = v;
        _open = false;
      }),
    );
    final body = Column(children: [
      SizedBox(
        height: 68,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 8),
          child: Row(children: [
            if (!wide)
              IconButton(
                key: dashBurgerKey,
                tooltip: context.t('القائمة', 'Menu'),
                onPressed: () => setState(() => _open = true),
                icon: const MIcon('menu', size: 22),
              ),
            const MonarchWordmark(size: 16),
            const Spacer(),
            Flexible(child: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: MColors.text3))),
            const SizedBox(width: 12),
          ]),
        ),
      ),
      Expanded(child: items[i].page),
    ]);
    return Scaffold(
      body: Stack(children: [
        Padding(padding: EdgeInsetsDirectional.only(start: wide ? 256 : 0), child: body),
        if (wide)
          PositionedDirectional(start: 0, top: 0, bottom: 0, width: 256, child: nav)
        else ...[
          Positioned.fill(
            child: IgnorePointer(
              ignoring: !_open,
              child: AnimatedOpacity(
                opacity: _open ? 1 : 0,
                duration: MMotion.drawer,
                curve: MMotion.curve,
                child: GestureDetector(onTap: () => setState(() => _open = false), child: const ColoredBox(color: Color(0x8C0D0D1A))),
              ),
            ),
          ),
          AnimatedSlide(
            offset: _open ? Offset.zero : Offset(rtl ? 1 : -1, 0),
            duration: MMotion.drawer,
            curve: MMotion.curve,
            child: Align(
              alignment: AlignmentDirectional.centerStart,
              child: IgnorePointer(ignoring: !_open, child: SizedBox(width: 256, height: MediaQuery.sizeOf(context).height, child: nav)),
            ),
          ),
        ],
      ]),
    );
  }
}

class _DashNav extends StatelessWidget {
  const _DashNav({required this.items, required this.index, required this.onSelect});
  final List<_NavItem> items;
  final int index;
  final ValueChanged<int> onSelect;
  @override
  Widget build(BuildContext context) {
    final s = SessionScope.of(context);
    final settings = SettingsScope.of(context);
    return ColoredBox(
      key: dashNavKey,
      color: MColors.night,
      child: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(12, 18, 12, 18),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Padding(padding: EdgeInsets.fromLTRB(8, 4, 8, 16), child: MonarchWordmark(size: 16, color: Colors.white)),
          Text(context.t('الإدارة', 'MANAGE'), style: TextStyle(color: Colors.white.withValues(alpha: .45), fontSize: 10.5, letterSpacing: 1.4, fontWeight: FontWeight.w600)),
          const SizedBox(height: 8),
          for (var n = 0; n < items.length; n++)
            Padding(
              padding: const EdgeInsets.only(bottom: 4),
              child: Material(
                color: n == index ? const Color(0xF27C3CEC) : Colors.transparent,
                borderRadius: BorderRadius.circular(12),
                child: InkWell(
                  borderRadius: BorderRadius.circular(12),
                  onTap: () => onSelect(n),
                  child: SizedBox(
                    height: 42,
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      child: Row(children: [
                        MIcon(items[n].icon, size: 18, color: Colors.white.withValues(alpha: n == index ? 1 : .72)),
                        const SizedBox(width: 10),
                        Expanded(child: Text(items[n].label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: Colors.white.withValues(alpha: n == index ? 1 : .78), fontSize: 13.5, fontWeight: n == index ? FontWeight.w600 : FontWeight.w500))),
                      ]),
                    ),
                  ),
                ),
              ),
            ),
          const SizedBox(height: 12),
          Material(
            color: Colors.transparent,
            child: InkWell(
              onTap: () => settings.setLang(settings.lang == 'ar' ? 'en' : 'ar'),
              child: SizedBox(
                height: 42,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Row(children: [
                    Expanded(child: Text(context.t('اللغة', 'Language'), style: const TextStyle(color: Colors.white, fontSize: 13))),
                    Text(settings.lang == 'ar' ? 'EN' : 'ع', style: const TextStyle(color: MColors.gold2)),
                  ]),
                ),
              ),
            ),
          ),
          Material(
            color: Colors.transparent,
            child: InkWell(
              onTap: () async {
                if (await context.confirm(context.t('تسجيل الخروج من هذا الجهاز؟', 'Sign out of this device?'))) await s.logout();
              },
              child: SizedBox(
                height: 42,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  child: Align(alignment: AlignmentDirectional.centerStart, child: Text(context.t('تسجيل الخروج', 'Sign out'), style: const TextStyle(color: MColors.gold2, fontSize: 13))),
                ),
              ),
            ),
          ),
        ]),
        ),
      ),
    );
  }
}
