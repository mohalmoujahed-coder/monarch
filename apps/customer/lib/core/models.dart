/// Catalogue models parsed from `GET /api/public/bootstrap` (same payload as the web app).
class Vendor {
  final String id; // slug
  final int mid;
  final String type, cat;
  final String? sub;
  final Map name, tagline, address;
  final String? img, logoImg, phone, hours, video;
  final List gallery, logo, area, branches, services;
  final double rating;
  final int reviews;
  final int? loc;
  final double? lat, lng;
  final Map socials;
  Vendor.fromJson(Map j)
      : id = j['id'],
        mid = (j['mid'] as num).toInt(),
        type = j['type'] ?? 'store',
        cat = j['cat'] ?? '',
        sub = j['sub'],
        name = j['name'] ?? const {},
        tagline = j['tagline'] ?? const {},
        address = j['address'] ?? const {},
        img = j['img'],
        logoImg = j['logoImg'],
        phone = j['phone'],
        hours = j['hours'],
        video = j['video'],
        gallery = j['gallery'] ?? const [],
        logo = j['logo'] ?? const ['M', 'M', '#6C2BD9'],
        area = j['area'] ?? const ['', ''],
        branches = j['branches'] ?? const [],
        services = j['services'] ?? const [],
        rating = (j['rating'] as num?)?.toDouble() ?? 0,
        reviews = (j['reviews'] as num?)?.toInt() ?? 0,
        loc = (j['loc'] as num?)?.toInt(),
        lat = (j['lat'] as num?)?.toDouble(),
        lng = (j['lng'] as num?)?.toDouble(),
        socials = j['socials'] is Map ? j['socials'] : const {};
}

class Offer {
  final String id; // slug used by the API
  final int oid;
  final String v; // vendor slug
  final Map title;
  final Map? desc;
  final int old, price, sold, endsAt, startsAt;
  final int? max, left;
  final String? img;
  final List tags, gallery;
  final dynamic terms;
  Offer.fromJson(Map j)
      : id = j['id'],
        oid = (j['oid'] as num).toInt(),
        v = j['v'],
        title = j['title'] ?? const {},
        desc = j['desc'] is Map ? j['desc'] : null,
        old = (j['old'] as num).toInt(),
        price = (j['price'] as num).toInt(),
        sold = (j['sold'] as num?)?.toInt() ?? 0,
        endsAt = (j['endsAt'] as num).toInt(),
        startsAt = (j['startsAt'] as num?)?.toInt() ?? 0,
        max = (j['max'] as num?)?.toInt(),
        left = (j['left'] as num?)?.toInt(),
        img = j['img'],
        tags = j['tags'] ?? const [],
        gallery = j['gallery'] ?? const [],
        terms = j['terms'];
  int get pct => old <= 0 ? 0 : ((1 - price / old) * 100).round();
  bool get endingSoon => endsAt - DateTime.now().millisecondsSinceEpoch < 3 * 86400000;
}

class PromoBanner {
  final int id;
  final Map title, sub;
  final String? media, mediaType, placement, section;
  final Map? link;
  PromoBanner.fromJson(Map j)
      : id = (j['id'] as num).toInt(),
        title = j['title'] ?? const {},
        sub = j['sub'] ?? const {},
        media = j['media'],
        mediaType = j['mediaType'],
        placement = j['placement'],
        section = j['section'],
        link = j['link'] is Map ? j['link'] : null;
}

/// Section keys used by the API ↔ merchant types.
const sectionType = {'restaurants': 'restaurant', 'cafes': 'cafe', 'products': 'store', 'tourism': 'tourism'};

class Catalog {
  final List sections; // [{key, ar, en, visible}]
  final Map cats; // type → [[key, ar, en]], tourismSubs → {cat: [[key, ar, en]]}
  final List<Vendor> vendors;
  final List<Offer> offers;
  final List<PromoBanner> banners;
  final Map settings;
  final List geoRows;
  late final Map<String, Vendor> vendorById = {for (final v in vendors) v.id: v};
  Catalog.fromJson(Map j)
      : sections = (j['sections'] as List?) ?? const [],
        cats = (j['cats'] as Map?) ?? const {},
        vendors = [for (final v in (j['vendors'] as List? ?? const [])) Vendor.fromJson(v)],
        offers = [for (final o in (j['offers'] as List? ?? const [])) Offer.fromJson(o)],
        banners = [for (final b in (j['banners'] as List? ?? const [])) PromoBanner.fromJson(b)],
        settings = (j['settings'] as Map?) ?? const {},
        geoRows = (j['geo'] as List?) ?? const [];
  Vendor? vendorOf(Offer o) => vendorById[o.v];
  List<Offer> offersOf(String vendor) => offers.where((o) => o.v == vendor).toList();
  List<Offer> offersOfType(String type) => offers.where((o) => vendorById[o.v]?.type == type).toList();
}
