/// Syrian geography (governorate → district → sub-district → locality) as delivered by the API, plus the
/// hamza / spacing tolerant normaliser used by every search («كفربطنا» = «كفر بطنا», «اشرفية» = «أشرفية»).
class GeoNode {
  final int id;
  final int? parent;
  final String level; // governorate | district | subdistrict | locality
  final String ar, en, alt;
  final double? lat, lng;
  GeoNode(this.id, this.parent, this.level, this.ar, this.en, this.alt, this.lat, this.lng);
}

const geoLevels = ['governorate', 'district', 'subdistrict', 'locality'];

String geoNorm(String? s) {
  var x = (s ?? '').toLowerCase();
  x = x.replaceAll(RegExp('[\u064B-\u065F\u0670\u0640]'), '');
  x = x.replaceAll(RegExp('[أإآٱ]'), 'ا').replaceAll('ؤ', 'و').replaceAll('ئ', 'ي').replaceAll('ء', '');
  x = x.replaceAll('ة', 'ه').replaceAll('ى', 'ي');
  x = x.replaceAll(RegExp(r'[^\p{L}\p{N}]+', unicode: true), '');
  return x;
}

class GeoTree {
  final Map<int, GeoNode> byId;
  final Map<int?, List<GeoNode>> children;
  GeoTree(this.byId, this.children);

  /// Accepts the compact bootstrap rows `[id, parent, levelIndex, ar, en, lat, lng, alt, ...]`
  /// or the shared `/geo/all` objects `{id, p, l, ar, en, lat, lng, alt}`.
  factory GeoTree.parse(List rows) {
    final byId = <int, GeoNode>{};
    final ch = <int?, List<GeoNode>>{};
    for (final r in rows) {
      GeoNode n;
      if (r is List) {
        final li = r[2];
        // bootstrap row: [id, parent (0 = root), levelIdx 0..3, ar, en, lat, lng, slug, alt-spellings]
        final p = (r[1] as num?)?.toInt();
        n = GeoNode((r[0] as num).toInt(), p == 0 ? null : p, li is num ? geoLevels[li.toInt().clamp(0, 3)] : li.toString(), '${r[3]}', '${r[4]}',
            r.length > 8 ? '${r[8] ?? ''}' : '', (r[5] as num?)?.toDouble(), (r[6] as num?)?.toDouble());
      } else {
        final m = r as Map;
        n = GeoNode((m['id'] as num).toInt(), (m['p'] as num?)?.toInt(), '${m['l']}', '${m['ar']}', '${m['en']}', '${m['alt'] ?? ''}', (m['lat'] as num?)?.toDouble(), (m['lng'] as num?)?.toDouble());
      }
      byId[n.id] = n;
    }
    for (final n in byId.values) {
      (ch[n.parent] ??= []).add(n);
    }
    for (final l in ch.values) {
      l.sort((a, b) => a.ar.compareTo(b.ar));
    }
    return GeoTree(byId, ch);
  }

  List<GeoNode> path(int? id) {
    final out = <GeoNode>[];
    var n = id == null ? null : byId[id];
    while (n != null) {
      out.insert(0, n);
      n = n.parent == null ? null : byId[n.parent];
    }
    return out;
  }

  String label(int? id, bool ar, {int depth = 2}) {
    final p = path(id);
    if (p.isEmpty) return '';
    return p.reversed.take(depth).map((n) => ar ? n.ar : n.en).join(ar ? '، ' : ', ');
  }

  List<GeoNode> search(String q, {String? level, int limit = 40}) {
    final k = geoNorm(q);
    if (k.isEmpty) return [];
    final hits = byId.values.where((n) => (level == null || n.level == level) && (geoNorm(n.ar).contains(k) || geoNorm(n.en).contains(k) || geoNorm(n.alt).contains(k))).toList();
    hits.sort((a, b) {
      final sa = geoNorm(a.ar).startsWith(k) ? 0 : 1, sb = geoNorm(b.ar).startsWith(k) ? 0 : 1;
      return sa != sb ? sa - sb : a.ar.length - b.ar.length;
    });
    return hits.take(limit).toList();
  }

  /// All ids under [id] (inclusive) — used to filter stores by any geography level.
  Set<int> descendants(int id) {
    final out = <int>{id};
    final stack = [id];
    while (stack.isNotEmpty) {
      for (final c in children[stack.removeLast()] ?? const <GeoNode>[]) {
        if (out.add(c.id)) stack.add(c.id);
      }
    }
    return out;
  }
}
