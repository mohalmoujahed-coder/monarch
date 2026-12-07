import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/chrome.dart';
import '../../core/models.dart';
import '../../core/refresh.dart';
import '../../core/scope.dart';
import 'cards.dart';
import 'section_screen.dart';

const _worldIcon = {'restaurants': 'utensils', 'cafes': 'coffee', 'products': 'bag', 'tourism': 'compass'};
const _worldShade = {
  'restaurants': [Color(0xD93C1608), Color(0x1A3C1608)],
  'cafes': [Color(0xD93A2414), Color(0x1A3A2414)],
  'products': [Color(0xE61E0A46), Color(0x1A1E0A46)],
  'tourism': [Color(0xD90A2824), Color(0x1A0A2824)],
};
const _worldDescAr = {'restaurants': 'مطابخ عالمية وأجواء راقية', 'cafes': 'قهوة مختصة وحلويات', 'products': 'عطور، أزياء وتقنية', 'tourism': 'ألعاب، منتجعات ومغامرات'};
const _worldDescEn = {'restaurants': 'Global cuisines, refined settings', 'cafes': 'Specialty coffee & desserts', 'products': 'Fragrance, fashion & tech', 'tourism': 'Games, resorts & adventures'};

/// Reference categories hub: one full-bleed world tile per section, then its subcategory circles.
class CategoriesScreen extends StatelessWidget {
  const CategoriesScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final cat = StoreScope.of(context).catalog!;
    final sections = cat.sections.where((s) => s['visible'] != false).toList();
    return MRefresh(
      onRefresh: () => monarchRefresh(context),
      child: ListView(
      padding: EdgeInsets.fromLTRB(18, 12, 18, CustomerChrome.tabClearance(context)),
      children: [
        Text(context.t('التصنيفات', 'Categories'), style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700, height: 1.2)),
        const SizedBox(height: 6),
        Text(context.t('ثلاثة عوالم، تجربة واحدة', 'Three worlds, one experience'), style: TextStyle(color: MColors.mutedOf(context), fontSize: 14.5, height: 1.6)),
        const SizedBox(height: 18),
        for (final s in sections) ...[
          _WorldTile(s, cat),
          const SizedBox(height: 14),
        ],
        for (final s in sections) _Subcats(s, cat),
      ],
    ),
    );
  }
}

class _WorldTile extends StatelessWidget {
  const _WorldTile(this.s, this.cat);
  final Map s;
  final Catalog cat;
  @override
  Widget build(BuildContext context) {
    final key = '${s['key']}';
    final type = sectionType[key] ?? key;
    final offers = cat.offersOfType(type);
    final vendorImgs = cat.vendors.where((v) => v.type == type).map((v) => v.img).whereType<String>();
    final img = offers.isNotEmpty ? offers.first.img : (vendorImgs.isEmpty ? null : vendorImgs.first);
    final shade = _worldShade[key] ?? _worldShade['products']!;
    final n = offers.length;
    return ClipRRect(
      borderRadius: BorderRadius.circular(28),
      child: Material(
        color: MColors.section(key),
        child: InkWell(
          onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => SectionScreen(sectionKey: key))),
          child: SizedBox(
            height: 150,
            child: Stack(fit: StackFit.expand, children: [
              if (img != null) NetImg(img, tint: MColors.section(key)),
              DecoratedBox(decoration: BoxDecoration(gradient: LinearGradient(begin: AlignmentDirectional.centerStart, end: AlignmentDirectional.centerEnd, colors: shade))),
              Padding(
                padding: const EdgeInsetsDirectional.fromSTEB(20, 18, 16, 16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Container(
                    width: 36,
                    height: 36,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: const Color(0x29FFFFFF), borderRadius: BorderRadius.circular(12)),
                    child: MIcon(_worldIcon[key] ?? 'grid', size: 18, color: MColors.gold2),
                  ),
                  const SizedBox(height: 8),
                  Text(context.isAr ? '${s['ar']}' : '${s['en']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 22, fontWeight: FontWeight.w700, height: 1.1)),
                  Text(context.isAr ? (_worldDescAr[key] ?? '') : (_worldDescEn[key] ?? ''), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Color(0xC7FFFFFF), fontSize: 12.5)),
                ]),
              ),
              PositionedDirectional(
                bottom: 16,
                end: 16,
                child: Container(
                  height: 30,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  decoration: BoxDecoration(color: const Color(0xEBFFFFFF), borderRadius: BorderRadius.circular(10)),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Text(context.t('$n عرض', '$n offers'), style: const TextStyle(color: MColors.night, fontSize: 12, fontWeight: FontWeight.w600)),
                    const MIcon('fwd', size: 14, color: MColors.night),
                  ]),
                ),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

class _Subcats extends StatelessWidget {
  const _Subcats(this.s, this.cat);
  final Map s;
  final Catalog cat;
  @override
  Widget build(BuildContext context) {
    final key = '${s['key']}';
    final type = sectionType[key] ?? key;
    final raw = (cat.cats[type] as List? ?? const []).where((c) => c is List && c.isNotEmpty && '${c[0]}' != 'all').toList();
    if (raw.isEmpty) return const SizedBox.shrink();
    return Padding(
      padding: const EdgeInsets.only(top: 18),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(context.isAr ? '${s['ar']}' : '${s['en']}', style: const TextStyle(fontSize: 19, fontWeight: FontWeight.w700)),
        const SizedBox(height: 14),
        GridView.count(
          crossAxisCount: 4,
          shrinkWrap: true,
          physics: const NeverScrollableScrollPhysics(),
          mainAxisSpacing: 14,
          crossAxisSpacing: 10,
          childAspectRatio: .58,
          children: [
            for (final c in raw)
              InkWell(
                onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => SectionScreen(sectionKey: key, category: '${c[0]}'))),
                child: Column(children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(22),
                    child: SizedBox(width: 64, height: 64, child: NetImg(_thumb(cat, type, '${c[0]}'), tint: MColors.section(key))),
                  ),
                  const SizedBox(height: 7),
                  Text(context.isAr ? '${c[1]}' : '${c.length > 2 ? c[2] : c[1]}', maxLines: 2, overflow: TextOverflow.ellipsis, textAlign: TextAlign.center, style: TextStyle(fontSize: 11.5, height: 1.35, color: MColors.mutedOf(context))),
                ]),
              ),
          ],
        ),
      ]),
    );
  }

  String? _thumb(Catalog cat, String type, String catKey) {
    final v = cat.vendors.where((v) => v.type == type && v.cat == catKey && v.img != null);
    if (v.isNotEmpty) return v.first.img;
    final offers = cat.offersOfType(type).where((o) => cat.vendorOf(o)?.cat == catKey && o.img != null);
    return offers.isEmpty ? null : offers.first.img;
  }
}
