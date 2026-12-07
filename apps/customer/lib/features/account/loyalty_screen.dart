import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/chrome.dart';
import '../../core/scope.dart';
import '../catalog/vendor_screen.dart';

/// Per-merchant loyalty balances. Not a sixth tab — opened from Account.
class LoyaltyScreen extends StatefulWidget {
  const LoyaltyScreen({super.key});
  @override
  State<LoyaltyScreen> createState() => _LoyaltyScreenState();
}

class _LoyaltyScreenState extends State<LoyaltyScreen> {
  late Future<List> _f = _load();
  Future<List> _load() async {
    final r = await StoreScope.read(context).api.get('/public/loyalty/merchants');
    return r is List ? r : const [];
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(context.t('نقاط الولاء', 'Loyalty points'))),
      body: FutureBuilder<List>(
        future: _f,
        builder: (c, s) {
          if (s.hasError) return ErrorView(error: s.error!, onRetry: () => setState(() => _f = _load()));
          if (!s.hasData) return const Center(child: CircularProgressIndicator());
          final rows = s.data!;
          if (rows.isEmpty) {
            return EmptyState(icon: Icons.stars_outlined, text: context.t('لا توجد برامج ولاء لمتاجر زرتها بعد.', 'No loyalty programs from stores you have visited yet.'));
          }
          return ListView.separated(
            padding: EdgeInsets.fromLTRB(16, 8, 16, CustomerChrome.tabClearance(context)),
            itemCount: rows.length,
            separatorBuilder: (context, index) => const SizedBox(height: 10),
            itemBuilder: (_, i) {
              final m = Map<String, dynamic>.from(rows[i] as Map);
              final paused = m['status'] == 'paused';
              final name = context.tr(m['name']);
              return Card(
                child: ListTile(
                  title: Text(name, style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text(
                    paused
                        ? context.t('البرنامج متوقف مؤقتاً — لا يمكن صرف النقاط', 'Program paused — points cannot be spent')
                        : context.t('متاح ${m['available']} · قيد الانتظار ${m['pending']}', 'Available ${m['available']} · pending ${m['pending']}'),
                  ),
                  trailing: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                    Text('${m['available']}', style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 18)),
                    Text(context.t('نقطة', 'pts'), style: TextStyle(fontSize: 11, color: MColors.faintOf(context))),
                  ]),
                  onTap: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => MerchantLoyaltyScreen(slug: '${m['merchant']}', title: name))),
                ),
              );
            },
          );
        },
      ),
    );
  }
}

class MerchantLoyaltyScreen extends StatefulWidget {
  const MerchantLoyaltyScreen({super.key, required this.slug, required this.title});
  final String slug, title;
  @override
  State<MerchantLoyaltyScreen> createState() => _MerchantLoyaltyScreenState();
}

class _MerchantLoyaltyScreenState extends State<MerchantLoyaltyScreen> {
  late Future<List> _f = _load();
  Future<List> _load() async {
    final api = StoreScope.read(context).api;
    return Future.wait([
      api.get('/public/loyalty/merchants/${widget.slug}/balance'),
      api.get('/public/loyalty/merchants/${widget.slug}/rewards'),
      api.get('/public/loyalty/merchants/${widget.slug}/transactions'),
    ]);
  }

  Future<void> _redeem(Map rw) async {
    final label = context.isAr ? '${rw['name_ar']}' : '${rw['name_en'] ?? rw['name_ar']}';
    final go = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        content: Text(context.t('صرف ${rw['points_required']} نقطة مقابل $label؟', 'Spend ${rw['points_required']} points on $label?')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(d, false), child: Text(context.t('إلغاء', 'Cancel'))),
          FilledButton(onPressed: () => Navigator.pop(d, true), child: Text(context.t('تأكيد', 'Confirm'))),
        ],
      ),
    );
    if (go != true || !mounted) return;
    try {
      await StoreScope.read(context).api.post('/public/loyalty/merchants/${widget.slug}/redeem', {
        'reward_id': rw['id'],
        'idempotency_key': 'c-${DateTime.now().millisecondsSinceEpoch}-${rw['id']}',
      });
      if (!mounted) return;
      showMsg(context, context.t('تم صرف المكافأة', 'Reward redeemed'));
      setState(() => _f = _load());
    } catch (e) {
      if (mounted) showMsg(context, errorText(context, e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(widget.title), actions: [
        IconButton(onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => VendorScreen(vendorId: widget.slug))), icon: const Icon(Icons.storefront_outlined)),
      ]),
      body: FutureBuilder<List>(
        future: _f,
        builder: (c, s) {
          if (s.hasError) return ErrorView(error: s.error!, onRetry: () => setState(() => _f = _load()));
          if (!s.hasData) return const Center(child: CircularProgressIndicator());
          final bal = Map<String, dynamic>.from(s.data![0] as Map? ?? {});
          final rewards = s.data![1] is List ? s.data![1] as List : const [];
          final tx = s.data![2] is List ? s.data![2] as List : const [];
          final paused = bal['paused'] == true;
          final failed = bal['failed_review'] == true;
          return ListView(padding: const EdgeInsets.all(16), children: [
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(context.t('الرصيد المتاح', 'Available balance'), style: TextStyle(color: MColors.faintOf(context))),
                  Text('${bal['available'] ?? 0}', style: const TextStyle(fontSize: 32, fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  Text(context.t('قيد الانتظار: ${bal['pending'] ?? 0} (لا تُصرف حتى تُحتسب)', 'Pending: ${bal['pending'] ?? 0} (not spendable until posted)')),
                  if (paused) Padding(padding: const EdgeInsets.only(top: 8), child: Text(context.t('البرنامج متوقف — الصرف معطّل', 'Program paused — spending disabled'), style: const TextStyle(color: MColors.red, fontWeight: FontWeight.w600))),
                  if (failed) Padding(padding: const EdgeInsets.only(top: 8), child: Text(context.t('بعض النقاط قيد المراجعة', 'Some points are under review'), style: const TextStyle(color: MColors.amber))),
                ]),
              ),
            ),
            const SizedBox(height: 14),
            Text(context.t('المكافآت', 'Rewards'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            if (rewards.isEmpty) Text(context.t('لا مكافآت حالياً', 'No rewards yet'), style: TextStyle(color: MColors.faintOf(context))),
            for (final raw in rewards)
              Builder(builder: (c) {
                final r = Map<String, dynamic>.from(raw as Map);
                final ok = r['reachable'] == true && !paused;
                return Card(
                  child: ListTile(
                    title: Text(c.isAr ? '${r['name_ar']}' : '${r['name_en'] ?? r['name_ar']}'),
                    subtitle: Text(context.t('${r['points_required']} نقطة', '${r['points_required']} points')),
                    trailing: FilledButton(onPressed: ok ? () => _redeem(r) : null, child: Text(context.t('صرف', 'Redeem'))),
                  ),
                );
              }),
            const SizedBox(height: 14),
            Text(context.t('الحركات', 'Activity'), style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700)),
            const SizedBox(height: 8),
            for (final raw in tx)
              Builder(builder: (c) {
                final r = Map<String, dynamic>.from(raw as Map);
                return ListTile(
                  dense: true,
                  title: Text('${r['type']} · ${r['points']}'),
                  subtitle: Text('${r['description'] ?? ''}'),
                  trailing: Text(Fmt.dateTime(r['created_at'] as int?)),
                );
              }),
          ]);
        },
      ),
    );
  }
}
