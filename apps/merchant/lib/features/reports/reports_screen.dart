import 'dart:io';

import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/session.dart';
import '../../core/widgets.dart';

/// Finance & reports: balances are computed by the server from the transactions ledger
/// (gross − commission = net; net − payouts = due). Excel/PDF files are generated server-side.
class ReportsScreen extends StatefulWidget {
  const ReportsScreen({super.key});
  @override
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen> {
  String _period = 'daily';
  late Future<List> _f = _load();
  Future<List> _load() => Future.wait([context.api.get('/merchant/reports', {'period': _period}), context.api.get('/merchant/ledger', {'limit': 50})]);
  bool _exporting = false;

  Future<void> _export(String kind, String fmt) async {
    setState(() => _exporting = true);
    try {
      final f = await context.api.download('/merchant/export/$kind.$fmt', {'lang': context.isAr ? 'ar' : 'en'});
      final dir = await getTemporaryDirectory();
      final file = File('${dir.path}/${f.name}');
      await file.writeAsBytes(f.bytes);
      await Share.shareXFiles([XFile(file.path, mimeType: f.type)], subject: f.name);
    } catch (e) {
      if (mounted) showMsg(context, errorText(context, e), error: true);
    } finally {
      if (mounted) setState(() => _exporting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final ar = context.isAr;
    final canExport = SessionScope.of(context).storeAllows('export_reports');
    return Scaffold(
      appBar: AppBar(
        title: Text(context.t('التقارير والمالية', 'Reports & finance')),
        actions: [
          if (canExport)
            PopupMenuButton<(String, String)>(
              enabled: !_exporting,
              icon: _exporting ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.download_outlined),
              onSelected: (v) => _export(v.$1, v.$2),
              itemBuilder: (_) => [
                for (final (k, a, e) in [(_period, 'تقرير الفترة', 'Period report'), ('offers', 'أداء العروض', 'Offer performance'), ('ledger', 'كشف الحساب', 'Statement')])
                  // Excel only: the server's "pdf" export is a printable web page (print → Save as PDF), which is
                  // offered on the web dashboard where the browser's print dialog is available.
                  PopupMenuItem(value: (k, 'xlsx'), child: Text('${context.t(a, e)} · Excel')),
              ],
            ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async => setState(() => _f = _load()),
        child: AsyncView<List>(
          future: _f,
          onRetry: () => setState(() => _f = _load()),
          builder: (c, d) {
            final rep = d[0] as Map, led = d[1] as Map;
            final fin = (rep['finance'] ?? led['finance']) as Map?;
            final s = rep['series'] as Map;
            return ListView(padding: const EdgeInsets.all(16), children: [
              if (fin != null) ...[
                KpiGrid([
                  Kpi(context.t('إجمالي المبيعات', 'Gross sales'), Fmt.money(fin['gross'] as num?, ar: ar), icon: Icons.payments_outlined),
                  Kpi(context.t('عمولة المنصة (${fin['commission_rate']}%)', 'Commission (${fin['commission_rate']}%)'), Fmt.money(fin['commission'] as num?, ar: ar), icon: Icons.percent, color: MColors.amber),
                  Kpi(context.t('صافي مستحقاتك', 'Your net'), Fmt.money(fin['net'] as num?, ar: ar), icon: Icons.account_balance_wallet_outlined, color: MColors.green),
                  Kpi(context.t('المستحق للمنصة', 'Due to platform'), Fmt.money(fin['due'] as num?, ar: ar), icon: Icons.receipt_long_outlined, color: MColors.red),
                ]),
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Text(context.t('مدفوع: ${Fmt.money(fin['paid'] as num?, ar: true)} · ${fin['redemptions']} استخدام', 'Paid: ${Fmt.money(fin['paid'] as num?, ar: false)} · ${fin['redemptions']} redemptions'), style: const TextStyle(fontSize: 12, color: MColors.text3)),
                ),
              ],
              gap(),
              SegmentedButton<String>(
                segments: [ButtonSegment(value: 'daily', label: Text(context.t('يومي', 'Daily'))), ButtonSegment(value: 'weekly', label: Text(context.t('أسبوعي', 'Weekly'))), ButtonSegment(value: 'monthly', label: Text(context.t('شهري', 'Monthly')))],
                selected: {_period},
                showSelectedIcon: false,
                onSelectionChanged: (v) => setState(() {
                  _period = v.first;
                  _f = _load();
                }),
              ),
              gap(),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(context.t('الإيراد', 'Revenue'), style: const TextStyle(fontWeight: FontWeight.w700)),
                    gap(),
                    Bars(values: [for (final v in s['revenue'] as List) v as num], labels: [for (final v in s['keys'] as List) '$v'], color: MColors.gold),
                  ]),
                ),
              ),
              SectionHeader(context.t('العروض', 'Offers')),
              for (final o in rep['offers'] as List)
                ListTile(
                  dense: true,
                  title: Text(ar ? '${o['title_ar']}' : '${o['title_en'] ?? o['title_ar']}', maxLines: 1, overflow: TextOverflow.ellipsis),
                  subtitle: Text(context.t('${o['views']} مشاهدة · ${o['claims']} حجز · ${o['redemptions']} استخدام', '${o['views']} views · ${o['claims']} claims · ${o['redemptions']} redeemed')),
                  trailing: Text(Fmt.money(o['revenue'] as num?, ar: ar)),
                ),
              SectionHeader(context.t('كشف الحساب', 'Statement')),
              if ((led['rows'] as List).isEmpty) EmptyState(icon: Icons.receipt_long_outlined, text: context.t('لا حركات بعد', 'No entries yet')),
              for (final r in led['rows'] as List)
                ListTile(
                  dense: true,
                  leading: Icon(r['kind'] == 'payout' ? Icons.call_received_rounded : Icons.call_made_rounded, color: r['kind'] == 'payout' ? MColors.green : MColors.purple),
                  title: Text(r['kind'] == 'payout' ? context.t('دفعة مسددة', 'Payout') : '${r['offer'] ?? context.t('استخدام كوبون', 'Redemption')}', maxLines: 1, overflow: TextOverflow.ellipsis),
                  subtitle: Text(Fmt.dateTime(r['created_at'] as int?)),
                  trailing: Text(Fmt.money((r['kind'] == 'payout' ? r['amount'] : r['gross']) as num?, ar: ar), style: const TextStyle(fontWeight: FontWeight.w600)),
                ),
            ]);
          },
        ),
      ),
    );
  }
}
