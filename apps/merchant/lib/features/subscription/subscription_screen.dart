import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/session.dart';
import '../../core/widgets.dart';

class SubscriptionScreen extends StatefulWidget {
  const SubscriptionScreen({super.key});
  @override
  State<SubscriptionScreen> createState() => _SubscriptionScreenState();
}

class _SubscriptionScreenState extends State<SubscriptionScreen> {
  late Future<List> _f = _load();
  Future<List> _load() => Future.wait([
        context.api.get('/merchant/subscription'),
        context.api.get('/merchant/subscription/plans'),
        context.api.get('/merchant/invoices'),
        context.api.get('/merchant/commissions'),
        context.api.get('/merchant/subscription/stats'),
      ]);

  String _billing(BuildContext c, String? m) => switch (m) {
        'commission_only' => c.t('عمولة فقط', 'Commission only'),
        'fixed_subscription' => c.t('اشتراك ثابت', 'Fixed subscription'),
        'hybrid_subscription' => c.t('هجين', 'Hybrid'),
        _ => m ?? '—',
      };

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(context.t('الاشتراك والعمولة', 'Subscription & commission'))),
      body: FutureBuilder<List>(
        future: _f,
        builder: (c, s) {
          if (s.hasError) return ErrorView(error: s.error!, onRetry: () => setState(() => _f = _load()));
          if (!s.hasData) return const Center(child: CircularProgressIndicator());
          final cur = Map<String, dynamic>.from(s.data![0] is Map ? s.data![0] as Map : const {});
          final plans = s.data![1] is List ? s.data![1] as List : const [];
          final invoices = s.data![2] is List ? s.data![2] as List : const [];
          final commissions = Map<String, dynamic>.from(s.data![3] is Map ? s.data![3] as Map : const {});
          final stats = Map<String, dynamic>.from(s.data![4] is Map ? s.data![4] as Map : const {});
          final sub = cur['subscription'] is Map ? Map<String, dynamic>.from(cur['subscription'] as Map) : null;
          final plan = cur['plan'] is Map ? Map<String, dynamic>.from(cur['plan'] as Map) : null;
          final usage = cur['usage'] is Map ? Map<String, dynamic>.from(cur['usage'] as Map) : const <String, dynamic>{};
          final rule = cur['commission_rule'] is Map
              ? Map<String, dynamic>.from(cur['commission_rule'] as Map)
              : (commissions['rule'] is Map ? Map<String, dynamic>.from(commissions['rule'] as Map) : null);
          final loy = cur['loyalty'] is Map ? Map<String, dynamic>.from(cur['loyalty'] as Map) : null;
          final paid = '${sub?['paid_label'] ?? cur['paid_label'] ?? 'na'}';
          final st = '${sub?['status'] ?? ''}';
          final blocked = ['pending', 'grace', 'suspended'].contains(st);
          final pendingPlan = cur['pending_plan'] is Map ? Map<String, dynamic>.from(cur['pending_plan'] as Map) : null;
          final days = sub?['period_days'] ?? cur['period_days'];
          final left = sub?['days_left'] ?? cur['days_left'];
          final all = stats['all'] is Map ? Map<String, dynamic>.from(stats['all'] as Map) : const <String, dynamic>{};
          final period = stats['period'] is Map ? Map<String, dynamic>.from(stats['period'] as Map) : all;
          final reported = stats['reported_sales'] is Map ? Map<String, dynamic>.from(stats['reported_sales'] as Map) : const <String, dynamic>{};
          final labels = {
            'offers.active.limit': context.t('عروض نشطة', 'Active offers'),
            'offers.monthly.created.limit': context.t('إنشاء عروض / دورة', 'Creates / cycle'),
            'store.branches.limit': context.t('فروع', 'Branches'),
            'staff.accounts.limit': context.t('موظفون', 'Staff'),
            'loyalty.rewards.limit': context.t('مكافآت ولاء', 'Loyalty rewards'),
          };
          return ListView(padding: const EdgeInsets.all(16), children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(
                      child: Text(
                        plan == null ? context.t('لا خطة معيَّنة', 'No plan assigned') : (context.isAr ? '${plan['name_ar']}' : '${plan['name_en'] ?? plan['name_ar']}'),
                        style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16),
                      ),
                    ),
                    if (sub != null) StatusChip(st == 'pending' ? 'awaiting_payment' : st, label: st == 'pending' ? context.t('بانتظار الدفع', 'Awaiting payment') : null),
                  ]),
                  const SizedBox(height: 8),
                  if (sub == null)
                    Text(context.t('وضع التوافق — الحدود الحالية سارية حتى يُعيَّن اشتراك.', 'Compatibility mode — existing limits apply until a plan is assigned.'), style: TextStyle(color: MColors.faintOf(context)))
                  else ...[
                    Text(_billing(context, '${sub['billing_model'] ?? cur['billing_model']}'), style: TextStyle(color: MColors.faintOf(context))),
                    const SizedBox(height: 12),
                    Wrap(spacing: 8, runSpacing: 8, children: [
                      StatusChip(paid),
                      if (rule?['commission_rate'] != null) Chip(label: Text(context.t('عمولة ${rule!['commission_rate']}%', 'Commission ${rule['commission_rate']}%'))),
                      if (loy?['loyalty_rate'] != null) Chip(label: Text(context.t('ولاء ${loy!['loyalty_rate']}%', 'Loyalty ${loy['loyalty_rate']}%'))),
                    ]),
                    const SizedBox(height: 12),
                    Text(context.t('بدأ ${Fmt.dateTime((sub['starts_at'] as num?)?.toInt())}', 'Started ${Fmt.dateTime((sub['starts_at'] as num?)?.toInt())}')),
                    Text(days == null
                        ? context.t('مدة الدورة غير محددة', 'Period length unknown')
                        : context.t('المدة $days يوماً · بقي $left يوماً', '$days days · $left left')),
                    Text(context.t('تنتهي ${Fmt.dateTime((sub['current_period_ends_at'] as num?)?.toInt())}', 'Ends ${Fmt.dateTime((sub['current_period_ends_at'] as num?)?.toInt())}')),
                    if (st == 'pending') Padding(padding: const EdgeInsets.only(top: 8), child: Text(context.t('المتجر مخفي حتى تأكيد الفاتورة.', 'Store is hidden until the invoice is confirmed.'), style: TextStyle(color: MColors.amber))),
                    if (st == 'grace') Padding(padding: const EdgeInsets.only(top: 8), child: Text(context.t('فترة سماح: المتجر مخفي. ادفع الآن أو عدّل العروض الحالية فقط.', 'Grace: store hidden. Pay now or only edit existing offers.'), style: TextStyle(color: MColors.amber))),
                    if (st == 'suspended') Padding(padding: const EdgeInsets.only(top: 8), child: Text(context.t('الاشتراك معلّق.', 'Subscription is suspended.'), style: TextStyle(color: MColors.red))),
                    if (pendingPlan != null) Padding(padding: const EdgeInsets.only(top: 8), child: Text(context.t('خطة مجدولة: ${pendingPlan['name_ar']}', 'Scheduled plan: ${pendingPlan['name_en'] ?? pendingPlan['name_ar']}'))),
                    if (context.session.isOwner) TextButton(
                      onPressed: () async {
                        final ok = await context.act(() => context.api.post('/merchant/subscription/cancel', {'reason': 'app'}), ok: blocked ? context.t('أُلغي الاشتراك', 'Cancelled') : context.t('لن يُجدَّد', 'Will not renew'));
                        if (ok) setState(() => _f = _load());
                      },
                      child: Text(blocked ? context.t('إلغاء الاشتراك', 'Cancel subscription') : context.t('إيقاف التجديد', 'Stop auto-renew')),
                    ),
                  ],
                ]),
              ),
            ),
            const SizedBox(height: 8),
            Text(context.t('نسب العمولة والولاء يضبطها MONARCH ولا يمكن تعديلها من هنا.', 'Commission and loyalty rates are set by MONARCH and cannot be edited here.'), style: TextStyle(color: MColors.faintOf(context))),
            const SizedBox(height: 16),
            Text(context.t('إحصائيات المتجر', 'Store statistics'), style: const TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            KpiGrid([
              Kpi(context.t('استخدامات الدورة', 'Period redemptions'), Fmt.number(period['redemptions'] as num?)),
              Kpi(context.t('سعر العروض', 'Offer sales'), Fmt.money(period['gross'] as num?, ar: context.isAr)),
              Kpi(context.t('عمولة المنصة', 'Platform commission'), Fmt.money(period['commission'] as num?, ar: context.isAr)),
              Kpi(context.t('صافي المتجر', 'Store net'), Fmt.money(period['merchant_net'] as num?, ar: context.isAr)),
              Kpi(context.t('النسبة الفعلية', 'Effective rate'), '${stats['effective_rate'] ?? 0}%'),
              Kpi(context.t('نقاط الولاء', 'Loyalty points'), Fmt.number(stats['loyalty_points_earned'] as num?)),
            ]),
            if (reported.isNotEmpty) ...[
              const SizedBox(height: 8),
              Text(context.t('مبيعات معلَنة — إحصائية فقط ولا تدخل في العمولة أو الولاء.', 'Reported sales — statistical only; never used for commission or loyalty.'), style: TextStyle(color: MColors.faintOf(context), fontSize: 12)),
              Text(context.t('تغطية ${reported['coverage'] ?? 0}%', 'Coverage ${reported['coverage'] ?? 0}%')),
            ],
            const SizedBox(height: 12),
            if (usage.isNotEmpty)
              KpiGrid([
                for (final e in usage.entries)
                  Kpi(labels[e.key] ?? e.key, () {
                    final v = e.value is Map ? Map<String, dynamic>.from(e.value as Map) : const {};
                    if (v['mode'] == 'unlimited') return context.t('غير محدود', 'Unlimited');
                    return '${v['used'] ?? 0} / ${v['limit'] ?? '—'}';
                  }()),
              ]),
            const SizedBox(height: 16),
            Text(context.t('الخطط المتاحة', 'Available plans'), style: const TextStyle(fontWeight: FontWeight.w700)),
            for (final raw in plans)
              Builder(builder: (c) {
                final p = Map<String, dynamic>.from(raw as Map);
                final current = sub != null && sub['plan_id'] == p['id'];
                return Card(
                  child: ListTile(
                    title: Text(c.isAr ? '${p['name_ar']}' : '${p['name_en'] ?? p['name_ar']}'),
                    subtitle: Text('${_billing(c, '${p['billing_model']}')} · ${p['billing_model'] == 'commission_only' ? c.t('بدون رسوم ثابتة', 'No fixed fee') : Fmt.money(p['price'] as num?, ar: c.isAr)}'),
                    trailing: current
                        ? Text(c.t('الحالية', 'Current'))
                        : (c.session.isOwner && !blocked
                            ? TextButton(
                                onPressed: () async {
                                  final ok = await c.act(
                                    () => sub == null
                                        ? c.api.post('/merchant/subscription/subscribe', {'plan_id': p['id']})
                                        : c.api.post('/merchant/subscription/upgrade', {'plan_id': p['id']}),
                                    ok: c.t('تم إرسال الطلب', 'Request sent'),
                                  );
                                  if (ok) setState(() => _f = _load());
                                },
                                child: Text(c.t('طلب', 'Request')),
                              )
                            : null),
                  ),
                );
              }),
            const SizedBox(height: 16),
            Text(context.t('فواتير الاشتراك', 'Subscription invoices'), style: const TextStyle(fontWeight: FontWeight.w700)),
            if (invoices.isEmpty) Text(context.t('لا فواتير', 'No invoices'), style: TextStyle(color: MColors.faintOf(context))),
            for (final raw in invoices)
              Builder(builder: (c) {
                final i = Map<String, dynamic>.from(raw as Map);
                final pay = c.session.isOwner && ['issued', 'pending_payment', 'overdue'].contains('${i['status']}');
                return ListTile(
                  title: Text('${i['invoice_number'] ?? i['id']}'),
                  subtitle: Text('${i['kind'] ?? ''} · ${Fmt.money((i['total'] ?? i['amount']) as num?, ar: c.isAr)}'),
                  trailing: pay
                      ? TextButton(
                          onPressed: () async {
                            final ok = await c.act(
                              () => c.api.post('/merchant/invoices/${i['id']}/payment', {
                                'amount': i['total'] ?? i['amount'],
                                'payment_method': 'bank_transfer',
                              }),
                              ok: c.t('تم إرسال الإثبات', 'Proof submitted'),
                            );
                            if (ok) setState(() => _f = _load());
                          },
                          child: Text(c.t('إثبات دفع', 'Pay')),
                        )
                      : StatusChip('${i['status']}'),
                );
              }),
            const SizedBox(height: 16),
            Text(context.t('آخر العمولات (سعر العرض)', 'Recent commissions (offer price)'), style: const TextStyle(fontWeight: FontWeight.w700)),
            for (final raw in (commissions['recent'] is List ? commissions['recent'] as List : const []))
              Builder(builder: (c) {
                final r = Map<String, dynamic>.from(raw as Map);
                return ListTile(
                  title: Text(Fmt.money(r['gross'] as num?, ar: c.isAr)),
                  subtitle: Text('${r['commission_model'] ?? ''}'),
                  trailing: Text(Fmt.money(r['commission'] as num?, ar: c.isAr)),
                );
              }),
          ]);
        },
      ),
    );
  }
}
