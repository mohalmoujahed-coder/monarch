import 'package:flutter/material.dart';

import '../core/config.dart';
import '../core/geo.dart';
import '../core/i18n.dart';
import '../core/theme.dart';

/// MONARCH crown mark (vector) — same geometry as the web logo.
class CrownMark extends StatelessWidget {
  const CrownMark({super.key, this.size = 28, this.color = MColors.gold});
  final double size;
  final Color color;
  @override
  Widget build(BuildContext context) => CustomPaint(size: Size(size, size * .8), painter: _CrownPainter(color));
}

class _CrownPainter extends CustomPainter {
  _CrownPainter(this.color);
  final Color color;
  @override
  void paint(Canvas canvas, Size s) {
    final w = s.width, h = s.height;
    final p = Path()
      ..moveTo(w * .08, h * .92)
      ..lineTo(w * .0, h * .22)
      ..lineTo(w * .3, h * .52)
      ..lineTo(w * .5, h * .0)
      ..lineTo(w * .7, h * .52)
      ..lineTo(w * 1, h * .22)
      ..lineTo(w * .92, h * .92)
      ..close();
    canvas.drawPath(p, Paint()..color = color);
    canvas.drawRect(Rect.fromLTWH(w * .08, h * .95, w * .84, h * .05), Paint()..color = color);
  }

  @override
  bool shouldRepaint(covariant _CrownPainter old) => old.color != color;
}

class MonarchWordmark extends StatelessWidget {
  const MonarchWordmark({super.key, this.size = 22, this.color, this.tagline = false});
  final double size;
  final Color? color;
  final bool tagline;
  @override
  Widget build(BuildContext context) {
    final c = color ?? Theme.of(context).colorScheme.onSurface;
    // scales down instead of overflowing when the space is narrow (e.g. an app bar with actions on a small phone)
    return FittedBox(fit: BoxFit.scaleDown, child: Column(mainAxisSize: MainAxisSize.min, children: [
      Row(mainAxisSize: MainAxisSize.min, textDirection: TextDirection.ltr, children: [
        CrownMark(size: size * 1.05),
        SizedBox(width: size * .4),
        Text('MONARCH', style: TextStyle(fontFamily: MonarchTheme.display, fontSize: size, letterSpacing: size * .18, fontWeight: FontWeight.w600, color: c)),
      ]),
      if (tagline) Padding(padding: const EdgeInsets.only(top: 6), child: Text('The Ultimate Offers Experience', style: TextStyle(fontSize: size * .5, color: MColors.gold, letterSpacing: .6))),
    ]));
  }
}

/// Network image for API media (bundled art keys or uploads) with a calm placeholder.
class NetImg extends StatelessWidget {
  const NetImg(this.ref, {super.key, this.small = false, this.fit = BoxFit.cover, this.radius = 0, this.height, this.width, this.tint});
  final String? ref;
  final bool small;
  final BoxFit fit;
  final double radius;
  final double? height, width;
  final Color? tint;
  @override
  Widget build(BuildContext context) {
    final url = MonarchConfig.image(ref, small: small);
    final ph = Container(height: height, width: width, color: (tint ?? MColors.purple).withValues(alpha: .10), child: Center(child: CrownMark(size: 22, color: (tint ?? MColors.purple).withValues(alpha: .35))));
    final img = url == null
        ? ph
        : Image.network(url, fit: fit, height: height, width: width, gaplessPlayback: true,
            loadingBuilder: (c, w, p) => p == null ? w : ph, errorBuilder: (c, e, s) => ph);
    return radius > 0 ? ClipRRect(borderRadius: BorderRadius.circular(radius), child: img) : img;
  }
}

/// FutureBuilder with MONARCH loading / error (retry) states.
class AsyncView<T> extends StatelessWidget {
  const AsyncView({super.key, required this.future, required this.builder, this.onRetry, this.errorBuilder});
  final Future<T>? future;
  final Widget Function(BuildContext, T) builder;
  final Widget Function(BuildContext, Object)? errorBuilder;
  final VoidCallback? onRetry;
  @override
  Widget build(BuildContext context) => FutureBuilder<T>(
        future: future,
        builder: (c, s) {
          if (s.hasError) return errorBuilder?.call(c, s.error!) ?? ErrorView(error: s.error!, onRetry: onRetry);
          if (!s.hasData) return const Loading();
          return builder(c, s.data as T);
        },
      );
}

class Loading extends StatelessWidget {
  const Loading({super.key});
  @override
  Widget build(BuildContext context) => const Center(child: Padding(padding: EdgeInsets.all(32), child: SizedBox(width: 26, height: 26, child: CircularProgressIndicator(strokeWidth: 2.4, color: MColors.purple))));
}

class ErrorView extends StatelessWidget {
  const ErrorView({super.key, required this.error, this.onRetry});
  final Object error;
  final VoidCallback? onRetry;
  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(28),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Icon(Icons.wifi_off_rounded, size: 40, color: MColors.faintOf(context)),
            const SizedBox(height: 12),
            Text(errorText(context, error), textAlign: TextAlign.center),
            if (onRetry != null) ...[const SizedBox(height: 14), OutlinedButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh_rounded), label: Text(context.t('إعادة المحاولة', 'Retry')))],
          ]),
        ),
      );
}

class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.icon, required this.text, this.action});
  final IconData icon;
  final String text;
  final Widget? action;
  @override
  Widget build(BuildContext context) => Center(
        child: Padding(
          padding: const EdgeInsets.all(32),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Container(width: 64, height: 64, decoration: BoxDecoration(color: MColors.purpleSoftOf(context), shape: BoxShape.circle), child: Icon(icon, color: MColors.accentOf(context), size: 28)),
            const SizedBox(height: 14),
            Text(text, textAlign: TextAlign.center, style: TextStyle(color: MColors.mutedOf(context))),
            if (action != null) ...[const SizedBox(height: 14), action!],
          ]),
        ),
      );
}

class SectionHeader extends StatelessWidget {
  const SectionHeader(this.title, {super.key, this.action, this.onAction, this.accent});
  final String title;
  final String? action;
  final VoidCallback? onAction;
  final Color? accent;
  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 22, 12, 10),
        child: Row(children: [
          Container(width: 4, height: 18, decoration: BoxDecoration(color: accent ?? MColors.gold, borderRadius: BorderRadius.circular(2))),
          const SizedBox(width: 10),
          Expanded(child: Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700))),
          if (action != null) TextButton(onPressed: onAction, child: Text(action!)),
        ]),
      );
}

class StatusChip extends StatelessWidget {
  const StatusChip(this.status, {super.key, this.label});
  final String status;
  final String? label;
  static Color colorOf(String s) => switch (s) {
        'active' || 'live' || 'approved' || 'redeemed' || 'paid' || 'confirmed' || 'trial' => MColors.green,
        'pending' || 'open' || 'pending_payment' || 'grace' || 'past_due' || 'awaiting_payment' => MColors.amber,
        'claimed' => MColors.purple,
        'rejected' || 'suspended' || 'cancelled' || 'banned' => MColors.red,
        _ => MColors.text3,
      };
  @override
  Widget build(BuildContext context) {
    final c = colorOf(status);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: c.withValues(alpha: .12), borderRadius: BorderRadius.circular(99)),
      child: Text(label ?? statusLabel(context, status), style: TextStyle(color: c, fontSize: 12, fontWeight: FontWeight.w600)),
    );
  }
}

String statusLabel(BuildContext c, String s) => switch (s) {
      'active' || 'live' => c.t('فعّال', 'Active'),
      'pending' => c.t('قيد المراجعة', 'In review'),
      'awaiting_payment' => c.t('بانتظار الدفع', 'Awaiting payment'),
      'approved' => c.t('معتمد', 'Approved'),
      'rejected' => c.t('مرفوض', 'Rejected'),
      'paused' => c.t('موقوف', 'Paused'),
      'draft' => c.t('مسودة', 'Draft'),
      'expired' => c.t('منتهي', 'Expired'),
      'claimed' => c.t('جاهز للاستخدام', 'Ready to use'),
      'redeemed' => c.t('مستخدم', 'Used'),
      'cancelled' => c.t('ملغى', 'Cancelled'),
      'open' => c.t('مفتوحة', 'Open'),
      'closed' => c.t('مغلقة', 'Closed'),
      'answered' => c.t('تم الرد', 'Answered'),
      'suspended' => c.t('موقوف', 'Suspended'),
      'disabled' => c.t('معطّل', 'Disabled'),
      'trial' => c.t('تجريبي', 'Trial'),
      'grace' => c.t('سماح', 'Grace'),
      'past_due' => c.t('متأخر', 'Past due'),
      'submitted' => c.t('مقدَّم', 'Submitted'),
      'confirmed' => c.t('مؤكَّد', 'Confirmed'),
      'paid' => c.t('مدفوع', 'Paid'),
      'unpaid' => c.t('غير مدفوع', 'Unpaid'),
      'na' => c.t('لا ينطبق', 'N/A'),
      'pending_payment' => c.t('بانتظار الدفع', 'Awaiting payment'),
      'overdue' => c.t('متأخر', 'Overdue'),
      'issued' => c.t('صادرة', 'Issued'),
      'inactive' => c.t('غير نشط', 'Inactive'),
      _ => s,
    };

void showMsg(BuildContext context, String text, {bool error = false}) {
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(text), backgroundColor: error ? MColors.red : MColors.night));
}

/// Searchable drill-down picker for the Syrian geography (any level or localities only).
Future<GeoNode?> pickGeo(BuildContext context, GeoTree tree, {bool localitiesOnly = true}) => showModalBottomSheet<GeoNode>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (_) => _GeoSheet(tree: tree, localitiesOnly: localitiesOnly),
    );

class _GeoSheet extends StatefulWidget {
  const _GeoSheet({required this.tree, required this.localitiesOnly});
  final GeoTree tree;
  final bool localitiesOnly;
  @override
  State<_GeoSheet> createState() => _GeoSheetState();
}

class _GeoSheetState extends State<_GeoSheet> {
  final _q = TextEditingController();
  final List<GeoNode> _stack = [];
  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final ar = context.isAr;
    final q = _q.text.trim();
    final items = q.isNotEmpty ? widget.tree.search(q, level: widget.localitiesOnly ? 'locality' : null) : (widget.tree.children[_stack.isEmpty ? null : _stack.last.id] ?? const <GeoNode>[]);
    return SizedBox(
      height: MediaQuery.of(context).size.height * .82,
      child: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
          child: TextField(controller: _q, onChanged: (_) => setState(() {}), decoration: InputDecoration(prefixIcon: const Icon(Icons.search_rounded), hintText: context.t('ابحث عن مدينة أو بلدة أو قرية', 'Search a city, town or village'))),
        ),
        if (q.isEmpty && _stack.isNotEmpty)
          ListTile(leading: Icon(ar ? Icons.arrow_forward_rounded : Icons.arrow_back_rounded), title: Text(_stack.map((n) => ar ? n.ar : n.en).join(' › ')), onTap: () => setState(_stack.removeLast)),
        if (q.isEmpty && _stack.isNotEmpty && !widget.localitiesOnly)
          ListTile(leading: const Icon(Icons.check_circle_outline, color: MColors.purple), title: Text(context.t('اختيار «${_stack.last.ar}»', 'Choose “${_stack.last.en}”')), onTap: () => Navigator.pop(context, _stack.last)),
        const Divider(),
        Expanded(
          child: ListView.builder(
            itemCount: items.length,
            itemBuilder: (c, i) {
              final n = items[i];
              final hasKids = (widget.tree.children[n.id] ?? const []).isNotEmpty;
              return ListTile(
                title: Text(ar ? n.ar : n.en),
                subtitle: q.isNotEmpty ? Text(widget.tree.label(n.parent, ar, depth: 3), style: const TextStyle(fontSize: 12, color: MColors.text3)) : null,
                trailing: q.isEmpty && hasKids ? Icon(ar ? Icons.chevron_left_rounded : Icons.chevron_right_rounded) : null,
                onTap: () {
                  if (q.isEmpty && hasKids) {
                    setState(() => _stack.add(n));
                  } else if (!widget.localitiesOnly || n.level == 'locality') {
                    Navigator.pop(context, n);
                  }
                },
              );
            },
          ),
        ),
      ]),
    );
  }
}
