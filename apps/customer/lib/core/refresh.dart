import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:monarch_core/monarch_core.dart';

import 'scope.dart';

/// Reloads the public catalogue and the signed-in profile together.
Future<void> monarchRefresh(BuildContext context) {
  final store = StoreScope.read(context);
  return Future.wait([store.loadCatalog(), store.refreshMe()]);
}

/// Pull-to-refresh: crown overlay only. The page itself is never translated,
/// so it cannot stay stuck mid-displacement after a reload.
class MRefresh extends StatefulWidget {
  const MRefresh({super.key, required this.onRefresh, required this.child});
  final Future<void> Function() onRefresh;
  final Widget child;

  @override
  State<MRefresh> createState() => _MRefreshState();
}

class _MRefreshState extends State<MRefresh> with TickerProviderStateMixin {
  static const _trigger = 72.0;
  double _drag = 0;
  bool _busy = false;
  bool _done = false;
  bool _armed = false;
  ScrollPosition? _position;
  Future<void>? _inflight;
  late final AnimationController _spin = AnimationController(vsync: this, duration: const Duration(milliseconds: 1400));
  late final AnimationController _pulse = AnimationController(vsync: this, duration: const Duration(milliseconds: 900));
  late final AnimationController _burst = AnimationController(vsync: this, duration: const Duration(milliseconds: 520));

  @override
  void dispose() {
    _spin.dispose();
    _pulse.dispose();
    _burst.dispose();
    super.dispose();
  }

  void _remember(ScrollNotification n) {
    if (n.metrics is ScrollPosition) _position = n.metrics as ScrollPosition;
  }

  void _snapHome() {
    final pos = _position;
    if (pos == null || !pos.hasPixels) return;
    try {
      final min = pos.hasContentDimensions ? pos.minScrollExtent : 0.0;
      if (pos.pixels != min) pos.jumpTo(min);
    } catch (_) {}
  }

  bool _onScroll(ScrollNotification n) {
    if (n.depth != 0 || n.metrics.axis != Axis.vertical) return false;
    _remember(n);
    if (n.metrics.pixels < n.metrics.minScrollExtent && !((n is ScrollUpdateNotification && n.dragDetails != null) || (n is OverscrollNotification && n.dragDetails != null))) {
      _snapHome();
    }
    if (_busy) return false;

    final dragging = (n is OverscrollNotification && n.dragDetails != null) ||
        (n is ScrollUpdateNotification && n.dragDetails != null);

    if (n is ScrollEndNotification || (n is UserScrollNotification && n.direction == ScrollDirection.idle)) {
      if (_armed) {
        _go();
      } else if (_drag > 0) {
        setState(() {
          _drag = 0;
          _armed = false;
        });
        _snapHome();
      }
      return false;
    }

    if (!dragging) return false;

    var pull = _drag;
    if (n.metrics.pixels < 0) {
      pull = (-n.metrics.pixels).clamp(0.0, 140.0);
    } else if (n is OverscrollNotification && n.overscroll < 0 && n.metrics.extentBefore <= 0) {
      pull = (_drag - n.overscroll).clamp(0.0, 140.0);
    } else if (n is ScrollUpdateNotification && n.metrics.extentBefore <= 0 && n.dragDetails!.delta.dy > 0) {
      pull = (_drag + n.dragDetails!.delta.dy).clamp(0.0, 140.0);
    } else if (n is ScrollUpdateNotification && n.dragDetails!.delta.dy < 0 && _drag > 0) {
      pull = (_drag + n.dragDetails!.delta.dy).clamp(0.0, 140.0);
    }

    final armed = pull >= _trigger;
    if (armed && !_armed) HapticFeedback.mediumImpact();
    if (pull != _drag || armed != _armed) {
      setState(() {
        _drag = pull;
        _armed = armed;
      });
    }
    return false;
  }

  Future<void> _go() {
    return _inflight ??= _reload().whenComplete(() => _inflight = null);
  }

  Future<void> _reload() async {
    if (!mounted) return;
    setState(() {
      _busy = true;
      _done = false;
      _armed = false;
      _drag = _trigger;
    });
    _snapHome();
    _spin.repeat();
    _pulse.repeat(reverse: true);
    HapticFeedback.mediumImpact();
    final started = DateTime.now();
    try {
      await widget.onRefresh();
    } catch (_) {}
    if (!mounted) return;
    await WidgetsBinding.instance.endOfFrame;
    _snapHome();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _snapHome();
    });
    final left = 600 - DateTime.now().difference(started).inMilliseconds;
    if (left > 0) await Future.delayed(Duration(milliseconds: left));
    if (!mounted) return;
    _snapHome();
    _spin.stop();
    _spin.reset();
    _pulse.stop();
    _pulse.reset();
    HapticFeedback.lightImpact();
    setState(() {
      _busy = false;
      _done = true;
      _drag = 0;
      _armed = false;
    });
    try {
      await _burst.forward(from: 0).timeout(const Duration(milliseconds: 650));
    } catch (_) {}
    if (!mounted) return;
    _burst.reset();
    _snapHome();
    setState(() {
      _done = false;
      _drag = 0;
      _armed = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final progress = (_drag / _trigger).clamp(0.0, 1.0);
    final show = _busy || _done || _drag > 8;
    return Stack(children: [
      NotificationListener<ScrollNotification>(
        onNotification: _onScroll,
        child: ScrollConfiguration(behavior: const _PullScroll(), child: widget.child),
      ),
      Positioned(
        top: MediaQuery.paddingOf(context).top + 6,
        left: 0,
        right: 0,
        child: IgnorePointer(
          child: AnimatedOpacity(
            duration: MMotion.fast,
            curve: MMotion.curve,
            opacity: show ? 1 : 0,
            child: AnimatedBuilder(
              animation: Listenable.merge([_spin, _pulse, _burst]),
              builder: (_, __) => _CrownLoader(
                progress: _busy || _done ? 1 : progress,
                busy: _busy,
                done: _done,
                spin: _spin.value,
                pulse: _pulse.value,
                burst: _burst.value,
              ),
            ),
          ),
        ),
      ),
    ]);
  }
}

class _PullScroll extends ScrollBehavior {
  const _PullScroll();
  @override
  ScrollPhysics getScrollPhysics(BuildContext context) => const AlwaysScrollableScrollPhysics(parent: ClampingScrollPhysics());
}

class _CrownLoader extends StatelessWidget {
  const _CrownLoader({
    required this.progress,
    required this.busy,
    required this.done,
    required this.spin,
    required this.pulse,
    required this.burst,
  });
  final double progress, spin, pulse, burst;
  final bool busy, done;

  @override
  Widget build(BuildContext context) {
    final dark = MColors.darkOf(context);
    final scale = done ? 1 + 0.18 * math.sin(burst * math.pi) : (0.42 + 0.58 * MMotion.curve.transform(progress));
    final bob = busy ? 3.5 * math.sin(pulse * math.pi * 2) : 0.0;
    return Center(
      child: Transform.translate(
        offset: Offset(0, bob),
        child: Transform.scale(
          scale: scale,
          child: SizedBox(
            width: 86,
            height: 86,
            child: Stack(alignment: Alignment.center, children: [
              Container(
                width: 62 + (busy ? 10 * pulse : 0),
                height: 62 + (busy ? 10 * pulse : 0),
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  boxShadow: [
                    BoxShadow(color: MColors.gold.withValues(alpha: 0.22 + 0.28 * progress), blurRadius: 22, spreadRadius: 1),
                    BoxShadow(color: MColors.purple.withValues(alpha: 0.18 * progress), blurRadius: 28, spreadRadius: 2),
                  ],
                ),
              ),
              Container(
                width: 68,
                height: 68,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: dark ? const Color(0xF21A1A2E) : const Color(0xF7FFFFFF),
                  border: Border.all(color: MColors.gold.withValues(alpha: 0.28 + 0.4 * progress)),
                ),
              ),
              CustomPaint(
                size: const Size(68, 68),
                painter: _RingPainter(progress: progress, spin: spin, busy: busy, done: done, burst: burst),
              ),
              Transform.rotate(
                angle: busy ? spin * math.pi * 2 : (1 - progress) * 0.35,
                child: CrownMark(size: 26, color: Color.lerp(MColors.gold, MColors.gold2, pulse)!),
              ),
              for (var i = 0; i < 8; i++) _spark(i),
            ]),
          ),
        ),
      ),
    );
  }

  Widget _spark(int i) {
    final base = (i / 8) * math.pi * 2;
    final ang = base + spin * math.pi * 2 * (busy ? 1 : 0.15);
    final explode = done ? 18.0 * Curves.easeOutCubic.transform(burst) : 0.0;
    final r = 31.0 + explode + (busy ? 3.0 * math.sin(pulse * math.pi * 2 + i) : 0);
    final op = done ? (1 - burst) * 0.9 : (0.15 + 0.85 * progress) * (0.45 + 0.55 * ((math.sin(spin * math.pi * 2 + i) + 1) / 2));
    return Transform.translate(
      offset: Offset(math.cos(ang) * r, math.sin(ang) * r),
      child: Opacity(
        opacity: op.clamp(0.0, 1.0),
        child: MIcon('sparkle', size: done ? 11 : 8, color: i.isEven ? MColors.gold2 : MColors.gold),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  _RingPainter({required this.progress, required this.spin, required this.busy, required this.done, required this.burst});
  final double progress, spin, burst;
  final bool busy, done;

  @override
  void paint(Canvas canvas, Size size) {
    final c = Offset(size.width / 2, size.height / 2);
    final r = size.width / 2 - 5;
    final track = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.4
      ..color = const Color(0x33D6B46A);
    canvas.drawCircle(c, r, track);
    final sweep = busy ? 1.15 : (0.18 + 1.9 * progress);
    final start = -math.pi / 2 + (busy || done ? spin * math.pi * 2 : 0);
    final fg = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.8
      ..strokeCap = StrokeCap.round
      ..shader = SweepGradient(
        startAngle: start,
        endAngle: start + math.pi * 2,
        colors: const [MColors.gold2, MColors.gold, Color(0xFF8E6A2A), MColors.gold2],
      ).createShader(Rect.fromCircle(center: c, radius: r));
    canvas.drawArc(Rect.fromCircle(center: c, radius: r), start, sweep, false, fg);
    if (done) {
      canvas.drawCircle(
        c,
        r + 8 * burst,
        Paint()
          ..style = PaintingStyle.stroke
          ..strokeWidth = 1.6 * (1 - burst)
          ..color = MColors.gold2.withValues(alpha: 0.7 * (1 - burst)),
      );
    }
  }

  @override
  bool shouldRepaint(covariant _RingPainter old) =>
      old.progress != progress || old.spin != spin || old.busy != busy || old.done != done || old.burst != burst;
}
