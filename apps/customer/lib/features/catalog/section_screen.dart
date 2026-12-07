import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/models.dart';
import '../../core/refresh.dart';
import '../../core/scope.dart';
import 'cards.dart';

/// One section (restaurants / cafés / products / tourism) with its category chips; Tourism adds a second row of
/// sub-sections (bowling, billiards, PlayStation, VR, escape rooms, resorts, hotels, sports …).
class SectionScreen extends StatefulWidget {
  const SectionScreen({super.key, required this.sectionKey, this.category = 'all'});
  final String sectionKey;
  final String category;
  @override
  State<SectionScreen> createState() => _SectionScreenState();
}

class _SectionScreenState extends State<SectionScreen> {
  late String _cat = widget.category;
  String? _sub;
  bool _stores = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => StoreScope.read(context).track('section_view', null));
  }

  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    final cat = store.catalog!;
    final type = sectionType[widget.sectionKey] ?? widget.sectionKey;
    final accent = MColors.section(type);
    final sec = cat.sections.firstWhere((s) => s['key'] == widget.sectionKey, orElse: () => {'ar': '', 'en': ''});
    final cats = (cat.cats[type] as List? ?? const []);
    final subs = type == 'tourism' && _cat != 'all' ? ((cat.cats['tourismSubs'] as Map? ?? const {})[_cat] as List? ?? const []) : const [];
    bool match(Vendor? v) => v != null && v.type == type && (_cat == 'all' || v.cat == _cat) && (_sub == null || v.sub == _sub);
    final now = DateTime.now().millisecondsSinceEpoch;
    final offers = cat.offers.where((o) => o.endsAt > now && match(cat.vendorOf(o))).toList();
    final vendors = cat.vendors.where(match).toList();
    return Scaffold(
      body: MRefresh(
        onRefresh: () => monarchRefresh(context),
        child: CustomScrollView(slivers: [
        SliverAppBar(
          pinned: true,
          expandedHeight: 150,
          backgroundColor: accent,
          foregroundColor: Colors.white,
          flexibleSpace: FlexibleSpaceBar(
            title: Text(context.isAr ? '${sec['ar']}' : '${sec['en']}', style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700)),
            background: Stack(
                fit: StackFit.expand,
                children: [ColoredBox(color: accent), Opacity(opacity: .28, child: NetImg(offers.isNotEmpty ? offers.first.img : null, tint: accent))]),
          ),
        ),
        SliverToBoxAdapter(
          child: SizedBox(
            height: 56,
            child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(16, 10, 16, 6), children: [
              for (final c in cats)
                Padding(
                  padding: const EdgeInsetsDirectional.only(end: 8),
                  child: ChoiceChip(
                    label: Text(context.tr([c[1], c[2]])),
                    selected: _cat == c[0],
                    selectedColor: accent,
                    labelStyle: TextStyle(color: _cat == c[0] ? Colors.white : null),
                    onSelected: (_) => setState(() {
                      _cat = c[0];
                      _sub = null;
                    }),
                  ),
                ),
            ]),
          ),
        ),
        if (subs.isNotEmpty)
          SliverToBoxAdapter(
            child: SizedBox(
              height: 48,
              child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(16, 2, 16, 6), children: [
                for (final s in subs)
                  Padding(
                    padding: const EdgeInsetsDirectional.only(end: 8),
                    child: FilterChip(
                      label: Text(context.tr([s[1], s[2]])),
                      selected: _sub == s[0],
                      checkmarkColor: accent,
                      selectedColor: accent.withValues(alpha: .14),
                      onSelected: (on) => setState(() => _sub = on ? s[0] : null),
                    ),
                  ),
              ]),
            ),
          ),
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
            child: SegmentedButton<bool>(
              segments: [
                ButtonSegment(value: false, label: Text(context.t('العروض (${offers.length})', 'Offers (${offers.length})'))),
                ButtonSegment(value: true, label: Text(context.t('الأماكن (${vendors.length})', 'Places (${vendors.length})')))
              ],
              selected: {_stores},
              showSelectedIcon: false,
              onSelectionChanged: (s) => setState(() => _stores = s.first),
            ),
          ),
        ),
        if (!_stores && offers.isEmpty)
          SliverToBoxAdapter(
              child:
                  EmptyState(icon: Icons.local_offer_outlined, text: context.t('لا توجد عروض في هذا التصنيف حالياً', 'No offers in this category right now'))),
        if (!_stores) OfferGrid(offers),
        if (_stores && vendors.isEmpty)
          SliverToBoxAdapter(child: EmptyState(icon: Icons.storefront_outlined, text: context.t('لا توجد أماكن بعد', 'No places yet'))),
        if (_stores)
          SliverPadding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
            sliver: SliverList.separated(
                itemCount: vendors.length, separatorBuilder: (_, __) => const SizedBox(height: 10), itemBuilder: (c, i) => VendorTile(vendors[i])),
          ),
      ]),
      ),
    );
  }
}
