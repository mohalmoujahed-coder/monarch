import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../../core/models.dart';
import '../../core/scope.dart';

/// Coupon sheet from the reference: slides up over the offer, with the check spring,
/// confetti, and the tilting ticket. Status stays live from the server.
class CouponScreen extends StatefulWidget {
  const CouponScreen({super.key, required this.code});
  final String code;

  static Future<void> show(BuildContext context, String code) {
    return showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      barrierColor: const Color(0x73080812),
      elevation: 0,
      builder: (_) => CouponScreen(code: code),
    );
  }

  @override
  State<CouponScreen> createState() => _CouponScreenState();
}

class _CouponScreenState extends State<CouponScreen> {
  Map? _c;
  Object? _err;
  Timer? _poll;
  bool _celebrated = false;

  @override
  void initState() {
    super.initState();
    _load();
    _poll = Timer.periodic(const Duration(seconds: 5), (_) {
      if (_c?['status'] == 'claimed') _load();
    });
  }

  @override
  void dispose() {
    _poll?.cancel();
    super.dispose();
  }

  Future<void> _load() async {
    final store = StoreScope.read(context);
    try {
      final c = await store.api.get('/public/claims/${Uri.encodeComponent(widget.code)}');
      final changed = _c != null && _c!['status'] != c['status'];
      if (!mounted) return;
      setState(() {
        _c = c;
        _err = null;
        if (c['status'] == 'claimed') _celebrated = true;
      });
      if (changed) {
        store.refreshMe();
        if (c['status'] == 'redeemed') showMsg(context, context.t('تم استخدام الكوبون بنجاح — بالهناء!', 'Coupon redeemed — enjoy!'));
      }
    } catch (e) {
      if (mounted) setState(() => _err = e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    final surface = Theme.of(context).colorScheme.surface;
    final grab = MColors.surface3Of(context);
    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .82),
      child: Material(
        color: surface,
        elevation: 0,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(30)),
        clipBehavior: Clip.antiAlias,
        child: SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(18, 10, 18, 24 + bottom),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Container(width: 42, height: 5, decoration: BoxDecoration(color: grab, borderRadius: BorderRadius.circular(3))),
            const SizedBox(height: 8),
            if (_c == null)
              _err != null ? ErrorView(error: _err!, onRetry: _load) : const Loading()
            else
              _CouponBody(claim: _c!, code: widget.code, celebrate: _celebrated && _c!['status'] == 'claimed'),
          ]),
        ),
      ),
    );
  }
}

class _CouponBody extends StatelessWidget {
  const _CouponBody({required this.claim, required this.code, required this.celebrate});
  final Map claim;
  final String code;
  final bool celebrate;

  @override
  Widget build(BuildContext context) {
    final ar = context.isAr;
    final live = claim['status'] == 'claimed';
    final name = ar ? '${claim['name_ar']}' : '${claim['name_en'] ?? claim['name_ar']}';
    final title = ar ? '${claim['title_ar']}' : '${claim['title_en'] ?? claim['title_ar']}';
    final old = (claim['old_price'] as num?) ?? 0;
    final price = (claim['price'] as num?) ?? 0;
    final pct = Fmt.pct(old, price);
    final vendor = StoreScope.of(context).catalog?.vendorById['${claim['vendor']}'];
    return Stack(clipBehavior: Clip.hardEdge, children: [
      Column(mainAxisSize: MainAxisSize.min, children: [
        const _CheckBurst(),
        const SizedBox(height: 12),
        Text(
          live ? context.t('عرضك جاهز', 'Your offer is ready') : context.t('هذا الكوبون لم يعد صالحاً', 'This coupon can no longer be used'),
          style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
        ),
        const SizedBox(height: 4),
        Text(
          live
              ? context.t('أبرز هذا الرمز للموظف عند الدفع', 'Show this code to staff at checkout')
              : context.t('محفوظ في سجلك ولا يمكن استخدامه مرة أخرى.', 'Kept in your history and cannot be used again.'),
          style: TextStyle(fontSize: 13, color: MColors.faintOf(context)),
        ),
        const SizedBox(height: 16),
        _Ticket(vendor: vendor, name: name, title: title, pct: pct, code: code, until: claim['expires'] as int?, live: live, fallback: name),
        const SizedBox(height: 18),
        _DoneButton(onTap: () => Navigator.of(context).maybePop()),
      ]),
      if (celebrate) const Positioned(top: 54, left: 0, right: 0, height: 90, child: IgnorePointer(child: _Confetti())),
    ]);
  }
}

class _CheckBurst extends StatefulWidget {
  const _CheckBurst();
  @override
  State<_CheckBurst> createState() => _CheckBurstState();
}

class _CheckBurstState extends State<_CheckBurst> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 800))..forward();
  late final Animation<double> _fade = CurvedAnimation(parent: _c, curve: const Interval(.125, 1, curve: Curves.easeOut));
  late final Animation<double> _scale = Tween(begin: .4, end: 1.0).animate(CurvedAnimation(parent: _c, curve: const Interval(.125, 1, curve: Curves.elasticOut)));

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FadeTransition(
        opacity: _fade,
        child: ScaleTransition(
          scale: _scale,
          child: Container(
            width: 58,
            height: 58,
            alignment: Alignment.center,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF7C3CEC), Color(0xFF5419BE)]),
              boxShadow: [
                BoxShadow(color: MColors.purple.withValues(alpha: .12), spreadRadius: 8),
                const BoxShadow(color: Color(0x8C6C2BD9), blurRadius: 28, offset: Offset(0, 12), spreadRadius: -10),
              ],
            ),
            child: const MIcon('check', size: 26, color: Colors.white, strokeWidth: 2.6),
          ),
        ),
      );
}

class _Confetti extends StatefulWidget {
  const _Confetti();
  @override
  State<_Confetti> createState() => _ConfettiState();
}

class _ConfettiState extends State<_Confetti> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 1820))..forward();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
        animation: _c,
        builder: (context, _) {
          final elapsed = _c.value * 1.82;
          return LayoutBuilder(builder: (context, box) {
            return Stack(clipBehavior: Clip.none, children: [
              for (var i = 0; i < 10; i++) _piece(i, elapsed, box.maxWidth),
            ]);
          });
        },
      );

  Widget _piece(int i, double elapsed, double width) {
    final delay = .15 + i * .03;
    if (elapsed <= delay) return const SizedBox.shrink();
    final local = ((elapsed - delay) / 1.4).clamp(0.0, 1.0);
    final e = 1 - (1 - local) * (1 - local);
    final peak = -60.0 - (i % 4) * 14;
    final y = e < .5 ? peak * (e / .5) : peak + (30 - peak) * ((e - .5) / .5);
    final opacity = (e < .5 ? e / .5 : 1 - (e - .5) / .5).clamp(0.0, 1.0);
    return PositionedDirectional(
      start: width * (.08 + i * .09),
      top: y,
      child: Transform.rotate(
        angle: (200 + i * 30) * e * math.pi / 180,
        child: Opacity(
          opacity: opacity,
          child: Container(
            width: 7,
            height: 11,
            decoration: BoxDecoration(color: i % 3 == 0 ? MColors.purple : MColors.gold, borderRadius: BorderRadius.circular(2)),
          ),
        ),
      ),
    );
  }
}

class _Ticket extends StatefulWidget {
  const _Ticket({required this.vendor, required this.name, required this.title, required this.pct, required this.code, required this.until, required this.live, required this.fallback});
  final Vendor? vendor;
  final String name, title, code, fallback;
  final int pct;
  final int? until;
  final bool live;
  @override
  State<_Ticket> createState() => _TicketState();
}

class _TicketState extends State<_Ticket> with SingleTickerProviderStateMixin {
  late final AnimationController _c = AnimationController(vsync: this, duration: const Duration(milliseconds: 900))..forward();
  late final Animation<double> _t = CurvedAnimation(parent: _c, curve: const Interval(200 / 900, 1, curve: MMotion.curve));

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnimatedBuilder(
        animation: _t,
        builder: (context, child) {
          final left = 1 - _t.value;
          return Opacity(
            opacity: _t.value,
            child: Transform(
              alignment: Alignment.center,
              transform: Matrix4.identity()
                ..setEntry(3, 2, 0.00125)
                ..translate(0.0, left * 30)
                ..rotateX(left * 25 * math.pi / 180),
              child: child,
            ),
          );
        },
        child: Container(
          width: double.infinity,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(24),
            gradient: const LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [Color(0xFF1A0B3B), Color(0xFF0D0D1A)]),
            boxShadow: const [BoxShadow(color: Color(0xCC3E128F), blurRadius: 40, offset: Offset(0, 20), spreadRadius: -20)],
          ),
          child: Column(children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
              child: Row(children: [
                _Logo(widget.vendor, widget.fallback),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(widget.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 14, fontWeight: FontWeight.w700)),
                    Text(widget.title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0x99FFFFFF), fontSize: 12)),
                  ]),
                ),
                const SizedBox(width: 8),
                Container(
                  height: 26,
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(9),
                    gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFFF2DEA6), Color(0xFFD6B46A), Color(0xFFB8913F)], stops: [0, .55, 1]),
                    boxShadow: const [BoxShadow(color: Color(0xB3B9913F), blurRadius: 14, offset: Offset(0, 6), spreadRadius: -6)],
                  ),
                  child: Text('-$pctLabel%', textDirection: TextDirection.ltr, style: const TextStyle(fontFamily: MonarchTheme.latin, color: Color(0xFF2A1C05), fontWeight: FontWeight.w700, fontSize: 12.5)),
                ),
              ]),
            ),
            const SizedBox(height: 14),
            _Cut(color: Theme.of(context).colorScheme.surface),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 18),
              child: Column(children: [
                Opacity(opacity: widget.live ? 1 : .25, child: _Qr(widget.code)),
                const SizedBox(height: 14),
                Text(context.t('رمز العرض', 'Offer code'), style: const TextStyle(fontSize: 11, color: Color(0x8CFFFFFF))),
                const SizedBox(height: 2),
                SelectableText(
                  widget.code,
                  textDirection: TextDirection.ltr,
                  style: const TextStyle(fontFamily: MonarchTheme.latin, fontSize: 18, fontWeight: FontWeight.w700, color: MColors.gold2, letterSpacing: 2.16),
                ),
                const SizedBox(height: 8),
                Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  const MIcon('clock', size: 14, color: Color(0x99FFFFFF), strokeWidth: 2),
                  const SizedBox(width: 6),
                  Flexible(
                    child: Text(
                      '${context.t('صالح حتى', 'Valid until')} ${_longDate(widget.until, context.isAr)}',
                      style: const TextStyle(fontSize: 12, color: Color(0x99FFFFFF)),
                    ),
                  ),
                ]),
              ]),
            ),
          ]),
        ),
      );

  String get pctLabel => '${widget.pct}';
}

class _Cut extends StatelessWidget {
  const _Cut({required this.color});
  final Color color;
  @override
  Widget build(BuildContext context) => SizedBox(
        height: 22,
        width: double.infinity,
        child: Stack(clipBehavior: Clip.none, alignment: Alignment.center, children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 18),
            child: CustomPaint(painter: const _DashPainter(), child: const SizedBox(height: 2, width: double.infinity)),
          ),
          PositionedDirectional(start: -11, child: _hole()),
          PositionedDirectional(end: -11, child: _hole()),
        ]),
      );

  Widget _hole() => Container(width: 22, height: 22, decoration: BoxDecoration(color: color, shape: BoxShape.circle));
}

class _DashPainter extends CustomPainter {
  const _DashPainter();
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = const Color(0x59D6B46A)
      ..strokeWidth = 2;
    const dash = 6.0, gap = 5.0;
    final y = size.height / 2;
    for (var x = 0.0; x < size.width; x += dash + gap) {
      canvas.drawLine(Offset(x, y), Offset(math.min(x + dash, size.width), y), paint);
    }
  }

  @override
  bool shouldRepaint(covariant _DashPainter oldDelegate) => false;
}

class _Qr extends StatelessWidget {
  const _Qr(this.code);
  final String code;
  @override
  Widget build(BuildContext context) => Container(
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), boxShadow: const [BoxShadow(color: Colors.white, spreadRadius: 6)]),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(16),
          child: SizedBox(
            width: 168,
            height: 168,
            child: Stack(alignment: Alignment.center, children: [
              QrImageView(
                data: code,
                size: 168,
                padding: const EdgeInsets.all(12),
                backgroundColor: Colors.white,
                errorCorrectionLevel: QrErrorCorrectLevel.H,
                eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: MColors.purple),
                dataModuleStyle: const QrDataModuleStyle(dataModuleShape: QrDataModuleShape.square, color: MColors.night),
              ),
              Container(
                width: 26,
                height: 26,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(7)),
                child: const MIcon('crown', size: 16, color: MColors.gold, strokeWidth: 1.8),
              ),
            ]),
          ),
        ),
      );
}

class _Logo extends StatelessWidget {
  const _Logo(this.vendor, this.fallback);
  final Vendor? vendor;
  final String fallback;
  @override
  Widget build(BuildContext context) {
    const size = 38.0;
    final hex = (vendor != null && vendor!.logo.length > 2 ? vendor!.logo[2] : '#6C2BD9').toString().replaceAll('#', '');
    final bg = Color(int.tryParse('FF$hex', radix: 16) ?? 0xFF6C2BD9);
    final raw = vendor == null ? fallback : context.tr(vendor!.logo);
    final letter = raw.isEmpty ? 'M' : String.fromCharCode(raw.runes.first);
    final mark = vendor?.logoImg != null
        ? ClipOval(child: NetImg(vendor!.logoImg, width: size, height: size))
        : Container(
            width: size,
            height: size,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: bg, shape: BoxShape.circle),
            child: Text(letter, style: TextStyle(color: const Color(0xFFF3E2B0), fontWeight: FontWeight.w700, fontSize: size * .42)),
          );
    return Container(
      padding: const EdgeInsets.all(1.5),
      decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: const Color(0x8CD6B46A), width: 1.5)),
      child: mark,
    );
  }
}

class _DoneButton extends StatelessWidget {
  const _DoneButton({required this.onTap});
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Material(
        color: Colors.transparent,
        child: Ink(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(16),
            gradient: const LinearGradient(colors: [Color(0xFF7C3CEC), Color(0xFF6C2BD9), Color(0xFF5419BE)], stops: [0, .5, 1]),
            boxShadow: const [BoxShadow(color: Color(0x8C6C2BD9), blurRadius: 28, offset: Offset(0, 12), spreadRadius: -10)],
          ),
          child: InkWell(
            onTap: onTap,
            borderRadius: BorderRadius.circular(16),
            child: SizedBox(
              height: 50,
              width: double.infinity,
              child: Center(child: Text(context.t('تم', 'Done'), style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 15))),
            ),
          ),
        ),
      );
}

String _longDate(int? ms, bool ar) {
  if (ms == null) return '—';
  final d = Fmt.damascus(ms);
  const arM = ['كانون الثاني', 'شباط', 'آذار', 'نيسان', 'أيار', 'حزيران', 'تموز', 'آب', 'أيلول', 'تشرين الأول', 'تشرين الثاني', 'كانون الأول'];
  const enM = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  final month = ar ? arM[d.month - 1] : enM[d.month - 1];
  return '${d.day} $month ${d.year}';
}
