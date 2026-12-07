import 'dart:async';
import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/models.dart';
import '../../core/scope.dart';
import '../account/auth_screens.dart';
import 'offer_screen.dart';
import 'vendor_screen.dart';

void openOffer(BuildContext c, Offer o) => Navigator.of(c).push(MaterialPageRoute(builder: (_) => OfferScreen(offerId: o.id)));
void openVendor(BuildContext c, Vendor v) => Navigator.of(c).push(MaterialPageRoute(builder: (_) => VendorScreen(vendorId: v.id)));

/// Horizontal offer card from the reference `.o-card` (popular, restaurants, ending soon, section grids).
class OfferCard extends StatelessWidget {
  const OfferCard(this.offer, {super.key, this.width = 236, this.compact = false, this.countdown = false, this.rank});
  final Offer offer;
  final double width;
  final bool compact;
  final bool countdown;
  final int? rank;
  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    final v = store.catalog?.vendorOf(offer);
    final accent = MColors.sectionAccent(context, v?.type);
    final ar = context.isAr;
    return SizedBox(
      width: compact ? null : width,
      child: InkWell(
        onTap: () => openOffer(context, offer),
        borderRadius: BorderRadius.circular(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(
            height: 156,
            child: Stack(fit: StackFit.expand, children: [
              ClipRRect(borderRadius: BorderRadius.circular(20), child: NetImg(offer.img, small: true, tint: accent)),
              PositionedDirectional(top: 10, start: 10, child: _DiscountBadge(offer.pct, ar: ar, color: accent)),
              PositionedDirectional(top: 8, end: 8, child: _Heart(offer.id, glass: true)),
              if (countdown) PositionedDirectional(bottom: 10, start: 10, child: _CountdownChip(offer.endsAt, dark: true)),
              if (rank != null)
                PositionedDirectional(
                  bottom: -6,
                  end: 8,
                  child: Text('$rank', style: TextStyle(fontFamily: MonarchTheme.display, fontSize: 54, height: 1, fontWeight: FontWeight.w700, color: Colors.white.withValues(alpha: .95))),
                ),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 11, 4, 0),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(context.tr(offer.title), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600)),
              const SizedBox(height: 3),
              Row(children: [
                Expanded(child: Text(v == null ? '' : context.tr(v.name), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: MColors.faintOf(context)))),
                if (v != null && v.reviews > 0) Text(v.rating.toStringAsFixed(1), style: TextStyle(fontSize: 12, color: MColors.faintOf(context))),
              ]),
              const SizedBox(height: 5),
              _Price(offer, ar: ar, color: MColors.priceOf(context, v?.type)),
            ]),
          ),
        ]),
      ),
    );
  }
}

class ExclusiveCard extends StatelessWidget {
  const ExclusiveCard(this.offer, {super.key});
  final Offer offer;
  @override
  Widget build(BuildContext context) {
    final v = StoreScope.of(context).catalog?.vendorOf(offer);
    final ar = context.isAr;
    final dark = MColors.darkOf(context);
    final tag = context.t('حصري', 'Exclusive');
    final badge = Container(
      height: 28,
      padding: const EdgeInsets.symmetric(horizontal: 11),
      decoration: BoxDecoration(
        color: dark ? const Color(0x8C0D0D1A) : null,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: MColors.gold.withValues(alpha: dark ? .35 : .55)),
        gradient: dark ? null : const LinearGradient(colors: [Color(0xFFF2DEA6), Color(0xFFD6B46A)]),
      ),
      child: Row(children: [
        MIcon('star', size: 12, color: dark ? MColors.gold2 : const Color(0xFF2A1C05)),
        const SizedBox(width: 5),
        Text(tag, style: TextStyle(color: dark ? MColors.gold2 : const Color(0xFF2A1C05), fontSize: 12, fontWeight: FontWeight.w600)),
      ]),
    );
    if (!dark) {
      return SizedBox(
        width: 262,
        height: 336,
        child: DecoratedBox(
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(26), boxShadow: MColors.sh1(context)),
          child: Material(
          color: Theme.of(context).colorScheme.surface,
          elevation: 0,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(26), side: BorderSide(color: MColors.gold.withValues(alpha: .28))),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: () => openOffer(context, offer),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              SizedBox(
                height: 186,
                width: double.infinity,
                child: Stack(fit: StackFit.expand, children: [
                  NetImg(offer.img, tint: MColors.purple700),
                  PositionedDirectional(top: 12, start: 12, child: badge),
                  PositionedDirectional(top: 10, end: 10, child: _Heart(offer.id, glass: true)),
                ]),
              ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    if (v != null)
                      Row(children: [
                        VendorLogo(v, size: 26),
                        const SizedBox(width: 8),
                        Expanded(child: Text(context.tr(v.name), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: MColors.mutedOf(context), fontSize: 12.5))),
                      ]),
                    const SizedBox(height: 6),
                    Text(context.tr(offer.title), maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, height: 1.35, fontWeight: FontWeight.w700)),
                    const Spacer(),
                    Container(height: 1, color: MColors.gold.withValues(alpha: .22)),
                    const SizedBox(height: 10),
                    Row(children: [
                      Expanded(child: _Price(offer, ar: ar, color: MColors.priceOf(context, v?.type))),
                      const SizedBox(width: 4),
                      _DiscountBadge(offer.pct, ar: ar, gold: true),
                    ]),
                  ]),
                ),
              ),
            ]),
          ),
          ),
        ),
      );
    }
    return SizedBox(
      width: 262,
      height: 336,
      child: InkWell(
        onTap: () => openOffer(context, offer),
        borderRadius: BorderRadius.circular(26),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(26),
          child: Stack(fit: StackFit.expand, children: [
            NetImg(offer.img, tint: MColors.purple700),
            const DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0x0D0D081E), Color(0x800D081E), Color(0xF50D081E)], stops: [0.3, 0.55, 0.92]))),
            Padding(
              padding: const EdgeInsets.all(14),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  badge,
                  const Spacer(),
                  _Heart(offer.id, glass: true),
                ]),
                const Spacer(),
                if (v != null)
                  Row(children: [
                    VendorLogo(v, size: 26),
                    const SizedBox(width: 8),
                    Expanded(child: Text(context.tr(v.name), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xCCFFFFFF), fontSize: 12.5))),
                  ]),
                const SizedBox(height: 8),
                Text(context.tr(offer.title), maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 18, height: 1.4, fontWeight: FontWeight.w700)),
                const SizedBox(height: 12),
                Container(height: 1, color: MColors.gold.withValues(alpha: .22)),
                const SizedBox(height: 12),
                Row(children: [
                  Expanded(child: _Price(offer, ar: ar, light: true)),
                  const SizedBox(width: 4),
                  _DiscountBadge(offer.pct, ar: ar, gold: true),
                ]),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

class CafeMini extends StatelessWidget {
  const CafeMini(this.offer, {super.key});
  final Offer offer;
  @override
  Widget build(BuildContext context) {
    final v = StoreScope.of(context).catalog?.vendorOf(offer);
    return SizedBox(
      width: 158,
      height: 214,
      child: InkWell(
        onTap: () => openOffer(context, offer),
        borderRadius: BorderRadius.circular(22),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(22),
          child: Stack(fit: StackFit.expand, children: [
            NetImg(offer.img, tint: MColors.cafes),
            const DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0x0028180E), Color(0xE628180E)], stops: [0.4, 1]))),
            PositionedDirectional(top: 10, start: 10, child: Container(padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5), decoration: BoxDecoration(color: const Color(0xFFFBF4EA), borderRadius: BorderRadius.circular(9)), child: Text('${offer.pct}%', style: const TextStyle(color: Color(0xFF5A3A24), fontWeight: FontWeight.w700, fontSize: 12)))),
            PositionedDirectional(
              start: 12,
              end: 12,
              bottom: 12,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(v == null ? '' : context.tr(v.name), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w600)),
                Text(context.tr(offer.title), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xBFFFFFFF), fontSize: 11.5)),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

class ProductMini extends StatelessWidget {
  const ProductMini(this.offer, {super.key});
  final Offer offer;
  @override
  Widget build(BuildContext context) {
    final v = StoreScope.of(context).catalog?.vendorOf(offer);
    final ar = context.isAr;
    final save = offer.old - offer.price;
    return InkWell(
      onTap: () => openOffer(context, offer),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(
          child: Stack(fit: StackFit.expand, children: [
            ClipRRect(borderRadius: BorderRadius.circular(22), child: NetImg(offer.img, tint: MColors.products)),
            PositionedDirectional(top: 10, start: 10, child: _DiscountBadge(offer.pct, ar: ar)),
            PositionedDirectional(top: 8, end: 8, child: _Heart(offer.id)),
          ]),
        ),
        const SizedBox(height: 10),
        Text(v == null ? '' : context.tr(v.name), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, height: 1.2, color: MColors.faintOf(context))),
        Text(context.tr(offer.title), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, height: 1.35)),
        const SizedBox(height: 4),
        _Price(offer, ar: ar, color: MColors.priceOf(context, v?.type)),
        const SizedBox(height: 5),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
          decoration: BoxDecoration(color: MColors.saveBgOf(context), borderRadius: BorderRadius.circular(7)),
          child: Text(context.t('وفّر ${Fmt.number(save)}', 'Save ${Fmt.number(save)}'), style: TextStyle(color: MColors.saveOf(context), fontSize: 11, fontWeight: FontWeight.w600, height: 1.2)),
        ),
      ]),
    );
  }
}

class RowOffer extends StatelessWidget {
  const RowOffer(this.offer, {super.key, this.sibling = false});
  final Offer offer;

  /// Other offers from the same place: title, rating, price and discount — no store name.
  final bool sibling;
  @override
  Widget build(BuildContext context) {
    final v = StoreScope.of(context).catalog?.vendorOf(offer);
    final ar = context.isAr;
    final rated = v != null && v.reviews > 0 && v.rating > 0;
    final accent = MColors.sectionAccent(context, v?.type);
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(22),
        onTap: () => openOffer(context, offer),
        child: Ink(
          decoration: BoxDecoration(
            color: Theme.of(context).colorScheme.surface,
            borderRadius: BorderRadius.circular(22),
            border: Border.all(color: MColors.lineOf(context)),
            boxShadow: MColors.sh1(context),
          ),
          child: Padding(
            padding: const EdgeInsets.all(10),
            child: Row(children: [
              ClipRRect(borderRadius: BorderRadius.circular(16), child: SizedBox(width: 96, height: 104, child: NetImg(offer.img, tint: MColors.section(v?.type)))),
              const SizedBox(width: 13),
              Expanded(
                child: SizedBox(
                  height: 104,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    if (!sibling && v != null) Text(context.tr(v.name), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11.5, color: MColors.faintOf(context))),
                    Text(context.tr(offer.title), maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, height: 1.45)),
                    if (sibling) ...[
                      const SizedBox(height: 4),
                      Row(mainAxisSize: MainAxisSize.min, children: [
                        const MIcon('star', size: 13, color: MColors.gold, fill: true),
                        const SizedBox(width: 4),
                        Text(
                          rated ? v.rating.toStringAsFixed(1) : context.t('جديد', 'New'),
                          style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, fontFamily: rated ? MonarchTheme.latin : null),
                        ),
                      ]),
                    ],
                    const Spacer(),
                    Row(children: [
                      Expanded(child: _Price(offer, ar: ar, color: MColors.priceOf(context, v?.type), size: sibling ? 14.5 : 14)),
                      _DiscountBadge(offer.pct, ar: ar, soft: true, fg: accent, bg: accent.withValues(alpha: MColors.darkOf(context) ? .14 : .16)),
                    ]),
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

class _Heart extends StatelessWidget {
  const _Heart(this.id, {this.glass = false});
  final String id;
  final bool glass;
  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    final on = store.favs.contains(id);
    final idle = glass ? MColors.glassIconOf(context) : Theme.of(context).colorScheme.onSurface;
    final child = Container(
      width: 34,
      height: 34,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: glass ? MColors.glassOf(context) : Theme.of(context).colorScheme.surface.withValues(alpha: .9),
        shape: BoxShape.circle,
        boxShadow: glass ? null : MColors.sh1(context),
      ),
      child: MIcon('heart', size: 16, fill: on, color: on ? const Color(0xFFE0475B) : idle),
    );
    return GestureDetector(
      onTap: () async {
        if (!await requireAccount(context) || !context.mounted) return;
        StoreScope.read(context).toggleFav(id);
      },
      child: glass
          ? ClipOval(child: BackdropFilter(filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16), child: child))
          : child,
    );
  }
}

class _Price extends StatelessWidget {
  const _Price(this.offer, {required this.ar, this.light = false, this.color, this.size = 14});
  final Offer offer;
  final bool ar, light;
  final Color? color;
  final double size;
  @override
  Widget build(BuildContext context) => Row(children: [
        Flexible(child: Text(Fmt.money(offer.price, ar: ar), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w700, color: light ? MColors.gold2 : (color ?? MColors.priceOf(context)), fontSize: light ? 16 : size))),
        const SizedBox(width: 6),
        Text(Fmt.number(offer.old), style: TextStyle(fontSize: 12, color: light ? Colors.white.withValues(alpha: .45) : MColors.faintOf(context), decoration: TextDecoration.lineThrough)),
      ]);
}

class _DiscountBadge extends StatelessWidget {
  const _DiscountBadge(this.pct, {required this.ar, this.color, this.gold = false, this.soft = false, this.bg, this.fg});
  final int pct;
  final bool ar, gold, soft;
  final Color? color, bg, fg;
  @override
  Widget build(BuildContext context) {
    final background = gold ? MColors.gold : soft ? (bg ?? MColors.purpleSoftOf(context)) : (color ?? MColors.accentOf(context));
    final foreground = this.fg ?? (gold || !soft ? (gold ? const Color(0xFF2A1E06) : Colors.white) : MColors.accentOf(context));
    return Container(
      height: 26,
      padding: const EdgeInsets.symmetric(horizontal: 8),
      alignment: Alignment.center,
      decoration: BoxDecoration(color: background, borderRadius: BorderRadius.circular(9)),
      child: Text(ar ? 'خصم $pct%' : '-$pct%', style: TextStyle(color: foreground, fontSize: 11.5, fontWeight: FontWeight.w700)),
    );
  }
}

class _CountdownChip extends StatefulWidget {
  const _CountdownChip(this.endsAt, {this.dark = false});
  final int endsAt;
  final bool dark;
  @override
  State<_CountdownChip> createState() => _CountdownChipState();
}

class _CountdownChipState extends State<_CountdownChip> {
  Timer? _t;
  @override
  void initState() {
    super.initState();
    _t = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _t?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final diff = widget.endsAt - DateTime.now().millisecondsSinceEpoch;
    final safe = diff < 0 ? 0 : diff;
    final d = safe ~/ 86400000;
    final h = (safe % 86400000) ~/ 3600000;
    final m = (safe % 3600000) ~/ 60000;
    final s = (safe % 60000) ~/ 1000;
    final label = d > 0 ? (context.isAr ? '$d يوم · ${Fmt.two(h)}:${Fmt.two(m)}' : '${d}d · ${Fmt.two(h)}:${Fmt.two(m)}') : '${Fmt.two(h)}:${Fmt.two(m)}:${Fmt.two(s)}';
    final dark = widget.dark;
    final urgent = d == 0 && h < 12;
    final fg = dark ? (urgent ? const Color(0xFFFFB4B4) : Colors.white) : (urgent ? const Color(0xFFD23A3A) : MColors.mutedOf(context));
    final bg = dark ? const Color(0x9E0D0D1A) : (urgent ? const Color(0xFFFDECEC) : MColors.surface2Of(context));
    return Container(
      height: 26,
      padding: const EdgeInsets.symmetric(horizontal: 9),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(9)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        MIcon('clock', size: 13, color: fg),
        const SizedBox(width: 5),
        Text(label, style: TextStyle(fontFamily: MonarchTheme.latin, color: fg, fontSize: 12, fontWeight: FontWeight.w600)),
      ]),
    );
  }
}

/// Store row: logo, name, area, rating — the store keeps its own colour identity.
class VendorTile extends StatelessWidget {
  const VendorTile(this.v, {super.key});
  final Vendor v;
  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    final n = store.catalog?.offersOf(v.id).length ?? 0;
    return Material(
      color: Colors.transparent,
      child: InkWell(
        borderRadius: BorderRadius.circular(20),
        onTap: () => openVendor(context, v),
        child: Ink(
          padding: const EdgeInsetsDirectional.fromSTEB(12, 16, 16, 12),
          decoration: BoxDecoration(
            color: Theme.of(context).colorScheme.surface,
            borderRadius: BorderRadius.circular(20),
            border: Border.all(color: MColors.lineOf(context)),
            boxShadow: MColors.sh1(context),
          ),
          child: Row(children: [
            VendorLogo(v, size: 44),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(context.tr(v.name), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                const SizedBox(height: 2),
                Text(
                  v.reviews > 0 ? '${v.rating.toStringAsFixed(1)} · ${context.tr(v.area)}' : (n == 0 ? context.t('لا عروض حالياً', 'No offers now') : context.t('$n عروض', '$n offers')),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 12.5, color: MColors.faintOf(context)),
                ),
              ]),
            ),
            MIcon('fwd', size: 18, color: MColors.faintOf(context)),
          ]),
        ),
      ),
    );
  }
}

class VendorLogo extends StatelessWidget {
  const VendorLogo(this.v, {super.key, this.size = 44});
  final Vendor v;
  final double size;
  @override
  Widget build(BuildContext context) {
    if (v.logoImg != null) return NetImg(v.logoImg, width: size, height: size, radius: size / 3);
    final hex = (v.logo.length > 2 ? v.logo[2] : '#6C2BD9').toString().replaceAll('#', '');
    final c = Color(int.tryParse('FF$hex', radix: 16) ?? 0xFF6C2BD9);
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: c, borderRadius: BorderRadius.circular(size / 3)),
      child: Text(context.tr(v.logo), style: TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: size * .42)),
    );
  }
}

class OfferStrip extends StatelessWidget {
  const OfferStrip(this.offers, {super.key});
  final List<Offer> offers;
  @override
  Widget build(BuildContext context) => SizedBox(
        height: 248,
        child: ListView.separated(
          padding: const EdgeInsets.symmetric(horizontal: 16),
          scrollDirection: Axis.horizontal,
          itemCount: offers.length,
          separatorBuilder: (_, __) => const SizedBox(width: 12),
          itemBuilder: (c, i) => OfferCard(offers[i]),
        ),
      );
}

class OfferGrid extends StatelessWidget {
  const OfferGrid(this.offers, {super.key});
  final List<Offer> offers;
  @override
  Widget build(BuildContext context) => SliverPadding(
        padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
        sliver: SliverGrid(
          gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(maxCrossAxisExtent: 260, mainAxisExtent: 268, crossAxisSpacing: 12, mainAxisSpacing: 12),
          delegate: SliverChildBuilderDelegate((c, i) => OfferCard(offers[i], compact: true), childCount: offers.length),
        ),
      );
}
