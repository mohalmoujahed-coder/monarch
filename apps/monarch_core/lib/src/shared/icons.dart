import 'dart:math' as math;

import 'package:flutter/widgets.dart';

/// Line icons copied from the reference SVG paths (`web/src/ui.jsx` and `web/src/dash/kit.jsx`).
class MIcon extends StatelessWidget {
  const MIcon(this.name, {super.key, this.size = 22, this.strokeWidth = 1.7, this.color, this.fill = false});
  final String name;
  final double size;
  final double strokeWidth;
  final Color? color;
  final bool fill;

  static const _flip = {'fwd', 'back', 'chev'};

  @override
  Widget build(BuildContext context) {
    final rtl = Directionality.of(context) == TextDirection.rtl;
    final paint = CustomPaint(
      size: Size.square(size),
      painter: _IconPainter(svgPath(name), color ?? IconTheme.of(context).color ?? const Color(0xFF0D0D1A), strokeWidth, fill),
    );
    if (_flip.contains(name) && rtl) return Transform.flip(flipX: true, child: paint);
    return paint;
  }
}

String svgPath(String name) => _paths[name] ?? _paths['grid']!;

class _IconPainter extends CustomPainter {
  _IconPainter(this.d, this.color, this.stroke, this.fill);
  final String d;
  final Color color;
  final double stroke;
  final bool fill;
  @override
  void paint(Canvas canvas, Size size) {
    final path = parseSvgPath(d);
    final bounds = path.getBounds();
    if (bounds.isEmpty) return;
    canvas.scale(size.width / 24, size.height / 24);
    final paint = Paint()
      ..color = color
      ..style = fill ? PaintingStyle.fill : PaintingStyle.stroke
      ..strokeWidth = stroke
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;
    canvas.drawPath(path, paint);
  }

  @override
  bool shouldRepaint(covariant _IconPainter old) => old.d != d || old.color != color || old.stroke != stroke || old.fill != fill;
}

/// Enough of the SVG path grammar for the reference icon set, including arcs.
Path parseSvgPath(String src) {
  final p = Path();
  final tokens = RegExp(r'[MmZzLlHhVvCcSsQqTtAa]|[-+]?(?:\d*\.\d+|\d+)(?:[eE][-+]?\d+)?').allMatches(src).map((m) => m.group(0)!).toList();
  var i = 0;
  var cmd = '';
  double cx = 0, cy = 0, sx = 0, sy = 0, lastCx = 0, lastCy = 0;
  var prevCubic = false;
  double read() => double.parse(tokens[i++]);
  while (i < tokens.length) {
    if (RegExp(r'^[A-Za-z]$').hasMatch(tokens[i])) cmd = tokens[i++];
    final rel = cmd == cmd.toLowerCase();
    final op = cmd.toUpperCase();
    if (op != 'C' && op != 'S') prevCubic = false;
    switch (op) {
      case 'M':
        final x = read(), y = read();
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        p.moveTo(cx, cy);
        sx = cx;
        sy = cy;
        cmd = rel ? 'l' : 'L';
      case 'L':
        final x = read(), y = read();
        cx = rel ? cx + x : x;
        cy = rel ? cy + y : y;
        p.lineTo(cx, cy);
      case 'H':
        final x = read();
        cx = rel ? cx + x : x;
        p.lineTo(cx, cy);
      case 'V':
        final y = read();
        cy = rel ? cy + y : y;
        p.lineTo(cx, cy);
      case 'C':
        final x1 = rel ? cx + read() : read();
        final y1 = rel ? cy + read() : read();
        lastCx = rel ? cx + read() : read();
        lastCy = rel ? cy + read() : read();
        final x = rel ? cx + read() : read();
        final y = rel ? cy + read() : read();
        p.cubicTo(x1, y1, lastCx, lastCy, x, y);
        cx = x;
        cy = y;
        prevCubic = true;
      case 'S':
        final x1 = prevCubic ? 2 * cx - lastCx : cx;
        final y1 = prevCubic ? 2 * cy - lastCy : cy;
        lastCx = rel ? cx + read() : read();
        lastCy = rel ? cy + read() : read();
        final x = rel ? cx + read() : read();
        final y = rel ? cy + read() : read();
        p.cubicTo(x1, y1, lastCx, lastCy, x, y);
        cx = x;
        cy = y;
        prevCubic = true;
      case 'Q':
        final x1 = rel ? cx + read() : read();
        final y1 = rel ? cy + read() : read();
        final x = rel ? cx + read() : read();
        final y = rel ? cy + read() : read();
        p.quadraticBezierTo(x1, y1, x, y);
        cx = x;
        cy = y;
      case 'A':
        final rx = read().abs(), ry = read().abs();
        final ang = read();
        final large = read() != 0;
        final sweep = read() != 0;
        final x = rel ? cx + read() : read();
        final y = rel ? cy + read() : read();
        _arc(p, cx, cy, rx, ry, ang, large, sweep, x, y);
        cx = x;
        cy = y;
      case 'Z':
        p.close();
        cx = sx;
        cy = sy;
      default:
        if (i < tokens.length && !RegExp(r'^[A-Za-z]$').hasMatch(tokens[i])) i++;
    }
  }
  return p;
}

void _arc(Path path, double x0, double y0, double rx, double ry, double angle, bool large, bool sweep, double x, double y) {
  if (rx == 0 || ry == 0 || (x0 == x && y0 == y)) {
    path.lineTo(x, y);
    return;
  }
  final phi = angle * math.pi / 180;
  final cos = math.cos(phi), sin = math.sin(phi);
  final dx = (x0 - x) / 2, dy = (y0 - y) / 2;
  final x1p = cos * dx + sin * dy;
  final y1p = -sin * dx + cos * dy;
  var rx2 = rx * rx, ry2 = ry * ry;
  final lam = x1p * x1p / rx2 + y1p * y1p / ry2;
  if (lam > 1) {
    final s = math.sqrt(lam);
    rx *= s;
    ry *= s;
    rx2 = rx * rx;
    ry2 = ry * ry;
  }
  final sign = large == sweep ? -1.0 : 1.0;
  final sq = math.max(0.0, (rx2 * ry2 - rx2 * y1p * y1p - ry2 * x1p * x1p) / (rx2 * y1p * y1p + ry2 * x1p * x1p));
  final coef = sign * math.sqrt(sq);
  final cxp = coef * rx * y1p / ry;
  final cyp = coef * -ry * x1p / rx;
  final cx = cos * cxp - sin * cyp + (x0 + x) / 2;
  final cy = sin * cxp + cos * cyp + (y0 + y) / 2;
  double ang(double ux, double uy, double vx, double vy) {
    final dot = ux * vx + uy * vy;
    final det = ux * vy - uy * vx;
    return math.atan2(det, dot);
  }

  final start = ang(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  var delta = ang((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && delta > 0) delta -= 2 * math.pi;
  if (sweep && delta < 0) delta += 2 * math.pi;
  final n = math.max(1, (delta.abs() / (math.pi / 2)).ceil());
  final step = delta / n;
  var t = start;
  for (var k = 0; k < n; k++) {
    final t1 = t + step;
    final a = 4 / 3 * math.tan(step / 4);
    Offset map(double th) => Offset(cx + cos * rx * math.cos(th) - sin * ry * math.sin(th), cy + sin * rx * math.cos(th) + cos * ry * math.sin(th));
    final p0 = map(t);
    final p1 = map(t1);
    final c1 = Offset(p0.dx + a * (-cos * rx * math.sin(t) - sin * ry * math.cos(t)), p0.dy + a * (-sin * rx * math.sin(t) + cos * ry * math.cos(t)));
    final c2 = Offset(p1.dx - a * (-cos * rx * math.sin(t1) - sin * ry * math.cos(t1)), p1.dy - a * (-sin * rx * math.sin(t1) + cos * ry * math.cos(t1)));
    path.cubicTo(c1.dx, c1.dy, c2.dx, c2.dy, p1.dx, p1.dy);
    t = t1;
  }
}

const _paths = {
  'home': 'M3.5 10.2 12 3.5l8.5 6.7V19a1.5 1.5 0 0 1-1.5 1.5h-4.2v-5.6H9.2v5.6H5A1.5 1.5 0 0 1 3.5 19z',
  'compass': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2.2 4.8-4.8 2.2 2.2-4.8z',
  'grid': 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  'heart': 'M12 20.3s-7.8-4.6-8.9-10A4.9 4.9 0 0 1 12 6.6a4.9 4.9 0 0 1 8.9 3.7c-1.1 5.4-8.9 10-8.9 10z',
  'user': 'M16 8a4 4 0 1 0-8 0 4 4 0 1 0 8 0M4.5 20.5a7.5 7.5 0 0 1 15 0',
  'search': 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  'sliders': 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M2 14h4M10 8h4M18 16h4',
  'filter': 'M4 4h16l-5.6 7.4V19l-4.8 1.6V11.4z',
  'pin': 'M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  'bell': 'M6 9a6 6 0 0 1 12 0c0 6.5 2.5 8 2.5 8h-17S6 15.5 6 9M10.2 20.5a2 2 0 0 0 3.6 0',
  'star': 'M12 2.8l2.8 5.8 6.3.9-4.6 4.4 1.1 6.3L12 17.2l-5.6 3 1.1-6.3L2.9 9.5l6.3-.9z',
  'clock': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  'ticket': 'M3.5 8A1.5 1.5 0 0 1 5 6.5h14A1.5 1.5 0 0 1 20.5 8v2a2 2 0 0 0 0 4v2a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 16v-2a2 2 0 0 0 0-4zM14 6.5v11',
  'chart': 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  'qr': 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z',
  'store': 'M4 9.5 5.5 4h13L20 9.5M4 9.5V20h16V9.5M4 9.5a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M10 20v-5h4v5',
  'users': 'M16 19v-1a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v1M9.5 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 19v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8',
  'list': 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  'chat': 'M20.5 12a8 8 0 0 1-11.8 7l-4.2 1.3 1.3-4A8 8 0 1 1 20.5 12z',
  'menu': 'M4 7h16M4 12h16M4 17h16',
  'tag': 'M20.3 13.3 13.3 20.3a1.8 1.8 0 0 1-2.6 0L3.5 13.1V3.5h9.6l7.2 7.2a1.8 1.8 0 0 1 0 2.6zM8 8h.01',
  'plus': 'M12 5v14M5 12h14',
  'logout': 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11',
  'chev': 'm9 18 6-6-6-6',
  'down': 'm6 9 6 6 6-6',
  'back': 'm15 18-6-6 6-6',
  'fwd': 'm9 18 6-6-6-6',
  'check': 'M20 6 9 17l-5-5',
  'share': 'M4.5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h12a1.5 1.5 0 0 0 1.5-1.5v-6.5M16 7l-4-4-4 4M12 3v12',
  'phone': 'M21 16.5v3a1.8 1.8 0 0 1-2 1.8A17.7 17.7 0 0 1 2.7 5 1.8 1.8 0 0 1 4.5 3h3a1.8 1.8 0 0 1 1.8 1.5l.5 2.6a1.8 1.8 0 0 1-.5 1.6L8 10a14 14 0 0 0 6 6l1.3-1.3a1.8 1.8 0 0 1 1.6-.5l2.6.5a1.8 1.8 0 0 1 1.5 1.8z',
  'flame': 'M12 21.5c3.9 0 6.5-2.7 6.5-6.3 0-3.8-2.8-5.6-3.9-8.7-.9 2.5-2.4 3.4-2.4 3.4S12.4 7 10 3.5C8.7 7.4 5.5 9.3 5.5 15.2c0 3.6 2.6 6.3 6.5 6.3z',
  'sparkle': 'M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9zM19 16v4M17 18h4',
  'coffee': 'M17 9h1a3.5 3.5 0 0 1 0 7h-1M4 9h13v7.5A3.5 3.5 0 0 1 13.5 20h-6A3.5 3.5 0 0 1 4 16.5zM7.5 3.5v2.5M10.5 3.5v2.5M13.5 3.5v2.5',
  'utensils': 'M4 3v6.5A2 2 0 0 0 6 11.5h1A2 2 0 0 0 9 9.5V3M6.5 3v18.5M19.5 15V3a4.5 4.5 0 0 0-4.5 4.5V13a2 2 0 0 0 2 2h2.5zm0 0v6.5',
  'bag': 'M5.5 7.5h13l1 13h-15zM9 10V6.5a3 3 0 0 1 6 0V10',
  'nav': 'M3.5 11 20.5 3.5 13 20.5l-1.8-7.7z',
  'info': 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16.5v-5M12 7.8h.01',
  'gift': 'M3.5 8h17v4H3.5zM5 12v8.5h14V12M12 8v12.5',
  'shield': 'M12 21.5s7.5-3.2 7.5-9.5V5.5L12 3 4.5 5.5V12c0 6.3 7.5 9.5 7.5 9.5z',
  'crown': 'M3.5 18 5 7.5l4.5 4.5L12 5l2.5 7 4.5-4.5L20.5 18zM5 21h14',
};
