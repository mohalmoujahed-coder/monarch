import 'package:monarch_core/monarch_core.dart';

/// Syrian geography (governorate → district → subdistrict → locality) from `/api/geo/all`, loaded once.
class GeoCache {
  static GeoTree? _tree;
  static Future<GeoTree> get(Api api) async => _tree ??= GeoTree.parse((await api.get('/geo/all')) as List);
}
