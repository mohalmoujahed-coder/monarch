import 'dart:async';

import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/chrome.dart';
import '../../core/models.dart';
import '../../core/refresh.dart';
import '../../core/scope.dart';
import '../account/notifications_screen.dart';
import '../catalog/cards.dart';
import '../catalog/section_screen.dart';

const _phrasesAr = ['ابحث عن مطعم، كافيه أو منتج', 'جرّب: مشاوي مشكلة', 'جرّب: عطور فاخرة', 'جرّب: قهوة مختصة', 'جرّب: كنافة بالفستق'];
const _phrasesEn = ['Search restaurants, cafés or products', 'Try: mixed grill', 'Try: luxury perfume', 'Try: specialty coffee', 'Try: pistachio kunafa'];
const _worldIcon = {'restaurants': 'utensils', 'cafes': 'coffee', 'products': 'bag', 'tourism': 'compass', 'exclusive': 'crown'};

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    final cat = store.catalog!;
    final now = DateTime.now().millisecondsSinceEpoch;
    final live = cat.offers.where((o) => o.endsAt > now).toList();
    final sections = cat.sections.where((s) => s['visible'] != false).toList();
    Offer? bestOf(Vendor v) {
      final list = live.where((o) => o.v == v.id).toList()..sort((a, b) => b.pct.compareTo(a.pct));
      return list.isEmpty ? null : list.first;
    }

    final exclusive = live.where((o) => o.tags.contains('exclusive')).toList();
    final popular = live.where((o) => o.tags.contains('popular')).toList()..sort((a, b) => b.sold.compareTo(a.sold));
    final featured = live.where((o) => o.tags.contains('featured')).toList();
    final hero = featured.isNotEmpty ? featured : live.take(3).toList();
    final ending = live.where((o) => o.endingSoon).toList()..sort((a, b) => a.endsAt.compareTo(b.endsAt));
    final banners = cat.banners.where((b) => b.placement == null || b.placement == 'home').toList();
    final loc = store.locality;
    List<Offer> near = const [];
    if (loc != null && store.geo != null) {
      final path = store.geo!.path(loc);
      final scope = path.length >= 2 ? store.geo!.descendants(path[path.length - 2].id) : {loc};
      final seen = <String>{};
      near = live.where((o) {
        final v = cat.vendorOf(o);
        if (v == null || !scope.contains(v.loc) || !seen.add(v.id)) return false;
        return true;
      }).take(4).toList();
    }
    final area = loc == null ? context.t('اختر منطقتك', 'Choose your area') : store.geo!.label(loc, context.isAr);

    return MRefresh(
      onRefresh: () => monarchRefresh(context),
      child: CustomScrollView(slivers: [
      SliverToBoxAdapter(child: _Brand(unread: store.unread)),
      SliverToBoxAdapter(child: _Location(label: area)),
      const SliverToBoxAdapter(child: _SearchBar()),
      if (hero.isNotEmpty) SliverToBoxAdapter(child: _Hero(hero)),
      SliverToBoxAdapter(child: _Worlds(sections)),
      if (exclusive.isNotEmpty) SliverToBoxAdapter(child: _Exclusive(exclusive)),
      if (popular.isNotEmpty)
        SliverToBoxAdapter(
          child: _Band(
            icon: 'flame',
            title: context.t('الأكثر طلباً', 'Most wanted'),
            sub: context.t('ما يحبه الجميع هذا الأسبوع', 'What everyone loves this week'),
            onAll: () => CustomerTab.of(context).select(1),
            child: SizedBox(height: 248, child: _HList(itemCount: popular.take(6).length, itemBuilder: (i) => OfferCard(popular[i], rank: i + 1))),
          ),
        ),
      if (banners.isNotEmpty) SliverToBoxAdapter(child: _Promos(banners)),
      for (final s in sections) SliverToBoxAdapter(child: _SectionBand(s, live, bestOf)),
      SliverToBoxAdapter(
        child: _Band(
          icon: 'nav',
          title: context.t('عروض قريبة منك', 'Offers near you'),
          sub: area,
          child: near.isEmpty
              ? Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 18),
                  child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(horizontal: 22, vertical: 26),
                    decoration: BoxDecoration(color: MColors.surface2Of(context), borderRadius: BorderRadius.circular(24)),
                    child: Column(children: [
                      const CrownMark(size: 34),
                      const SizedBox(height: 8),
                      Text(context.t('MONARCH قادمة قريباً إلى منطقتك', 'MONARCH is coming to your area'), textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                      const SizedBox(height: 6),
                      Text(context.t('نعمل مع أفضل الأماكن في مدينتك.', 'We are working with the best places in your city.'), textAlign: TextAlign.center, style: TextStyle(color: MColors.faintOf(context), fontSize: 13, height: 1.7)),
                    ]),
                  ),
                )
              : Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 18),
                  child: Column(children: [for (final o in near) ...[RowOffer(o), const SizedBox(height: 12)]]),
                ),
        ),
      ),
      if (ending.isNotEmpty)
        SliverToBoxAdapter(
          child: _Band(
            icon: 'clock',
            title: context.t('تنتهي قريباً', 'Ending soon'),
            sub: context.t('سارع قبل انتهاء الوقت', 'Before the clock runs out'),
            child: SizedBox(height: 248, child: _HList(itemCount: ending.length, itemBuilder: (i) => OfferCard(ending[i], countdown: true))),
          ),
        ),
      const SliverToBoxAdapter(child: _Signature()),
      SliverToBoxAdapter(child: SizedBox(height: CustomerChrome.tabClearance(context))),
    ]),
    );
  }
}

class _Brand extends StatelessWidget {
  const _Brand({required this.unread});
  final int unread;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(18, 8, 18, 0),
        child: SizedBox(
          height: 48,
          child: Row(children: [
            const CrownMark(size: 30),
            const SizedBox(width: 10),
            const MonarchWordmark(size: 19),
            const Spacer(),
            IconButton(
              tooltip: context.t('الإشعارات', 'Notifications'),
              onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const NotificationsScreen())),
              icon: Badge(isLabelVisible: unread > 0, label: Text('$unread'), backgroundColor: MColors.gold, child: const MIcon('bell', size: 22)),
            ),
          ]),
        ),
      );
}

class _Location extends StatelessWidget {
  const _Location({required this.label});
  final String label;
  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 8, 18, 0),
      child: InkWell(
        onTap: store.geo == null
            ? null
            : () async {
                final n = await pickGeo(context, store.geo!);
                if (n != null) {
                  await store.setLocality(n.id);
                  store.track('set_location', null);
                }
              },
        child: Row(children: [
          Container(width: 32, height: 32, alignment: Alignment.center, decoration: BoxDecoration(color: MColors.purpleSoftOf(context), borderRadius: BorderRadius.circular(11)), child: MIcon('pin', size: 16, color: MColors.darkOf(context) ? const Color(0xFFB596F7) : MColors.purple)),
          const SizedBox(width: 10),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(context.t('موقعك الحالي', 'Your location'), style: TextStyle(fontSize: 11, color: MColors.faintOf(context))),
              Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600)),
            ]),
          ),
          MIcon('down', size: 16, color: MColors.mutedOf(context)),
        ]),
      ),
    );
  }
}

class _SearchBar extends StatefulWidget {
  const _SearchBar();
  @override
  State<_SearchBar> createState() => _SearchBarState();
}

class _SearchBarState extends State<_SearchBar> {
  int _i = 0;
  Timer? _t;
  @override
  void initState() {
    super.initState();
    _t = Timer.periodic(const Duration(milliseconds: 2800), (_) {
      if (mounted) setState(() => _i++);
    });
  }

  @override
  void dispose() {
    _t?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final phrases = context.isAr ? _phrasesAr : _phrasesEn;
    final phrase = phrases[_i % phrases.length];
    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 12, 18, 10),
      child: Material(
        color: MColors.surface2Of(context),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: BorderSide(color: MColors.lineOf(context))),
        child: InkWell(
          borderRadius: BorderRadius.circular(18),
          onTap: () => CustomerTab.of(context).select(1),
          child: SizedBox(
            height: 54,
            child: Row(children: [
              const SizedBox(width: 16),
              MIcon('search', size: 20, color: MColors.faintOf(context)),
              const SizedBox(width: 10),
              Expanded(
                child: ClipRect(
                  child: AnimatedSwitcher(
                    duration: const Duration(milliseconds: 350),
                    switchInCurve: MMotion.curve,
                    transitionBuilder: (child, anim) => SlideTransition(position: Tween<Offset>(begin: const Offset(0, .6), end: Offset.zero).animate(anim), child: FadeTransition(opacity: anim, child: child)),
                    child: Align(key: ValueKey(phrase), alignment: AlignmentDirectional.centerStart, child: Text(phrase, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: MColors.faintOf(context), fontSize: 14))),
                  ),
                ),
              ),
              Container(
                width: 40,
                height: 40,
                margin: const EdgeInsetsDirectional.only(end: 7),
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF7C3CEC), Color(0xFF3E128F)]),
                  borderRadius: BorderRadius.circular(13),
                  border: Border.all(color: MColors.gold.withValues(alpha: .5)),
                  boxShadow: [BoxShadow(color: MColors.purple.withValues(alpha: .32), blurRadius: 10, offset: const Offset(0, 4))],
                ),
                child: const MIcon('filter', size: 17, strokeWidth: 1.85, color: Colors.white),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

class _Hero extends StatefulWidget {
  const _Hero(this.offers);
  final List<Offer> offers;
  @override
  State<_Hero> createState() => _HeroState();
}

class _HeroState extends State<_Hero> with SingleTickerProviderStateMixin {
  int _i = 0;
  Timer? _t;
  AnimationController? _bar;
  @override
  void initState() {
    super.initState();
    if (widget.offers.length < 2) return;
    if (CustomerChrome.playSplash) {
      _bar = AnimationController(vsync: this, duration: const Duration(milliseconds: 5200))
        ..addStatusListener((s) {
          if (s == AnimationStatus.completed && mounted) {
            setState(() => _i = (_i + 1) % widget.offers.length);
            _bar!.forward(from: 0);
          }
        })
        ..forward();
    } else {
      _t = Timer.periodic(const Duration(milliseconds: 5200), (_) {
        if (mounted) setState(() => _i = (_i + 1) % widget.offers.length);
      });
    }
  }

  @override
  void dispose() {
    _t?.cancel();
    _bar?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final o = widget.offers[_i % widget.offers.length];
    final v = StoreScope.of(context).catalog?.vendorOf(o);
    final tag = v == null ? '' : context.tr(v.tagline);
    return Padding(
      padding: const EdgeInsets.fromLTRB(18, 6, 18, 4),
      child: SizedBox(
        height: 238,
        child: DecoratedBox(
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(28), boxShadow: MColors.sh2(context)),
          child: ClipRRect(
          borderRadius: BorderRadius.circular(28),
          child: Stack(fit: StackFit.expand, children: [
            AnimatedSwitcher(
              duration: const Duration(milliseconds: 900),
              switchInCurve: MMotion.curve,
              child: GestureDetector(key: ValueKey(o.id), onTap: () => openOffer(context, o), child: NetImg(o.img, tint: MColors.night)),
            ),
            const DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0x000A0618), Color(0x590A0618), Color(0xEB0A0618)], stops: [0.25, 0.5, 1]))),
            PositionedDirectional(
              start: 20,
              end: 20,
              bottom: 30,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  const MIcon('crown', size: 12, color: MColors.gold2),
                  const SizedBox(width: 6),
                  Text((v == null ? 'MONARCH' : context.tr(v.name)).toUpperCase(), style: const TextStyle(fontFamily: MonarchTheme.latin, color: MColors.gold2, fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: 1.4)),
                ]),
                const SizedBox(height: 6),
                Text(context.tr(o.title), maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 24, fontWeight: FontWeight.w700, height: 1.3)),
                const SizedBox(height: 4),
                Text(tag.isEmpty ? context.t('خصم ${o.pct}%', '${o.pct}% off') : context.t('خصم ${o.pct}% · $tag', '-${o.pct}% · $tag'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xC7FFFFFF), fontSize: 13)),
                const SizedBox(height: 12),
                Container(
                  height: 34,
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  decoration: BoxDecoration(color: const Color(0x24FFFFFF), borderRadius: BorderRadius.circular(11), border: Border.all(color: const Color(0x33FFFFFF))),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Text(context.t('احصل على العرض', 'Get this offer'), style: const TextStyle(color: Colors.white, fontSize: 12.5, fontWeight: FontWeight.w600)),
                    const SizedBox(width: 6),
                    const MIcon('fwd', size: 14, color: Colors.white),
                  ]),
                ),
              ]),
            ),
            PositionedDirectional(
              start: 20,
              end: 20,
              bottom: 14,
              child: AnimatedBuilder(
                animation: _bar ?? const AlwaysStoppedAnimation(1),
                builder: (context, _) => Row(children: [
                  for (var k = 0; k < widget.offers.length; k++)
                    Expanded(
                      child: Container(
                        height: 3,
                        margin: const EdgeInsets.symmetric(horizontal: 2),
                        alignment: AlignmentDirectional.centerStart,
                        decoration: BoxDecoration(color: Colors.white.withValues(alpha: .25), borderRadius: BorderRadius.circular(2)),
                        child: FractionallySizedBox(
                          widthFactor: k == _i % widget.offers.length ? (_bar?.value ?? 1) : (k < _i % widget.offers.length ? 1 : 0),
                          child: const DecoratedBox(decoration: BoxDecoration(color: MColors.gold2, borderRadius: BorderRadius.all(Radius.circular(2)))),
                        ),
                      ),
                    ),
                ]),
              ),
            ),
          ]),
        ),
        ),
      ),
    );
  }
}

class _Worlds extends StatelessWidget {
  const _Worlds(this.sections);
  final List sections;
  @override
  Widget build(BuildContext context) {
    final keys = [...sections.map((s) => '${s['key']}'), 'exclusive'];
    return SizedBox(
      height: 76,
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.fromLTRB(18, 14, 18, 0),
        child: Row(children: [
          for (final k in keys) ...[
            const SizedBox(width: 10),
            Builder(builder: (c) {
              final sec = k == 'exclusive' ? null : sections.firstWhere((s) => s['key'] == k);
              final label = k == 'exclusive' ? context.t('حصري', 'Exclusive') : (context.isAr ? '${sec['ar']}' : '${sec['en']}');
              final typed = k == 'exclusive' ? const <Offer>[] : StoreScope.of(context).catalog!.offersOfType(sectionType[k] ?? '');
              final offer = typed.isEmpty ? null : typed.first;
              return Container(
                decoration: BoxDecoration(borderRadius: BorderRadius.circular(18), boxShadow: MColors.sh1(context)),
                child: Material(
                color: Theme.of(context).colorScheme.surface,
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18), side: BorderSide(color: MColors.lineOf(context))),
                child: InkWell(
                  borderRadius: BorderRadius.circular(18),
                  onTap: () {
                    if (k == 'exclusive') {
                  final target = _Exclusive.anchor.currentContext;
                  if (target != null) Scrollable.ensureVisible(target, duration: const Duration(milliseconds: 550), curve: MMotion.curve, alignment: 0.08);
                  return;
                }
                    Navigator.of(context).push(MaterialPageRoute(builder: (_) => SectionScreen(sectionKey: k)));
                  },
                  child: Container(
                    height: 52,
                    padding: const EdgeInsetsDirectional.only(start: 5, end: 16),
                    child: Row(children: [
                      ClipRRect(
                        borderRadius: BorderRadius.circular(14),
                        child: SizedBox(
                          width: 42,
                          height: 42,
                          child: Stack(fit: StackFit.expand, children: [
                            NetImg(offer?.img, tint: MColors.section(k)),
                            ColoredBox(color: k == 'exclusive' ? const Color(0xBF3E128F) : const Color(0x590D0D1A), child: Center(child: MIcon(_worldIcon[k] ?? 'grid', size: 16, color: k == 'exclusive' ? MColors.gold2 : Colors.white))),
                          ]),
                        ),
                      ),
                      const SizedBox(width: 9),
                      Text(label, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
                    ]),
                  ),
                ),
                ),
              );
            }),
          ],
        ]),
      ),
    );
  }
}

class _Exclusive extends StatelessWidget {
  const _Exclusive(this.offers);
  final List<Offer> offers;
  static final anchor = GlobalKey();
  @override
  Widget build(BuildContext context) {
    final dark = MColors.darkOf(context);
    return Container(
        margin: const EdgeInsets.fromLTRB(10, 26, 10, 0),
        padding: const EdgeInsets.fromLTRB(0, 24, 0, 16),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(32),
          gradient: dark
              ? const RadialGradient(center: Alignment(1, -1), radius: 1.2, colors: [Color(0xFF3A1580), Color(0xFF1A0A3A), Color(0xFF0D0D1A)], stops: [0, 0.45, 1])
              : const RadialGradient(center: Alignment(1, -1), radius: 1.2, colors: [Color(0xFFF1EAFD), Color(0xFFFAF8FF), Color(0xFFFFFFFF)], stops: [0, 0.45, 1]),
          border: dark ? null : Border.all(color: MColors.gold.withValues(alpha: .22)),
          boxShadow: dark
              ? const [BoxShadow(color: Color(0xCC3E128F), blurRadius: 60, offset: Offset(0, 30), spreadRadius: -30)]
              : MColors.sh1(context),
        ),
        child: Column(key: anchor, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                const MIcon('crown', size: 18, color: MColors.gold),
                const SizedBox(width: 8),
                Flexible(child: Text(context.t('العروض الحصرية', 'Exclusive offers'), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: dark ? Colors.white : MColors.night, fontSize: 20, fontWeight: FontWeight.w700))),
              ]),
              const SizedBox(height: 4),
              Text(context.t('مختارة بعناية لأعضاء MONARCH', 'Curated for MONARCH members'), style: TextStyle(color: dark ? Colors.white.withValues(alpha: .62) : MColors.faintOf(context), fontSize: 13)),
            ]),
          ),
          const SizedBox(height: 14),
          SizedBox(height: 336, child: _HList(pad: 16, gap: 14, itemCount: offers.length, itemBuilder: (i) => ExclusiveCard(offers[i]))),
        ]),
      );
  }
}

class _SectionBand extends StatelessWidget {
  const _SectionBand(this.section, this.live, this.bestOf);
  final Map section;
  final List<Offer> live;
  final Offer? Function(Vendor) bestOf;
  @override
  Widget build(BuildContext context) {
    final key = '${section['key']}';
    final name = context.isAr ? '${section['ar']}' : '${section['en']}';
    final cat = StoreScope.of(context).catalog!;
    final type = sectionType[key] ?? key;
    void open() => Navigator.of(context).push(MaterialPageRoute(builder: (_) => SectionScreen(sectionKey: key)));
    if (key == 'cafes') {
      final cards = cat.vendors.where((v) => v.type == 'cafe').map(bestOf).whereType<Offer>().toList();
      if (cards.isEmpty) return const SizedBox.shrink();
      return _Band(
        kind: key,
        title: name,
        sub: context.t('لحظات دافئة وقهوة مختارة', 'Warm moments, chosen coffee'),
        onAll: open,
        child: SizedBox(height: 214, child: _HList(itemCount: cards.length, gap: 12, itemBuilder: (i) => CafeMini(cards[i]))),
      );
    }
    if (key == 'products') {
      final cards = live.where((o) => cat.vendorOf(o)?.type == 'store').take(4).toList();
      if (cards.isEmpty) return const SizedBox.shrink();
      return _Band(
        title: name,
        sub: context.t('تسوّق الفخامة بخصومات حقيقية', 'Luxury, with real discounts'),
        onAll: open,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 18),
          child: GridView.count(crossAxisCount: 2, shrinkWrap: true, physics: const NeverScrollableScrollPhysics(), mainAxisSpacing: 16, crossAxisSpacing: 12, childAspectRatio: .62, children: [for (final o in cards) ProductMini(o)]),
        ),
      );
    }
    final cards = key == 'restaurants'
        ? cat.vendors.where((v) => v.type == 'restaurant').map(bestOf).whereType<Offer>().toList()
        : live.where((o) => cat.vendorOf(o)?.type == type).toList();
    if (cards.isEmpty) return const SizedBox.shrink();
    return _Band(
      kind: key,
      title: name,
      sub: key == 'restaurants' ? context.t('أطباق استثنائية بأسعار ملكية', 'Exceptional plates, royal prices') : context.t('ألعاب، منتجعات ومغامرات', 'Games, resorts and adventures'),
      onAll: open,
      child: SizedBox(height: 248, child: _HList(itemCount: cards.length, itemBuilder: (i) => OfferCard(cards[i], width: key == 'restaurants' ? 250 : 236))),
    );
  }
}

class _Promos extends StatelessWidget {
  const _Promos(this.items);
  final List<PromoBanner> items;
  @override
  Widget build(BuildContext context) {
    return SizedBox(
      height: 170,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.fromLTRB(18, 10, 18, 10),
        itemCount: items.length,
        separatorBuilder: (_, __) => const SizedBox(width: 12),
        itemBuilder: (c, i) {
          final b = items[i];
          final wide = items.length == 1;
          return SizedBox(
            width: wide ? MediaQuery.sizeOf(context).width - 36 : 300,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(26),
              child: InkWell(
                onTap: () => _open(context, b),
                child: Stack(fit: StackFit.expand, children: [
                  NetImg(b.mediaType == 'video' ? null : b.media, tint: MColors.night),
                  const DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(begin: AlignmentDirectional.centerStart, end: AlignmentDirectional.centerEnd, colors: [Color(0xC70D0D1A), Color(0x1A0D0D1A)]))),
                  Padding(
                    padding: const EdgeInsetsDirectional.fromSTEB(18, 16, 56, 16),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisAlignment: MainAxisAlignment.center, children: [
                      const Row(children: [
                        MIcon('sparkle', size: 12, color: MColors.gold2),
                        SizedBox(width: 4),
                        Text('MONARCH', style: TextStyle(fontFamily: MonarchTheme.latin, color: MColors.gold2, fontSize: 10, fontWeight: FontWeight.w600, letterSpacing: 1.6)),
                      ]),
                      const SizedBox(height: 4),
                      Text(context.tr(b.title), maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w700, height: 1.3)),
                      if (context.tr(b.sub).isNotEmpty) Text(context.tr(b.sub), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xB8FFFFFF), fontSize: 12.5)),
                    ]),
                  ),
                  const PositionedDirectional(bottom: 14, end: 14, child: DecoratedBox(decoration: BoxDecoration(color: Color(0x29FFFFFF), borderRadius: BorderRadius.all(Radius.circular(12))), child: SizedBox(width: 34, height: 34, child: Center(child: MIcon('fwd', size: 16, color: Colors.white))))),
                ]),
              ),
            ),
          );
        },
      ),
    );
  }

  void _open(BuildContext context, PromoBanner b) {
    final store = StoreScope.read(context);
    store.api.post('/public/events', {'events': [{'type': 'banner_click', 'banner': b.id}]}).catchError((_) => null);
    final l = b.link;
    if (l == null) return;
    final cat = store.catalog!;
    if (l['type'] == 'section') {
      Navigator.of(context).push(MaterialPageRoute(builder: (_) => SectionScreen(sectionKey: '${l['value']}')));
    } else if (l['type'] == 'offer') {
      final o = cat.offers.where((x) => x.id == '${l['value']}' || '${x.oid}' == '${l['value']}');
      if (o.isNotEmpty) openOffer(context, o.first);
    } else if (l['type'] == 'vendor') {
      final v = cat.vendorById['${l['value']}'];
      if (v != null) openVendor(context, v);
    }
  }
}

class _Band extends StatelessWidget {
  const _Band({required this.title, required this.child, this.sub, this.onAll, this.tone, this.icon, this.kind});
  final String title;
  final String? sub;
  final Widget child;
  final VoidCallback? onAll;
  final Color? tone;
  final String? icon;
  final String? kind;
  @override
  Widget build(BuildContext context) {
    final bg = tone ?? (kind == null ? null : MColors.bandOf(context, kind!));
    final titleColor = kind == null ? null : MColors.bandTitleOf(context, kind!);
    final subColor = kind == null ? MColors.faintOf(context) : MColors.bandSubOf(context, kind!);
    final dark = MColors.darkOf(context);
    final restaurants = kind == 'restaurants';
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(top: 26),
      padding: const EdgeInsets.only(top: 8, bottom: 8),
      decoration: restaurants
          ? BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: dark ? [const Color(0xFF1C130E), Theme.of(context).scaffoldBackgroundColor] : const [Color(0xFFFFF4EA), Color(0xFFFFFBF7)],
              ),
            )
          : BoxDecoration(color: bg),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(18, 8, 8, 10),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  if (icon != null) ...[MIcon(icon!, size: 18, color: MColors.gold), const SizedBox(width: 8)],
                  Flexible(child: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 19, fontWeight: FontWeight.w700, color: titleColor))),
                ]),
                if (sub != null) Text(sub!, style: TextStyle(color: subColor, fontSize: 13)),
              ]),
            ),
            if (onAll != null)
              TextButton(
                onPressed: onAll,
                style: TextButton.styleFrom(foregroundColor: kind == 'cafes' ? MColors.sectionAccent(context, kind) : MColors.accentOf(context)),
                child: Text(context.t('عرض الكل', 'See all')),
              ),
          ]),
        ),
        child,
      ]),
    );
  }
}

class _HList extends StatelessWidget {
  const _HList({required this.itemCount, required this.itemBuilder, this.pad = 18, this.gap = 14});
  final int itemCount;
  final Widget Function(int) itemBuilder;
  final double pad, gap;
  @override
  Widget build(BuildContext context) => ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.symmetric(horizontal: pad),
        itemCount: itemCount,
        separatorBuilder: (_, __) => SizedBox(width: gap),
        itemBuilder: (c, i) => itemBuilder(i),
      );
}

class _Signature extends StatelessWidget {
  const _Signature();
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 40),
        child: Opacity(
          opacity: .5,
          child: Column(children: [
            const CrownMark(size: 26),
            const SizedBox(height: 8),
            const MonarchWordmark(size: 15),
            const SizedBox(height: 8),
            Text('THE ULTIMATE OFFERS EXPERIENCE', style: TextStyle(fontFamily: MonarchTheme.latin, fontSize: 10, letterSpacing: 2, color: MColors.faintOf(context))),
          ]),
        ),
      );
}
