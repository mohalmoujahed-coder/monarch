import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/session.dart';
import '../../core/widgets.dart';

/// Store overview: KPIs, 30-day series, top offers and latest coupons — all computed by the server from the
/// real claims/transactions/events tables.
class OverviewScreen extends StatefulWidget {
  const OverviewScreen({super.key});
  @override
  State<OverviewScreen> createState() => _OverviewScreenState();
}

class _OverviewScreenState extends State<OverviewScreen> {
  String _period = 'daily';
  late Future<dynamic> _f = _load();
  Future<dynamic> _load() => context.api.get('/merchant/overview', {'period': _period});

  @override
  Widget build(BuildContext context) {
    final ar = context.isAr;
    return RefreshIndicator(
      onRefresh: () async => setState(() => _f = _load()),
      child: AsyncView<dynamic>(
        future: _f,
        onRetry: () => setState(() => _f = _load()),
        builder: (c, d) {
          final k = d['kpis'] as Map, all = d['all'] as Map, s = d['series'] as Map;
          return ListView(padding: const EdgeInsets.all(16), children: [
            SegmentedButton<String>(
              segments: [
                ButtonSegment(value: 'daily', label: Text(context.t('اليوم', 'Today'))),
                ButtonSegment(value: 'weekly', label: Text(context.t('الأسبوع', 'Week'))),
                ButtonSegment(value: 'monthly', label: Text(context.t('الشهر', 'Month'))),
              ],
              selected: {_period},
              showSelectedIcon: false,
              onSelectionChanged: (v) => setState(() {
                _period = v.first;
                _f = _load();
              }),
            ),
            gap(),
            KpiGrid([
              Kpi(context.t('كوبونات محجوزة', 'Coupons claimed'), Fmt.number(k['claims']), icon: Icons.confirmation_number_outlined),
              Kpi(context.t('كوبونات مستخدمة', 'Redeemed'), Fmt.number(k['redemptions']), icon: Icons.check_circle_outline, color: MColors.green),
              Kpi(context.t('الإيراد', 'Revenue'), Fmt.money(k['revenue'], ar: ar), icon: Icons.payments_outlined, color: MColors.gold),
              Kpi(context.t('عمولة المنصة', 'Commission'), Fmt.money(k['commission'], ar: ar), icon: Icons.percent_rounded, color: MColors.amber),
              Kpi(context.t('زيارات المتجر', 'Store views'), Fmt.number(k['storeViews']), icon: Icons.storefront_outlined),
              Kpi(context.t('مشاهدات العروض', 'Offer views'), Fmt.number(k['offerViews']), icon: Icons.visibility_outlined),
              Kpi(context.t('عملاء', 'Customers'), Fmt.number(k['customers']), icon: Icons.people_outline),
              Kpi(context.t('التقييم', 'Rating'), '${k['rating'] ?? '—'} (${k['reviews']})', icon: Icons.star_outline_rounded, color: MColors.gold),
            ]),
            gap(),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(context.t('الاستخدامات', 'Redemptions'), style: const TextStyle(fontWeight: FontWeight.w700)),
                  gap(),
                  Bars(values: [for (final v in s['redemptions'] as List) v as num], labels: [for (final v in s['keys'] as List) '$v']),
                  gap(8),
                  Text(context.t('الإجمالي منذ البداية: ${Fmt.number(all['redemptions'])} استخدام · ${Fmt.money(all['revenue'], ar: true)}', 'All time: ${Fmt.number(all['redemptions'])} redemptions · ${Fmt.money(all['revenue'], ar: false)}'), style: const TextStyle(fontSize: 12, color: MColors.text3)),
                ]),
              ),
            ),
            SectionHeader(context.t('أفضل العروض', 'Top offers')),
            for (final o in d['top'] as List)
              ListTile(
                title: Text(ar ? '${o['title_ar']}' : '${o['title_en'] ?? o['title_ar']}', maxLines: 1, overflow: TextOverflow.ellipsis),
                subtitle: Text(context.t('${o['claims']} حجز · ${o['redemptions']} استخدام', '${o['claims']} claims · ${o['redemptions']} redeemed')),
                trailing: Text(Fmt.money(o['revenue'], ar: ar), style: const TextStyle(fontWeight: FontWeight.w600)),
              ),
            SectionHeader(context.t('أحدث الكوبونات', 'Latest coupons')),
            for (final r in d['recent'] as List)
              ListTile(
                dense: true,
                title: Text('${r['code']}', textDirection: TextDirection.ltr, textAlign: ar ? TextAlign.right : TextAlign.left),
                subtitle: Text('${ar ? r['title_ar'] : r['title_en'] ?? r['title_ar']} · ${Fmt.dateTime(r['created_at'] as int?)}', maxLines: 1, overflow: TextOverflow.ellipsis),
                trailing: StatusChip('${r['status']}'),
              ),
            if ((d['branches'] as List).length > 1) ...[
              SectionHeader(context.t('الفروع', 'Branches')),
              for (final b in d['branches'] as List)
                ListTile(title: Text(ar ? '${b['name_ar']}' : '${b['name_en'] ?? b['name_ar']}'), subtitle: Text(context.t('${b['redemptions']} استخدام', '${b['redemptions']} redeemed')), trailing: Text(Fmt.money(b['revenue'], ar: ar))),
            ],
          ]);
        },
      ),
    );
  }
}
