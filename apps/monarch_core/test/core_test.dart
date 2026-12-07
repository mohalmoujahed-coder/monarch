import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:monarch_core/monarch_core.dart';

void main() {
  test('parses the real /public/bootstrap geo rows (parent 0 = root, alt at index 8)', () {
    final rows = jsonDecode(File('test/fixtures_geo.json').readAsStringSync()) as List;
    final t = GeoTree.parse(rows);
    final govs = rows.where((r) => r[2] == 0).length;
    expect(govs, greaterThanOrEqualTo(14), reason: 'all Syrian governorates');
    expect(t.children[null]!.length, govs);
    expect(t.search('المدينة الصناعية بعدرا').map((n) => n.en), contains('Adra Industrial City'), reason: 'alt spellings searchable');
    final rif = t.children[null]!.firstWhere((n) => n.ar == 'ريف دمشق');
    final loc = rows.where((r) => r[2] == 3).map((r) => (r[0] as num).toInt()).toSet();
    expect(t.descendants(rif.id).where(loc.contains).length, greaterThan(100), reason: 'Rif Dimashq localities');
    for (final r in rows.where((r) => r[2] == 3).take(50)) {
      expect(t.path((r[0] as num).toInt()).first.parent, isNull);
    }
  });

  test('geoNorm is hamza / spacing tolerant (same rules as the server)', () {
    expect(geoNorm('كفربطنا'), geoNorm('كفر  بطنا'));
    expect(geoNorm('اشرفية الوادي'), geoNorm('أشرفية الوادي'));
    expect(geoNorm('ديرخبية'), geoNorm('دير خبية'));
    expect(geoNorm('قدسيّا'), geoNorm('قدسيا'));
  });
  test('GeoTree parses bootstrap rows, builds paths and searches', () {
    final t = GeoTree.parse([
      [1, null, 0, 'ريف دمشق', 'Rif Dimashq', 33.5, 36.3, ''],
      [2, 1, 1, 'منطقة قطنا', 'Qatana District', null, null, ''],
      [3, 2, 2, 'ناحية قطنا', 'Qatana', null, null, ''],
      [4, 3, 3, 'كفر قوق', 'Kafr Quq', 33.4, 36.0, ''],
    ]);
    expect(t.path(4).map((n) => n.id), [1, 2, 3, 4]);
    expect(t.search('كفرقوق').single.id, 4);
    expect(t.descendants(1), {1, 2, 3, 4});
    expect(t.byId[4]!.level, 'locality');
  });
  test('Syrian mobile is 10 digits starting with 09', () {
    expect(SyrianPhone.canonicalize('0933123456'), '0933123456');
    expect(SyrianPhone.canonicalize('933123456'), '0933123456');
    expect(SyrianPhone.canonicalize('+963 933 123 456'), '0933123456');
    expect(SyrianPhone.canonicalize('00963933123456'), '0933123456');
    expect(SyrianPhone.canonicalize('٠٩٣٣١٢٣٤٥٦'), '0933123456');
    expect(SyrianPhone.canonicalize('093312345'), isNull);
    expect(SyrianPhone.canonicalize('09331234567'), isNull);
    expect(SyrianPhone.canonicalize('0111234567'), isNull);
    expect(SyrianPhone.canonicalize('1234567890'), isNull);
    expect(SyrianPhone.constrain('08'), '0');
    expect(SyrianPhone.constrain('9'), '09');
    expect(SyrianPhone.constrain('093312345678'), '0933123456');
    expect(SyrianPhone.isValid('0933123456'), isTrue);
  });

  test('formatting', () {
    expect(Fmt.number(1234567), '1,234,567');
    expect(Fmt.pct(100000, 60000), 40);
    expect(Fmt.compact(2500000), '2.5M');
    expect(Fmt.date(Date.utc), isNotEmpty);
  });
  test('image references resolve to the backend', () {
    expect(MonarchConfig.image('r-arabic'), endsWith('/img/r-arabic.webp'));
    expect(MonarchConfig.image('/uploads/x.jpg'), endsWith('/uploads/x.jpg'));
    expect(MonarchConfig.image('${MonarchConfig.apiBase}/uploads/x.jpg'), '${MonarchConfig.apiBase}/uploads/x.jpg');
    expect(MonarchConfig.image('https://cdn.x/y.png'), isNull);
    expect(MonarchConfig.image('http://187.77.154.126/uploads/x.jpg'), isNull);
    expect(MonarchConfig.image(null), isNull);
  });

  test('API origin allowlist rejects other hosts and cleartext in production shape', () {
    final base = MonarchConfig.apiUri;
    expect(MonarchConfig.isAllowedUri(base), isTrue);
    expect(MonarchConfig.isAllowedUri(Uri.parse('${MonarchConfig.apiBase}/api/public/bootstrap')), isTrue);
    expect(MonarchConfig.isAllowedUri(Uri.parse('https://evil.example/api')), isFalse);
    expect(MonarchConfig.isAllowedUri(Uri.parse('http://10.0.2.2:8000/api')), isFalse);
    expect(MonarchConfig.isAllowedUri(Uri.parse('http://1.2.3.4/api')), isFalse);
    expect(MonarchConfig.isAllowedUri(Uri.parse('https://${base.host}.evil.example/')), isFalse);
    if (base.hasPort) {
      expect(MonarchConfig.isAllowedUri(base.replace(port: base.port + 1)), isFalse);
    }
    final api = Api(tokenKey: 'allowlist');
    expect(api.uri('/public/bootstrap').host, base.host);
  });
}

class Date {
  static int get utc => DateTime.utc(2026, 11, 24, 21).millisecondsSinceEpoch;
}
