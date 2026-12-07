import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/chrome.dart';
import '../../core/models.dart';
import '../../core/refresh.dart';
import '../../core/scope.dart';
import 'cards.dart';

/// Discover: full-text search over offers and places, with filters (section, category, area, price) and sorting.
class SearchScreen extends StatefulWidget {
  const SearchScreen({super.key});
  @override
  State<SearchScreen> createState() => _SearchScreenState();
}

enum Sort { relevance, discount, priceLow, priceHigh, ending, popular, newest }

class _SearchScreenState extends State<SearchScreen> {
  final _q = TextEditingController();
  String? _type, _cat;
  GeoNode? _area;
  RangeValues? _price;
  Sort _sort = Sort.relevance;

  @override
  void dispose() {
    _q.dispose();
    super.dispose();
  }

  String _sortLabel(Sort s) => switch (s) {
        Sort.relevance => context.t('الأنسب', 'Best match'),
        Sort.discount => context.t('أعلى خصم', 'Biggest discount'),
        Sort.priceLow => context.t('السعر: من الأقل', 'Price: low to high'),
        Sort.priceHigh => context.t('السعر: من الأعلى', 'Price: high to low'),
        Sort.ending => context.t('ينتهي قريباً', 'Ending soon'),
        Sort.popular => context.t('الأكثر طلباً', 'Most popular'),
        Sort.newest => context.t('الأحدث', 'Newest'),
      };

  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    final cat = store.catalog!;
    final now = DateTime.now().millisecondsSinceEpoch;
    final all = cat.offers.where((o) => o.endsAt > now).toList();
    final maxPrice = all.isEmpty ? 1.0 : all.map((o) => o.price).reduce((a, b) => a > b ? a : b).toDouble();
    final k = geoNorm(_q.text);
    final areaIds = _area == null ? null : store.geo!.descendants(_area!.id);
    bool vendorOk(Vendor? v) =>
        v != null && (_type == null || v.type == _type) && (_cat == null || v.cat == _cat || v.sub == _cat) && (areaIds == null || areaIds.contains(v.loc));
    bool textOk(Offer o, Vendor v) => k.isEmpty || [o.title['ar'], o.title['en'], v.name['ar'], v.name['en'], ...v.area].any((s) => geoNorm('$s').contains(k));
    final res = all.where((o) {
      final v = cat.vendorOf(o);
      return vendorOk(v) && textOk(o, v!) && (_price == null || (o.price >= _price!.start && o.price <= _price!.end));
    }).toList();
    switch (_sort) {
      case Sort.discount:
        res.sort((a, b) => b.pct.compareTo(a.pct));
      case Sort.priceLow:
        res.sort((a, b) => a.price.compareTo(b.price));
      case Sort.priceHigh:
        res.sort((a, b) => b.price.compareTo(a.price));
      case Sort.ending:
        res.sort((a, b) => a.endsAt.compareTo(b.endsAt));
      case Sort.popular:
        res.sort((a, b) => b.sold.compareTo(a.sold));
      case Sort.newest:
        res.sort((a, b) => b.startsAt.compareTo(a.startsAt));
      case Sort.relevance:
        break;
    }
    final places = k.isEmpty
        ? <Vendor>[]
        : cat.vendors.where((v) => vendorOk(v) && [v.name['ar'], v.name['en'], ...v.area].any((s) => geoNorm('$s').contains(k))).toList();
    final cats = _type == null ? const [] : (cat.cats[_type] as List? ?? const []).where((c) => c[0] != 'all').toList();
    return MRefresh(
      onRefresh: () => monarchRefresh(context),
      child: CustomScrollView(slivers: [
      SliverAppBar(floating: true, title: Text(context.t('اكتشف', 'Discover'))),
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
          child: TextField(
            controller: _q,
            onChanged: (_) => setState(() {}),
            onSubmitted: (v) => store.api.post('/public/events', {
              'events': [
                {
                  'type': 'search',
                  'meta': {'q': v}
                }
              ]
            }).catchError((_) => null),
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(
              prefixIcon: const Icon(Icons.search_rounded),
              hintText: context.t('ابحث عن عرض، مطعم، لعبة، منطقة…', 'Search offers, places, games, areas…'),
              suffixIcon: _q.text.isEmpty ? null : IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => setState(_q.clear)),
            ),
          ),
        ),
      ),
      SliverToBoxAdapter(
        child: SizedBox(
          height: 46,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
            for (final s in cat.sections.where((s) => s['visible'] != false))
              Padding(
                padding: const EdgeInsetsDirectional.only(end: 8),
                child: ChoiceChip(
                  label: Text(context.isAr ? '${s['ar']}' : '${s['en']}'),
                  selected: _type == sectionType[s['key']],
                  onSelected: (on) => setState(() {
                    _type = on ? sectionType[s['key']] : null;
                    _cat = null;
                  }),
                  labelStyle: TextStyle(color: _type == sectionType[s['key']] ? Colors.white : null),
                ),
              ),
          ]),
        ),
      ),
      if (cats.isNotEmpty)
        SliverToBoxAdapter(
          child: SizedBox(
            height: 46,
            child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.symmetric(horizontal: 16), children: [
              for (final c in cats)
                Padding(
                    padding: const EdgeInsetsDirectional.only(end: 8),
                    child:
                        FilterChip(label: Text(context.tr([c[1], c[2]])), selected: _cat == c[0], onSelected: (on) => setState(() => _cat = on ? c[0] : null))),
            ]),
          ),
        ),
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 4, 12, 0),
          child: Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
            ActionChip(
              avatar: const Icon(Icons.place_outlined, size: 18),
              label: Text(_area == null ? context.t('كل المناطق', 'All areas') : (context.isAr ? _area!.ar : _area!.en)),
              onPressed: () async {
                final n = await pickGeo(context, store.geo!, localitiesOnly: false);
                setState(() => _area = n);
              },
            ),
            ActionChip(
                avatar: const Icon(Icons.payments_outlined, size: 18),
                label: Text(_price == null ? context.t('كل الأسعار', 'Any price') : '${Fmt.compact(_price!.start)} – ${Fmt.compact(_price!.end)}'),
                onPressed: () => _pickPrice(maxPrice)),
            PopupMenuButton<Sort>(
              initialValue: _sort,
              onSelected: (s) => setState(() => _sort = s),
              itemBuilder: (_) => [for (final s in Sort.values) PopupMenuItem(value: s, child: Text(_sortLabel(s)))],
              child: Chip(avatar: const Icon(Icons.sort_rounded, size: 18), label: Text(_sortLabel(_sort))),
            ),
            if (_area != null || _price != null || _type != null)
              TextButton(
                  onPressed: () => setState(() {
                        _area = null;
                        _price = null;
                        _type = null;
                        _cat = null;
                      }),
                  child: Text(context.t('مسح الفلاتر', 'Clear filters'))),
          ]),
        ),
      ),
      if (places.isNotEmpty) ...[
        SliverToBoxAdapter(child: SectionHeader(context.t('أماكن', 'Places'))),
        SliverPadding(
            padding: const EdgeInsets.symmetric(horizontal: 16),
            sliver: SliverList.separated(
                itemCount: places.length.clamp(0, 5), separatorBuilder: (_, __) => const SizedBox(height: 8), itemBuilder: (c, i) => VendorTile(places[i]))),
      ],
      SliverToBoxAdapter(child: SectionHeader(context.t('${res.length} عرض', '${res.length} offers'))),
      if (res.isEmpty)
        SliverToBoxAdapter(
            child: EmptyState(
                icon: Icons.search_off_rounded, text: context.t('لا نتائج مطابقة — جرّب كلمات أو فلاتر أخرى', 'No matches — try other words or filters'))),
      OfferGrid(res),
      SliverToBoxAdapter(child: SizedBox(height: CustomerChrome.tabClearance(context))),
    ]),
    );
  }

  Future<void> _pickPrice(double max) async {
    var v = _price ?? RangeValues(0, max);
    final r = await showModalBottomSheet<RangeValues>(
      context: context,
      showDragHandle: true,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text('${Fmt.money(v.start, ar: context.isAr)} – ${Fmt.money(v.end, ar: context.isAr)}', style: const TextStyle(fontWeight: FontWeight.w700)),
            RangeSlider(values: v, min: 0, max: max, divisions: 40, activeColor: MColors.purple, onChanged: (x) => set(() => v = x)),
            FilledButton(onPressed: () => Navigator.pop(c, v), child: Text(context.t('تطبيق', 'Apply'))),
          ]),
        ),
      ),
    );
    if (r != null) setState(() => _price = r);
  }
}
