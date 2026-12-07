import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/session.dart';
import '../../core/widgets.dart';

class LoyaltyScreen extends StatefulWidget {
  const LoyaltyScreen({super.key});
  @override
  State<LoyaltyScreen> createState() => _LoyaltyScreenState();
}

class _LoyaltyScreenState extends State<LoyaltyScreen> {
  late Future<List> _f = _load();
  Future<List> _load() => Future.wait([
        context.api.get('/merchant/loyalty/program'),
        context.api.get('/merchant/loyalty/rewards'),
        context.api.get('/merchant/loyalty/transactions'),
        context.api.get('/merchant/invoice-reports'),
      ]);

  Future<void> _addReward() async {
    final name = TextEditingController();
    final pts = TextEditingController(text: '50');
    final saved = await openSheet<bool>(
      context,
      (sc) => FormSheet(
        title: context.t('مكافأة جديدة', 'New reward'),
        onSave: () async {
          final ok = await context.act(
            () => context.api.post('/merchant/loyalty/rewards', {'name_ar': name.text.trim(), 'name_en': name.text.trim(), 'points_required': int.tryParse(pts.text) ?? 0}),
            ok: context.t('تمت الإضافة', 'Added'),
          );
          if (ok && sc.mounted) Navigator.pop(sc, true);
        },
        children: [
          TextField(controller: name, decoration: InputDecoration(labelText: context.t('الاسم', 'Name'))),
          gap(),
          TextField(controller: pts, keyboardType: TextInputType.number, decoration: InputDecoration(labelText: context.t('النقاط المطلوبة', 'Points required'))),
        ],
      ),
    );
    if (saved == true) setState(() => _f = _load());
  }

  @override
  Widget build(BuildContext context) {
    final canManage = context.session.can('loyalty.manage');
    return Scaffold(
      appBar: AppBar(title: Text(context.t('الولاء', 'Loyalty')), actions: [
        if (canManage) IconButton(onPressed: _addReward, icon: const Icon(Icons.add)),
      ]),
      body: FutureBuilder<List>(
        future: _f,
        builder: (c, s) {
          if (s.hasError) return ErrorView(error: s.error!, onRetry: () => setState(() => _f = _load()));
          if (!s.hasData) return const Center(child: CircularProgressIndicator());
          final prog = Map<String, dynamic>.from(s.data![0] is Map ? s.data![0] as Map : const {});
          final rewards = s.data![1] is List ? s.data![1] as List : const [];
          final tx = s.data![2] is List ? s.data![2] as List : const [];
          final sales = Map<String, dynamic>.from(s.data![3] is Map ? s.data![3] as Map : const {});
          return ListView(padding: const EdgeInsets.all(16), children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(context.t('النسبة وسعر النقطة يضبطهما المدير.', 'Rate and point conversion are set by admin.'), style: TextStyle(color: MColors.faintOf(context))),
                  const SizedBox(height: 8),
                  Text('${context.t('الحالة', 'Status')}: ${prog['status'] ?? 'inactive'}'),
                  Text('${context.t('نسبة الولاء', 'Loyalty rate')}: ${prog['loyalty_rate'] ?? '—'}%'),
                  Text('${context.t('ليرة لكل نقطة', 'SYP per point')}: ${prog['currency_per_point'] ?? '—'}'),
                ]),
              ),
            ),
            const SizedBox(height: 12),
            Text(context.t('المكافآت', 'Rewards'), style: const TextStyle(fontWeight: FontWeight.w700)),
            if (rewards.isEmpty) Text(context.t('لا مكافآت', 'No rewards'), style: TextStyle(color: MColors.faintOf(context))),
            for (final raw in rewards)
              Builder(builder: (c) {
                final r = Map<String, dynamic>.from(raw as Map);
                return ListTile(title: Text(c.isAr ? '${r['name_ar']}' : '${r['name_en'] ?? r['name_ar']}'), subtitle: Text('${r['points_required']} ${c.t('نقطة', 'pts')}'));
              }),
            const SizedBox(height: 12),
            Text(context.t('مبيعات معلَنة — ليست سجلات محاسبية موثّقة', 'Merchant-reported sales — not independently verified'), style: const TextStyle(fontWeight: FontWeight.w700)),
            Text(context.t('هذا الرقم لا يدخل في العمولة ولا في نقاط الولاء.', 'This figure never enters commission or loyalty.')),
            const SizedBox(height: 8),
            KpiGrid([
              Kpi(context.t('المجموع', 'Total'), Fmt.money(sales['total'] as num?, ar: context.isAr)),
              Kpi(context.t('فواتير', 'Invoices'), '${sales['count'] ?? 0}'),
              Kpi(context.t('تغطية', 'Coverage'), '${sales['coverage'] ?? 0}%'),
              Kpi(context.t('بدون إدخال', 'Missing'), '${sales['missing'] ?? 0}'),
            ]),
            const SizedBox(height: 12),
            Text(context.t('الحركات', 'Ledger'), style: const TextStyle(fontWeight: FontWeight.w700)),
            for (final raw in tx.take(30))
              Builder(builder: (c) {
                final r = Map<String, dynamic>.from(raw as Map);
                return ListTile(dense: true, title: Text('${r['type']} · ${r['points']}'), subtitle: Text('${r['description'] ?? ''}'));
              }),
          ]);
        },
      ),
    );
  }
}
