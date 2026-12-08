import 'dart:async';
import 'dart:math' as math;
import 'dart:ui';

import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/chrome.dart';
import '../../core/models.dart';
import '../../core/refresh.dart';
import '../../core/scope.dart';
import '../account/auth_screens.dart';
import '../coupons/coupon_screen.dart';
import 'cards.dart';

class OfferScreen extends StatefulWidget {
  const OfferScreen({super.key, required this.offerId});
  final String offerId;
  @override
  State<OfferScreen> createState() => _OfferScreenState();
}

class _OfferScreenState extends State<OfferScreen> {
  bool _busy = false;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => StoreScope.read(context).track('offer_view', widget.offerId));
  }

  List<String> _lines(dynamic raw) {
    if (raw is List) return raw.map((e) => '$e'.trim()).where((e) => e.isNotEmpty).toList();
    if (raw is String) return raw.split('\n').map((e) => e.trim()).where((e) => e.isNotEmpty).toList();
    return const [];
  }

  List<String> _storedTerms(dynamic t) {
    if (t is List) return _lines(t);
    if (t is Map) {
      final raw = context.isAr ? t['ar'] : (t['en'] ?? t['ar']);
      final lines = _lines(raw);
      if (lines.isNotEmpty) return lines;
      if (!context.isAr) return _lines(t['ar']);
    }
    if (t is String) return _lines(t);
    return const [];
  }

  /// Same as HTML `descOf`: panel copy when present, otherwise the type template from data.js.
  String _detailOf(Offer o, Vendor? v) {
    final stored = o.desc == null ? '' : context.tr(o.desc).trim();
    if (stored.isNotEmpty) return stored;
    final title = context.tr(o.title);
    final name = v == null ? 'MONARCH' : context.tr(v.name);
    final ar = context.isAr;
    switch (v?.type) {
      case 'cafe':
        return ar
            ? '«$title» من $name. حبوب ومكونات مختارة، تحضير على يد فريق محترف، وأجواء دافئة تجعل كل زيارة لحظة هادئة تستحق التكرار.'
            : '“$title” from $name. Curated beans and ingredients, crafted by a skilled team, in a warm atmosphere that makes every visit a calm moment worth repeating.';
      case 'tourism':
        return ar
            ? '«$title» لدى $name. تجربة مختارة بعناية ضمن عالم السياحة والترفيه في MONARCH: أجواء راقية، خدمة محترفة، وذكريات تستحق المشاركة مع من تحب.'
            : '“$title” at $name. A carefully selected experience from MONARCH Tourism & Entertainment: refined ambience, professional service and memories worth sharing.';
      case 'store':
        return ar
            ? '«$title» من $name. منتج أصلي 100% بجودة استثنائية وتغليف فاخر، متوفر للاستلام من المتجر أو بالتوصيل السريع. الكمية محدودة ضمن عروض MONARCH.'
            : '“$title” by $name. 100% authentic, exceptional quality with premium packaging, available for in-store pickup or fast delivery. Limited quantity within MONARCH offers.';
      default:
        return ar
            ? 'استمتع بـ«$title» في $name. أطباق تُحضَّر طازجة يومياً من مكونات مختارة بعناية، تُقدَّم في أجواء راقية تليق بلحظاتك المميزة. السعر يشمل الخدمة والضريبة.'
            : 'Enjoy “$title” at $name. Dishes prepared fresh every day from carefully selected ingredients, served in a refined setting worthy of your special moments. Price includes service and tax.';
    }
  }

  /// Same as HTML `termsOf`: stored lines when the panel saved them, otherwise TERMS[type].
  List<String> _termsOf(Offer o, Vendor? v) {
    final stored = _storedTerms(o.terms);
    if (stored.isNotEmpty) return stored;
    final ar = context.isAr;
    switch (v?.type) {
      case 'tourism':
        return ar
            ? const ['يُرجى الحجز المسبق قبل 24 ساعة', 'صالح طوال أيام الأسبوع ضمن ساعات العمل', 'لا يمكن دمجه مع عروض أخرى', 'أبرز رمز العرض عند الوصول']
            : const ['Please book 24 hours in advance', 'Valid all week during opening hours', 'Cannot be combined with other offers', 'Show your offer code on arrival'];
      case 'cafe':
        return ar
            ? const ['صالح يومياً حتى الساعة 10 مساءً', 'يُستخدم مرة واحدة لكل مستخدم', 'لا يشمل خدمة التوصيل', 'أبرز الرمز عند الطلب']
            : const ['Valid daily until 10 PM', 'One use per member', 'Delivery not included', 'Show the code when ordering'];
      case 'store':
        return ar
            ? const ['الاستلام من المتجر أو التوصيل خلال 48 ساعة', 'ضمان أصالة المنتج 100%', 'إمكانية الاستبدال خلال 7 أيام', 'الكمية محدودة']
            : const ['In-store pickup or delivery within 48 hours', '100% authenticity guaranteed', 'Exchange within 7 days', 'Limited quantity'];
      default:
        return ar
            ? const ['يُقدَّم العرض داخل المطعم فقط', 'صالح يومياً من 12 ظهراً حتى 11 مساءً', 'لا يمكن دمجه مع عروض أخرى', 'يُرجى إبراز رمز العرض قبل الطلب']
            : const ['Valid for dine-in only', 'Valid daily from 12 PM to 11 PM', 'Cannot be combined with other offers', 'Show your offer code before ordering'];
    }
  }

  Future<void> _claim(Offer o) async {
    if (o.endsAt <= DateTime.now().millisecondsSinceEpoch) return;
    if (!await requireAccount(context) || !mounted) return;
    final store = StoreScope.read(context);
    setState(() => _busy = true);
    try {
      final code = await store.claim(o.id);
      if (!mounted) return;
      CouponScreen.show(context, code);
    } catch (e) {
      if (mounted) showMsg(context, errorText(context, e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    final cat = store.catalog!;
    final found = cat.offers.where((x) => x.id == widget.offerId);
    if (found.isEmpty) {
      return Scaffold(
          appBar: AppBar(),
          body: EmptyState(icon: Icons.local_offer_outlined, text: context.t('هذا العرض لم يعد متاحاً', 'This offer is no longer available')));
    }
    final o = found.first;
    final v = cat.vendorOf(o);
    final accent = MColors.sectionAccent(context, v?.type);
    final ar = context.isAr;
    final gallery = [o.img, ...o.gallery.map((e) => '$e')].whereType<String>().toSet().toList();
    final detail = _detailOf(o, v);
    final terms = _termsOf(o, v);
    final fav = store.favs.contains(o.id);
    final save = o.old - o.price;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final tone = switch (v?.type) {
      'restaurant' => dark ? const Color(0xFF120D0A) : const Color(0xFFFFF9F4),
      'cafe' => dark ? const Color(0xFF15100C) : const Color(0xFFF6EFE7),
      'tourism' => dark ? const Color(0xFF09110F) : const Color(0xFFF2F5F3),
      _ => dark ? const Color(0xFF0D0D1A) : const Color(0xFFF5F4F8),
    };
    final more = v == null ? const <Offer>[] : cat.offersOf(v.id).where((x) => x.id != o.id).toList();
    final galleryH = MediaQuery.sizeOf(context).height < 740 ? 320.0 : 400.0;
    return Scaffold(
      backgroundColor: tone,
      body: Stack(children: [
        MRefresh(
          onRefresh: () => monarchRefresh(context),
          child: CustomScrollView(slivers: [
          SliverToBoxAdapter(
            child: SizedBox(
              height: galleryH,
              child: Stack(fit: StackFit.expand, children: [
                PageView(children: [for (final g in gallery) NetImg(g, tint: accent)]),
                const DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0x59000000), Color(0x00000000), Color(0x40000000)], stops: [0, 0.3, 1]))),
              ]),
            ),
          ),
          SliverToBoxAdapter(
            child: Transform.translate(
              offset: const Offset(0, -30),
              child: Padding(
                padding: const EdgeInsets.only(bottom: 30),
                child: Container(
                decoration: BoxDecoration(color: tone, borderRadius: const BorderRadius.vertical(top: Radius.circular(30))),
                padding: const EdgeInsets.fromLTRB(18, 60, 18, 0),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  if (v != null) VendorTile(v),
                  if (v != null) const SizedBox(height: 18),
                  Text(context.tr(o.title), style: TextStyle(fontSize: ar ? 25 : 28, height: ar ? 1.4 : 1.25, fontWeight: FontWeight.w700, fontFamily: ar ? null : MonarchTheme.display)),
                  const SizedBox(height: 8),
                  Wrap(spacing: 14, runSpacing: 8, children: [
                    if (o.sold > 0) _Meta('ticket', context.t('استفاد ${Fmt.number(o.sold)} شخص', '${Fmt.number(o.sold)} claimed')),
                    if (o.left != null) _Meta('flame', context.t('متبقٍ ${o.left} فقط', 'Only ${o.left} left'), color: const Color(0xFFD23A3A)),
                  ]),
                  const SizedBox(height: 20),
                  _PriceCard(offer: o, accent: accent, ar: ar, save: save, type: v?.type),
                  const SizedBox(height: 28),
                  _BlockTitle('clock', context.t('ينتهي العرض خلال', 'This offer ends in'), accent),
                  const SizedBox(height: 12),
                  _CountdownBlocks(o.endsAt),
                  const SizedBox(height: 28),
                  _BlockTitle('info', context.t('تفاصيل العرض', 'Offer details'), accent),
                  const SizedBox(height: 12),
                  Text(detail, style: TextStyle(fontSize: 14.5, height: 1.9, color: MColors.mutedOf(context))),
                  const SizedBox(height: 28),
                  _BlockTitle('shield', context.t('شروط الاستخدام', 'Terms of use'), accent),
                  const SizedBox(height: 12),
                  for (var i = 0; i < terms.length; i++) ...[
                    _TermLine(text: terms[i], index: i, accent: accent, type: v?.type),
                    if (i != terms.length - 1) const SizedBox(height: 10),
                  ],
                  if (v != null) ...[
                    const SizedBox(height: 28),
                    _BlockTitle('pin', context.t('الفرع', 'Branch'), accent),
                    const SizedBox(height: 12),
                    const _MiniMap(),
                    const SizedBox(height: 12),
                    Row(children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(context.tr(v.area), style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 14)),
                          if (v.hours != null) Text(v.hours!, style: TextStyle(fontSize: 12, color: MColors.faintOf(context))),
                        ]),
                      ),
                      if (v.phone != null && v.phone!.isNotEmpty)
                        _SoftBtn('phone', context.t('اتصال', 'Call'), () => launchUrl(Uri.parse('tel:${v.phone}')), type: v.type),
                      if (v.lat != null && v.lng != null) ...[
                        const SizedBox(width: 8),
                        _SoftBtn('nav', context.t('الاتجاهات', 'Directions'), () => launchUrl(Uri.parse('https://www.google.com/maps/search/?api=1&query=${v.lat},${v.lng}'), mode: LaunchMode.externalApplication), type: v.type),
                      ],
                    ]),
                  ],
                  if (more.isNotEmpty) ...[
                    const SizedBox(height: 28),
                    _BlockTitle('tag', context.t('المزيد من ${v == null ? '' : context.tr(v.name)}', 'More from ${v == null ? '' : context.tr(v.name)}'), accent),
                    const SizedBox(height: 12),
                    for (final m in more) ...[RowOffer(m, sibling: true), const SizedBox(height: 12)],
                  ],
                  const SizedBox(height: 16),
                  Text(
                    context.t('يُستخدم الكوبون مرة واحدة فقط ويتحقق منه التاجر عبر مسح رمز QR من الخادم.', 'Each coupon can be used once; the merchant verifies it on our server by scanning its QR code.'),
                    style: TextStyle(fontSize: 12.5, color: MColors.faintOf(context), height: 1.5),
                  ),
                  SizedBox(height: CustomerChrome.claimClearance(context)),
                ]),
              ),
            ),
            ),
          ),
        ]),
        ),
        PositionedDirectional(
          top: MediaQuery.paddingOf(context).top + 8,
          start: 12,
          end: 12,
          child: Row(children: [
            _GlassBtn(icon: 'back', onTap: () => Navigator.of(context).maybePop()),
            const Spacer(),
            _GlassBtn(icon: 'heart', filled: fav, onTap: () async {
              final current = context;
              if (!await requireAccount(current) || !current.mounted) return;
              StoreScope.read(current).toggleFav(o.id);
            }),
          ]),
        ),
        PositionedDirectional(
          start: 12,
          end: 12,
          bottom: 12 + MediaQuery.paddingOf(context).bottom,
          child: DecoratedBox(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(24),
              boxShadow: [
                BoxShadow(
                  color: MColors.darkOf(context) ? const Color(0xB3000000) : const Color(0x590D0D1A),
                  blurRadius: 40,
                  offset: const Offset(0, 18),
                  spreadRadius: -12,
                ),
              ],
            ),
            child: ClipRRect(
            borderRadius: BorderRadius.circular(24),
            child: BackdropFilter(
              filter: ImageFilter.blur(sigmaX: 20, sigmaY: 20),
              child: Container(
            padding: const EdgeInsets.fromLTRB(18, 10, 10, 10),
            decoration: BoxDecoration(
              color: Theme.of(context).colorScheme.surface.withValues(alpha: .88),
              borderRadius: BorderRadius.circular(24),
              border: Border.all(color: MColors.lineOf(context)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [

              Expanded(
                child:
                 Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                  Text(context.t('السعر بعد الخصم', 'After discount'), style: TextStyle(fontSize: 11, color: MColors.faintOf(context))),
                  Text(Fmt.money(o.price, ar: ar), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontWeight: FontWeight.w700, fontSize: 17, color: accent)),
                ]),
              ),
               
              Flexible(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: AlignmentDirectional.centerEnd,
                  child: _PulseCta(
                    busy: _busy,
                    enabled: o.left != 0 && o.endsAt > DateTime.now().millisecondsSinceEpoch,
                    label: o.endsAt <= DateTime.now().millisecondsSinceEpoch
                        ? context.t('انتهى العرض', 'Offer ended')
                        : o.left == 0 ? context.t('نفدت الكمية', 'Sold out') : context.t('احصل على العرض', 'Get this offer'),
                    onPressed: o.left == 0 || o.endsAt <= DateTime.now().millisecondsSinceEpoch
                        ? null
                        : () async {
                            final current = context;
                            if (!await requireAccount(current) || !current.mounted) return;
                            final live = StoreScope.read(current).claims.where((c) => c['offer'] == o.id && c['status'] == 'claimed');
                            if (live.isNotEmpty) {
                              CouponScreen.show(current, '${live.first['code']}');
                            } else if (!_busy) {
                              _claim(o);
                            }
                          },
                  ),
                ),
              ),
            ]),
          ),
            ),
            ),
          ),
        ),
      ]),
    );
  }
}

/// Reference CTA: purple gradient, 54×18, two pulse rings, gift wiggle, tap scale .95.
class _PulseCta extends StatefulWidget {
  const _PulseCta({required this.label, required this.onPressed, required this.busy, required this.enabled});
  final String label;
  final VoidCallback? onPressed;
  final bool busy, enabled;
  @override
  State<_PulseCta> createState() => _PulseCtaState();
}

class _PulseCtaState extends State<_PulseCta> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 2400));
  bool _down = false;

  @override
  void initState() {
    super.initState();
    if (widget.onPressed != null) _c.repeat();
  }

  @override
  void didUpdateWidget(covariant _PulseCta old) {
    super.didUpdateWidget(old);
    if (widget.onPressed != null && !_c.isAnimating) _c.repeat();
    if (widget.onPressed == null && _c.isAnimating) _c.stop();
  }

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final on = widget.onPressed != null;
    return GestureDetector(
      onTapDown: on ? (_) => setState(() => _down = true) : null,
      onTapUp: on ? (_) => setState(() => _down = false) : null,
      onTapCancel: on ? () => setState(() => _down = false) : null,
      onTap: widget.onPressed,
      child: AnimatedScale(
        scale: _down ? .95 : 1,
        duration: const Duration(milliseconds: 200),
        curve: MMotion.curve,
        child: AnimatedBuilder(
          animation: _c,
          builder: (context, child) => Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
            if (on) ...[_PulseRing(_c.value), _PulseRing((_c.value + .5) % 1)],
            child!,
          ]),
          child: Opacity(
            opacity: widget.enabled ? 1 : .45,
            child: Container(
              height: 54,
              padding: const EdgeInsets.symmetric(horizontal: 22),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(18),
                gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF7C3CEC), Color(0xFF6C2BD9), Color(0xFF5419BE)], stops: [0, .5, 1]),
                boxShadow: const [BoxShadow(color: Color(0x8C6C2BD9), blurRadius: 28, offset: Offset(0, 12), spreadRadius: -10)],
              ),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                widget.busy
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : _WiggleIcon(t: on ? _c.value : 0),
                const SizedBox(width: 8),
                Text(widget.label, maxLines: 1, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 15)),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

class _PulseRing extends StatelessWidget {
  const _PulseRing(this.t);
  final double t;
  @override
  Widget build(BuildContext context) {
    final u = t < .7 ? t / .7 : 1.0;
    return Positioned.fill(
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(18),
          boxShadow: [BoxShadow(color: const Color(0xFF6C2BD9).withValues(alpha: .45 * (1 - u)), spreadRadius: 14 * u)],
        ),
      ),
    );
  }
}

class _WiggleIcon extends StatelessWidget {
  const _WiggleIcon({required this.t});
  final double t;
  @override
  Widget build(BuildContext context) {
    var deg = 0.0, scale = 1.0;
    if (t > .70 && t < .78) {
      final u = (t - .70) / .08;
      deg = -12 * u;
      scale = 1 + .1 * u;
    } else if (t >= .78 && t <= .86) {
      final u = (t - .78) / .08;
      deg = -12 + 22 * u;
      scale = 1.1;
    } else if (t > .86) {
      final u = (t - .86) / .14;
      deg = 10 * (1 - u);
      scale = 1.1 - .1 * u;
    }
    return Transform.rotate(
      angle: deg * math.pi / 180,
      child: Transform.scale(scale: scale, child: const MIcon('gift', size: 18, color: Colors.white, strokeWidth: 2)),
    );
  }
}

class _Meta extends StatelessWidget {
  const _Meta(this.icon, this.text, {this.color});
  final String icon, text;
  final Color? color;
  @override
  Widget build(BuildContext context) {
    final c = color ?? MColors.faintOf(context);
    return Row(mainAxisSize: MainAxisSize.min, children: [
      MIcon(icon, size: 15, color: c),
      const SizedBox(width: 5),
      Text(text, style: TextStyle(fontSize: 12.5, color: c)),
    ]);
  }
}

class _TermLine extends StatelessWidget {
  const _TermLine({required this.text, required this.index, required this.accent, required this.type});
  final String text;
  final int index;
  final Color accent;
  final String? type;

  Color _soft(BuildContext context) => MColors.accentSoftOf(context, type);

  @override
  Widget build(BuildContext context) {
    final rtl = Directionality.of(context) == TextDirection.rtl;
    final start = (index * .06).clamp(0.0, .5);
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: const Duration(milliseconds: 900),
      curve: Interval(start, (start + .45).clamp(.2, 1), curve: MMotion.curve),
      builder: (context, t, child) => Opacity(
        opacity: t,
        child: Transform.translate(offset: Offset((rtl ? 14 : -14) * (1 - t), 0), child: child),
      ),
      child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
        Container(
          width: 22,
          height: 22,
          alignment: Alignment.center,
          decoration: BoxDecoration(color: _soft(context), borderRadius: BorderRadius.circular(8)),
          child: MIcon('check', size: 12, color: accent, strokeWidth: 3),
        ),
        const SizedBox(width: 10),
        Expanded(child: Text(text, style: TextStyle(fontSize: 14, height: 1.45, color: MColors.mutedOf(context)))),
      ]),
    );
  }
}

class _BlockTitle extends StatelessWidget {
  const _BlockTitle(this.icon, this.text, this.color);
  final String icon, text;
  final Color color;
  @override
  Widget build(BuildContext context) => Row(children: [
        MIcon(icon, size: 18, color: color),
        const SizedBox(width: 8),
        Expanded(child: Text(text, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700))),
      ]);
}

class _SoftBtn extends StatelessWidget {
  const _SoftBtn(this.icon, this.label, this.onTap, {this.type});
  final String icon, label;
  final VoidCallback onTap;
  final String? type;
  @override
  Widget build(BuildContext context) {
    final accent = MColors.sectionAccent(context, type);
    return TextButton.icon(
      onPressed: onTap,
      style: TextButton.styleFrom(backgroundColor: MColors.accentSoftOf(context, type), foregroundColor: accent, padding: const EdgeInsets.symmetric(horizontal: 10), minimumSize: const Size(0, 36), tapTargetSize: MaterialTapTargetSize.shrinkWrap),
      icon: MIcon(icon, size: 15, color: accent),
      label: Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
    );
  }
}

class _MiniMap extends StatelessWidget {
  const _MiniMap();
  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(22),
        child: SizedBox(
          height: 150,
          width: double.infinity,
          child: CustomPaint(
            painter: _MapPainter(MColors.darkOf(context)),
            child: Center(child: MIcon('pin', size: 22, color: MColors.accentOf(context))),
          ),
        ),
      );
}

class _MapPainter extends CustomPainter {
  const _MapPainter(this.dark);
  final bool dark;
  @override
  void paint(Canvas canvas, Size size) {
    canvas.drawRect(Offset.zero & size, Paint()..color = dark ? const Color(0xFF1A1A2E) : const Color(0xFFEEEAF6));
    final road = Paint()
      ..color = dark ? const Color(0xFF2A2A44) : Colors.white
      ..strokeWidth = 6
      ..style = PaintingStyle.stroke;
    canvas.drawLine(Offset(0, size.height * .28), Offset(size.width, size.height * .28), road);
    canvas.drawLine(Offset(0, size.height * .62), Offset(size.width, size.height * .62), road);
    canvas.drawLine(Offset(size.width * .28, 0), Offset(size.width * .28, size.height), road);
    canvas.drawLine(Offset(size.width * .62, 0), Offset(size.width * .62, size.height), road);
    final block = Paint()..color = dark ? const Color(0xFF232339) : const Color(0xFFE1DBEE);
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(size.width * .08, size.height * .08, size.width * .16, 22), const Radius.circular(5)), block);
    canvas.drawRRect(RRect.fromRectAndRadius(Rect.fromLTWH(size.width * .36, size.height * .36, size.width * .2, 22), const Radius.circular(5)), block);
    canvas.drawCircle(Offset(size.width * .55, size.height * .5), 28, Paint()..color = MColors.purple.withValues(alpha: .16));
  }

  @override
  bool shouldRepaint(covariant _MapPainter old) => old.dark != dark;
}

class _GlassBtn extends StatelessWidget {
  const _GlassBtn({required this.icon, required this.onTap, this.filled = false});
  final String icon;
  final VoidCallback onTap;
  final bool filled;
  @override
  Widget build(BuildContext context) {
    final iconColor = filled ? const Color(0xFFE0475B) : MColors.glassIconOf(context);
    return GestureDetector(
      onTap: onTap,
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(14),
          boxShadow: const [BoxShadow(color: Color(0x14000000), blurRadius: 14, offset: Offset(0, 4))],
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(14),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
            child: Container(
              width: 42,
              height: 42,
              alignment: Alignment.center,
              color: MColors.glassOf(context),
              child: MIcon(icon, size: 18, color: iconColor, fill: filled),
            ),
          ),
        ),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  const _RingPainter(this.t, this.track);
  final double t;
  final Color track;
  @override
  void paint(Canvas canvas, Size size) {
    const view = 76.0, stroke = 6.0, r = 30.0;
    final sx = size.width / view, sy = size.height / view;
    if (sx <= 0 || sy <= 0) return;
    canvas.save();
    canvas.scale(sx, sy);
    const center = Offset(38, 38);
    canvas.drawCircle(
      center,
      r,
      Paint()
        ..color = track
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke,
    );
    final sweep = 6.2831853 * t.clamp(0.0, 1.0);
    if (sweep > 0) {
      canvas.drawArc(
        Rect.fromCircle(center: center, radius: r),
        -1.5707963,
        sweep,
        false,
        Paint()
          ..color = MColors.gold
          ..style = PaintingStyle.stroke
          ..strokeWidth = stroke
          ..strokeCap = StrokeCap.round,
      );
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant _RingPainter old) => old.t != t || old.track != track;
}

class _SavingsRing extends StatelessWidget {
  const _SavingsRing(this.pct);
  final int pct;
  @override
  Widget build(BuildContext context) {
    final track = MColors.surface3Of(context);
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: pct / 100),
      duration: const Duration(milliseconds: 1300),
      curve: MMotion.curve,
      builder: (c, v, _) => ClipRect(
        child: SizedBox(
          width: 76,
          height: 76,
          child: CustomPaint(
            size: const Size(76, 76),
            painter: _RingPainter(v, track),
            child: Center(
              child: Text(
                '${(v * 100).round()}%',
                style: const TextStyle(fontFamily: MonarchTheme.latin, fontWeight: FontWeight.w700, fontSize: 19, height: 1),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _PriceCard extends StatelessWidget {
  const _PriceCard({required this.offer, required this.accent, required this.ar, required this.save, this.type});
  final Offer offer;
  final Color accent;
  final bool ar;
  final int save;
  final String? type;
  @override
  Widget build(BuildContext context) {
    final surface = Theme.of(context).colorScheme.surface;
    return DecoratedBox(
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(26), boxShadow: MColors.sh1(context)),
      child: ClipRRect(
      borderRadius: BorderRadius.circular(26),
      child: Stack(children: [
        Positioned.fill(
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [surface, MColors.toneSurface2(context, type)]),
            ),
          ),
        ),
        PositionedDirectional(
          end: -60,
          top: -60,
          child: IgnorePointer(
            child: Container(
              width: 180,
              height: 180,
              decoration: const BoxDecoration(
                shape: BoxShape.circle,
                gradient: RadialGradient(colors: [Color(0x2ED6B46A), Color(0x00D6B46A)]),
              ),
            ),
          ),
        ),
        Positioned.fill(
          child: IgnorePointer(
            child: DecoratedBox(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(26),
                border: Border.all(color: MColors.lineOf(context)),
              ),
            ),
          ),
        ),
        Padding(
          padding: const EdgeInsets.all(18),
          child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(context.t('السعر الأصلي', 'Original price'), style: TextStyle(fontSize: 12, color: MColors.faintOf(context))),
                Text(Fmt.number(offer.old), style: TextStyle(fontSize: 16, color: MColors.mutedOf(context), decoration: TextDecoration.lineThrough, fontFamily: MonarchTheme.latin)),
                const SizedBox(height: 10),
                Text(context.t('السعر بعد الخصم', 'After discount'), style: TextStyle(fontSize: 12, color: MColors.faintOf(context))),
                TweenAnimationBuilder<double>(
                  tween: Tween(begin: 0, end: offer.price.toDouble()),
                  duration: const Duration(milliseconds: 1000),
                  curve: MMotion.curve,
                  builder: (c, v, _) => Text.rich(TextSpan(children: [
                    TextSpan(text: Fmt.number(v), style: TextStyle(fontFamily: MonarchTheme.latin, fontSize: 30, fontWeight: FontWeight.w700, height: 1.15, color: accent)),
                    TextSpan(text: ar ? ' ل.س' : ' SYP', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: accent)),
                  ])),
                ),
              ]),
            ),
            const SizedBox(width: 14),
            Container(
              constraints: const BoxConstraints(minWidth: 110),
              padding: const EdgeInsetsDirectional.only(start: 16),
              decoration: BoxDecoration(border: BorderDirectional(start: BorderSide(color: MColors.lineOf(context)))),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                _SavingsRing(offer.pct),
                const SizedBox(height: 2),
                Text(context.t('أنت وفّرت', 'You save'), style: TextStyle(fontSize: 12, color: MColors.faintOf(context))),
                Text(Fmt.number(save), style: TextStyle(fontFamily: MonarchTheme.latin, fontWeight: FontWeight.w700, fontSize: 13, color: MColors.saveOf(context))),
              ]),
            ),
          ]),
        ),
      ]),
      ),
    );
  }
}

class _CountdownBlocks extends StatefulWidget {
  const _CountdownBlocks(this.endsAt);
  final int endsAt;
  @override
  State<_CountdownBlocks> createState() => _CountdownBlocksState();
}

class _CountdownBlocksState extends State<_CountdownBlocks> {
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
    final parts = [
      (context.t('يوم', 'Day'), safe ~/ 86400000),
      (context.t('ساعة', 'Hour'), (safe % 86400000) ~/ 3600000),
      (context.t('دقيقة', 'Min'), (safe % 3600000) ~/ 60000),
      (context.t('ثانية', 'Sec'), (safe % 60000) ~/ 1000),
    ];
    final dark = MColors.darkOf(context);
    return Row(children: [
      for (final p in parts)
        Expanded(
          child: Container(
            margin: const EdgeInsets.symmetric(horizontal: 4),
            padding: const EdgeInsets.symmetric(vertical: 12),
            decoration: BoxDecoration(
              color: dark ? MColors.surface2Of(context) : Theme.of(context).colorScheme.surface,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: MColors.gold.withValues(alpha: dark ? .18 : .35)),
              boxShadow: dark ? null : MColors.sh1(context),
            ),
            child: Column(children: [
              AnimatedSwitcher(
                duration: const Duration(milliseconds: 280),
                switchInCurve: MMotion.curve,
                transitionBuilder: (child, anim) => SlideTransition(position: Tween<Offset>(begin: const Offset(0, -0.6), end: Offset.zero).animate(anim), child: FadeTransition(opacity: anim, child: child)),
                child: Text('${Fmt.two(p.$2)}', key: ValueKey(p.$2), style: TextStyle(fontFamily: MonarchTheme.latin, color: dark ? Colors.white : MColors.night, fontSize: 24, fontWeight: FontWeight.w700, height: 1.1)),
              ),
              const SizedBox(height: 2),
              Text(p.$1, style: TextStyle(color: dark ? MColors.gold2 : const Color(0xFFA9823A), fontSize: 11)),
            ]),
          ),
        ),
    ]);
  }
}
