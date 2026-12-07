import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:monarch_core/monarch_core.dart';

import 'core/push.dart';
import 'core/chrome.dart';
import 'core/scope.dart';
import 'core/store.dart';
import 'features/account/account_screen.dart';
import 'features/account/favorites_screen.dart';
import 'features/catalog/categories_screen.dart';
import 'features/catalog/search_screen.dart';
import 'features/home/home_screen.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  final settings = AppSettings();
  await settings.load();
  final store = AppStore(Api(tokenKey: 'monarch-customer-token'));
  runApp(MonarchApp(settings: settings, store: store));
}

class MonarchApp extends StatelessWidget {
  const MonarchApp({super.key, required this.settings, required this.store});
  final AppSettings settings;
  final AppStore store;
  @override
  Widget build(BuildContext context) => SettingsScope(
        settings: settings,
        child: StoreScope(
          store: store,
          child: ListenableBuilder(
            listenable: settings,
            builder: (c, _) => MaterialApp(
              title: 'MONARCH',
              debugShowCheckedModeBanner: false,
              theme: MonarchTheme.light(english: !settings.isAr),
              darkTheme: MonarchTheme.dark(english: !settings.isAr),
              themeMode: settings.theme,
              locale: settings.locale,
              supportedLocales: const [Locale('ar'), Locale('en')],
              localizationsDelegates: const [GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
              home: const Boot(),
            ),
          ),
        ),
      );
}

class Boot extends StatefulWidget {
  const Boot({super.key});
  @override
  State<Boot> createState() => _BootState();
}

class _BootState extends State<Boot> with WidgetsBindingObserver {
  bool _started = false;
  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_started) return;
    _started = true;
    final store = StoreScope.read(context);
    WidgetsBinding.instance.addObserver(this);
    store.start().then((_) {
      if (store.catalog != null) {
        store.track('app_open', null);
        Push.register(store.api);
      }
    });
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    final store = StoreScope.read(context);
    if (s == AppLifecycleState.paused) store.flush();
    if (s == AppLifecycleState.resumed && store.catalog != null) {
      store.loadCatalog().catchError((_) {});
      store.refreshMe().catchError((_) {});
    }
  }

  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    if (store.catalog != null) return CustomerChrome.playSplash ? const SplashGate(child: Shell()) : const Shell();
    if (store.error != null) return Scaffold(body: ErrorView(error: store.error!, onRetry: () => store.start()));
    return const Scaffold(
        backgroundColor: MColors.night,
        body: Center(
            child:
                Column(mainAxisSize: MainAxisSize.min, children: [CrownMark(size: 64), SizedBox(height: 18), MonarchWordmark(size: 24, color: Colors.white)])));
  }
}

class SplashGate extends StatefulWidget {
  const SplashGate({super.key, required this.child});
  final Widget child;
  @override
  State<SplashGate> createState() => _SplashGateState();
}

class _SplashGateState extends State<SplashGate> {
  bool _on = true;
  @override
  void initState() {
    super.initState();
    Future<void>.delayed(MMotion.splashHold, () {
      if (mounted) setState(() => _on = false);
    });
  }

  @override
  Widget build(BuildContext context) {
    return Stack(children: [
      widget.child,
      AnimatedOpacity(
        opacity: _on ? 1 : 0,
        duration: MMotion.splashExit,
        curve: MMotion.curve,
        child: IgnorePointer(ignoring: !_on, child: const _Splash()),
      ),
    ]);
  }
}

class _Splash extends StatefulWidget {
  const _Splash();
  @override
  State<_Splash> createState() => _SplashState();
}

class _SplashState extends State<_Splash> with SingleTickerProviderStateMixin {
  late final AnimationController _glow = AnimationController(vsync: this, duration: const Duration(milliseconds: 2000))..forward();
  @override
  void dispose() {
    _glow.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    const letters = ['M', 'O', 'N', 'A', 'R', 'C', 'H'];
    return Material(
      child: ColoredBox(
        color: const Color(0xFF0D0D1A),
        child: DecoratedBox(
          decoration: const BoxDecoration(gradient: RadialGradient(center: Alignment(0, -.1), radius: .9, colors: [Color(0xFF1A0B3B), Color(0xFF0D0D1A)])),
          child: Center(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              ScaleTransition(scale: CurvedAnimation(parent: _glow, curve: MMotion.curve), child: const CrownMark(size: 86)),
              const SizedBox(height: 18),
              Row(
                mainAxisSize: MainAxisSize.min,
                textDirection: TextDirection.ltr,
                children: [
                  for (var i = 0; i < letters.length; i++)
                    TweenAnimationBuilder<double>(
                      tween: Tween(begin: 0, end: 1),
                      duration: MMotion.splashExit,
                      curve: MMotion.curve,
                      builder: (c, v, _) => Opacity(
                        opacity: v,
                        child: Transform.translate(offset: Offset(0, 18 * (1 - v)), child: Text(letters[i], style: const TextStyle(fontFamily: MonarchTheme.display, fontSize: 34, letterSpacing: 6, color: Colors.white, fontWeight: FontWeight.w600))),
                      ),
                    ),
                ],
              ),
              const SizedBox(height: 18),
              const SizedBox(width: 140, height: 1, child: DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(colors: [Color(0x00000000), MColors.gold, Color(0x00000000)])))),
              const SizedBox(height: 18),
              Text('THE ULTIMATE OFFERS EXPERIENCE', style: TextStyle(fontFamily: MonarchTheme.latin, fontSize: 11, letterSpacing: 4, color: MColors.gold2.withValues(alpha: .75))),
            ]),
          ),
        ),
      ),
    );
  }
}

class Shell extends StatefulWidget {
  const Shell({super.key});
  @override
  State<Shell> createState() => _ShellState();
}

class _ShellState extends State<Shell> {
  int _i = 0;
  static const _pages = [HomeScreen(), SearchScreen(), CategoriesScreen(), FavoritesScreen(), AccountScreen()];
  static const _icons = ['home', 'compass', 'grid', 'heart', 'user'];
  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    if (store.catalog?.settings['maintenance'] == true) {
      return Scaffold(
          body: EmptyState(
              icon: Icons.construction_rounded,
              text: context.t('MONARCH في صيانة قصيرة — نعود خلال دقائق', 'MONARCH is under short maintenance — back in a few minutes')));
    }
    final labels = [
      context.t('الرئيسية', 'Home'),
      context.t('اكتشف', 'Discover'),
      context.t('التصنيفات', 'Categories'),
      context.t('المفضلة', 'Saved'),
      context.t('حسابي', 'Account'),
    ];
    final favs = store.favs.length;
    return CustomerTab(
      index: _i,
      select: (i) => setState(() => _i = i),
      child: Scaffold(
        body: Stack(children: [
          SafeArea(
            bottom: false,
            child: AnimatedSwitcher(
              duration: MMotion.tab,
              switchInCurve: MMotion.curve,
              child: KeyedSubtree(key: ValueKey(_i), child: _pages[_i]),
            ),
          ),
          PositionedDirectional(
            start: 14,
            end: 14,
            bottom: 14 + MediaQuery.paddingOf(context).bottom,
            child: _CustomerNav(
              key: customerNavKey,
              index: _i,
              labels: labels,
              icons: _icons,
              favs: favs,
              onSelect: (i) => setState(() => _i = i),
            ),
          ),
        ]),
      ),
    );
  }
}

class _CustomerNav extends StatelessWidget {
  const _CustomerNav({super.key, required this.index, required this.labels, required this.icons, required this.favs, required this.onSelect});
  final int index;
  final List<String> labels;
  final List<String> icons;
  final int favs;
  final ValueChanged<int> onSelect;
  @override
  Widget build(BuildContext context) {
    final dark = MColors.darkOf(context);
    final idle = dark ? Colors.white.withValues(alpha: .5) : MColors.text2;
    return DecoratedBox(
      decoration: BoxDecoration(
        color: dark ? const Color(0xE61A1A2E) : const Color(0xF5FFFFFF),
        borderRadius: BorderRadius.circular(26),
        border: Border.all(color: dark ? const Color(0x0FFFFFFF) : MColors.lineOf(context)),
        boxShadow: dark
            ? const [BoxShadow(color: Color(0x8C0D0D1A), blurRadius: 28, offset: Offset(0, 12))]
            : const [BoxShadow(color: Color(0x240D0D1A), blurRadius: 28, offset: Offset(0, 12), spreadRadius: -8)],
      ),
      child: SizedBox(
        height: 70,
        child: Row(children: [
          for (var i = 0; i < labels.length; i++)
            Expanded(
              child: GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () => onSelect(i),
                child: Stack(alignment: Alignment.center, children: [
                  if (i == index)
                    Positioned.fill(
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(4, 9, 4, 9),
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(18),
                            gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF7E40EE), Color(0xFF5A1FC0)]),
                          ),
                        ),
                      ),
                    ),
                  if (i == index) const Positioned(top: 8, child: SizedBox(width: 18, height: 3, child: DecoratedBox(decoration: BoxDecoration(color: MColors.gold, borderRadius: BorderRadius.all(Radius.circular(2)))))),
                  Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Stack(clipBehavior: Clip.none, children: [
                      MIcon(icons[i], size: 22, strokeWidth: i == index ? 2 : 1.7, color: i == index ? Colors.white : idle, fill: i == index && icons[i] == 'heart'),
                      if (icons[i] == 'heart' && favs > 0)
                        PositionedDirectional(
                          top: -5,
                          end: -8,
                          child: Container(
                            constraints: const BoxConstraints(minWidth: 16),
                            height: 16,
                            alignment: Alignment.center,
                            padding: const EdgeInsets.symmetric(horizontal: 4),
                            decoration: BoxDecoration(color: MColors.gold, borderRadius: BorderRadius.circular(8)),
                            child: Text('$favs', style: const TextStyle(fontFamily: MonarchTheme.latin, color: Color(0xFF1A1204), fontSize: 9.5, fontWeight: FontWeight.w700, height: 1)),
                          ),
                        ),
                    ]),
                    const SizedBox(height: 4),
                    Text(labels[i], style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w500, color: i == index ? Colors.white : idle)),
                  ]),
                ]),
              ),
            ),
        ]),
      ),
    );
  }
}
