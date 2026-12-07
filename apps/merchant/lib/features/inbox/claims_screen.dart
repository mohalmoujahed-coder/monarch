import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/session.dart';

class ClaimsScreen extends StatefulWidget {
  const ClaimsScreen({super.key});
  @override
  State<ClaimsScreen> createState() => _ClaimsScreenState();
}

class _ClaimsScreenState extends State<ClaimsScreen> {
  String? _status;
  final _q = TextEditingController();
  late Future<List> _f = _load();
  Future<List> _load() async => (await context.api.get('/merchant/claims', {'status': _status, 'q': _q.text.trim(), 'limit': 100})) as List;

  @override
  Widget build(BuildContext context) {
    final ar = context.isAr;
    return Scaffold(
      appBar: AppBar(title: Text(context.t('سجل الكوبونات', 'Coupon history'))),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 0),
          child: TextField(
            controller: _q,
            textDirection: TextDirection.ltr,
            onSubmitted: (_) => setState(() => _f = _load()),
            decoration: InputDecoration(prefixIcon: const Icon(Icons.search), hintText: context.t('ابحث برمز الكوبون', 'Search by code')),
          ),
        ),
        SizedBox(
          height: 52,
          child: ListView(scrollDirection: Axis.horizontal, padding: const EdgeInsets.fromLTRB(16, 8, 16, 4), children: [
            for (final (v, a, e) in [(null, 'الكل', 'All'), ('claimed', 'محجوز', 'Claimed'), ('redeemed', 'مستخدم', 'Redeemed'), ('cancelled', 'ملغى', 'Cancelled')])
              Padding(
                padding: const EdgeInsetsDirectional.only(end: 8),
                child: ChoiceChip(
                    label: Text(context.t(a, e)),
                    selected: _status == v,
                    onSelected: (_) => setState(() {
                          _status = v;
                          _f = _load();
                        })),
              ),
          ]),
        ),
        Expanded(
          child: AsyncView<List>(
            future: _f,
            onRetry: () => setState(() => _f = _load()),
            builder: (c, list) => list.isEmpty
                ? EmptyState(icon: Icons.confirmation_number_outlined, text: context.t('لا نتائج', 'No results'))
                : ListView.separated(
                    itemCount: list.length,
                    separatorBuilder: (_, __) => const Divider(height: 1),
                    itemBuilder: (c, i) {
                      final r = list[i];
                      return ListTile(
                        title: Text('${r['code']}', textDirection: TextDirection.ltr, textAlign: ar ? TextAlign.right : TextAlign.left, style: const TextStyle(fontWeight: FontWeight.w700)),
                        subtitle: Text('${ar ? r['title_ar'] : r['title_en'] ?? r['title_ar']}\n${r['name'] ?? context.t('عميل', 'Customer')} · ${r['branch'] ?? ''} · ${Fmt.dateTime((r['redeemed_at'] ?? r['created_at']) as int?)}', maxLines: 2, overflow: TextOverflow.ellipsis),
                        isThreeLine: true,
                        trailing: StatusChip('${r['status']}'),
                      );
                    },
                  ),
          ),
        ),
      ]),
    );
  }
}
