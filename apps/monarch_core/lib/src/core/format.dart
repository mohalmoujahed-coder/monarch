/// Number / money / date formatting shared by both apps (Syrian pound, Damascus time).
class Fmt {
  static String n(num? n) => number(n);
  static String number(num? n) {
    if (n == null) return '—';
    final s = n.round().abs().toString();
    final b = StringBuffer();
    for (var i = 0; i < s.length; i++) {
      if (i > 0 && (s.length - i) % 3 == 0) b.write(',');
      b.write(s[i]);
    }
    return (n < 0 ? '-' : '') + b.toString();
  }

  static String money(num? n, {bool ar = true}) => n == null ? '—' : '${number(n)} ${ar ? 'ل.س' : 'SYP'}';

  static String compact(num? n) {
    if (n == null) return '—';
    final a = n.abs();
    if (a >= 1e9) return '${(n / 1e9).toStringAsFixed(a >= 1e10 ? 0 : 2)}B';
    if (a >= 1e6) return '${(n / 1e6).toStringAsFixed(a >= 1e7 ? 0 : 1)}M';
    if (a >= 1e4) return '${(n / 1e3).toStringAsFixed(0)}K';
    return number(n);
  }

  static int pct(num old, num price) => old <= 0 ? 0 : ((1 - price / old) * 100).round();

  /// Epoch milliseconds → Damascus wall-clock (UTC+3).
  static DateTime damascus(int ms) => DateTime.fromMillisecondsSinceEpoch(ms, isUtc: true).add(const Duration(hours: 3));
  static String two(int v) => v.toString().padLeft(2, '0');
  static String date(int? ms) {
    if (ms == null) return '—';
    final d = damascus(ms);
    return '${d.year}/${two(d.month)}/${two(d.day)}';
  }

  static String dateTime(int? ms) {
    if (ms == null) return '—';
    final d = damascus(ms);
    return '${date(ms)} ${two(d.hour)}:${two(d.minute)}';
  }

  /// Remaining time until [ms], e.g. "3d 4h" / "٣ أيام".
  static String left(int ms, {bool ar = true}) {
    final diff = ms - DateTime.now().millisecondsSinceEpoch;
    if (diff <= 0) return ar ? 'انتهى' : 'Ended';
    final d = diff ~/ 86400000, h = (diff % 86400000) ~/ 3600000, m = (diff % 3600000) ~/ 60000;
    if (d > 0) return ar ? '$d يوم $h س' : '${d}d ${h}h';
    if (h > 0) return ar ? '$h س $m د' : '${h}h ${m}m';
    return ar ? '$m دقيقة' : '${m}m';
  }
}
