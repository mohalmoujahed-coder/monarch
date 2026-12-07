import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/geo_cache.dart';
import '../../core/session.dart';
import '../../core/widgets.dart';

class BranchesScreen extends StatefulWidget {
  const BranchesScreen({super.key});
  @override
  State<BranchesScreen> createState() => _BranchesScreenState();
}

class _BranchesScreenState extends State<BranchesScreen> {
  late Future<List> _f = _load();
  Future<List> _load() async => (await context.api.get('/merchant/branches')) as List;
  void _reload() => setState(() => _f = _load());

  Future<void> _edit([Map? b]) async {
    final tree = await GeoCache.get(context.api);
    if (!mounted) return;
    final c = {for (final k in ['name_ar', 'name_en', 'address', 'phone', 'hours']) k: TextEditingController(text: b?[k] == null ? '' : '${b![k]}')};
    int? loc = (b?['locality_id'] as num?)?.toInt();
    var active = b == null || b['active'] == 1 || b['active'] == true;
    final saved = await openSheet<bool>(
      context,
      (sc) => StatefulBuilder(
        builder: (sc, set) => FormSheet(
          title: b == null ? context.t('فرع جديد', 'New branch') : context.t('تعديل الفرع', 'Edit branch'),
          onSave: () async {
            if (c['name_ar']!.text.trim().isEmpty || loc == null) {
              showMsg(sc, context.t('الاسم والموقع مطلوبان', 'Name and location are required'), error: true);
              return;
            }
            final body = {for (final e in c.entries) e.key: e.value.text.trim(), 'locality_id': loc, 'active': active};
            final ok = await context.act(() => b == null ? context.api.post('/merchant/branches', body) : context.api.patch('/merchant/branches/${b['id']}', body), ok: context.t('تم الحفظ', 'Saved'));
            if (ok && sc.mounted) Navigator.pop(sc, true);
          },
          children: [
            for (final (k, ar, en) in [('name_ar', 'اسم الفرع (عربي) *', 'Branch name (Arabic) *'), ('name_en', 'اسم الفرع (إنجليزي)', 'Branch name (English)'), ('address', 'العنوان', 'Address'), ('phone', 'الهاتف', 'Phone'), ('hours', 'ساعات العمل', 'Opening hours')])
              Padding(padding: const EdgeInsets.only(bottom: 12), child: TextField(controller: c[k], decoration: InputDecoration(labelText: context.t(ar, en)))),
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.place_outlined),
              title: Text(loc == null ? context.t('الموقع (حتى المدينة/القرية) *', 'Location (city/village) *') : tree.label(loc, context.isAr, depth: 3)),
              trailing: const Icon(Icons.chevron_right),
              onTap: () async {
                final n = await pickGeo(sc, tree);
                if (n != null) set(() => loc = n.id);
              },
            ),
            SwitchListTile(contentPadding: EdgeInsets.zero, value: active, title: Text(context.t('فرع نشط', 'Active branch')), onChanged: (v) => set(() => active = v)),
          ],
        ),
      ),
    );
    if (saved == true) _reload();
  }

  Future<void> _delete(Map b) async {
    if (!await context.confirm(context.t('حذف الفرع "${b['name_ar']}"؟', 'Delete branch "${b['name_en'] ?? b['name_ar']}"?'), danger: true) || !mounted) return;
    if (await context.act(() => context.api.delete('/merchant/branches/${b['id']}'), ok: context.t('تم الحذف', 'Deleted'))) _reload();
  }

  @override
  Widget build(BuildContext context) {
    final s = SessionScope.of(context);
    final ar = context.isAr;
    final canManage = s.can('branches.manage') && s.storeAllows('manage_branches');
    return Scaffold(
      appBar: AppBar(title: Text(context.t('الفروع', 'Branches'))),
      floatingActionButton: canManage ? FloatingActionButton(onPressed: () => _edit(), child: const Icon(Icons.add)) : null,
      body: AsyncView<List>(
        future: _f,
        onRetry: _reload,
        builder: (c, list) => ListView(padding: const EdgeInsets.all(16), children: [
          if (list.isEmpty) EmptyState(icon: Icons.storefront_outlined, text: context.t('لا توجد فروع', 'No branches')),
          for (final b in list)
            Card(
              child: ListTile(
                leading: Icon(Icons.storefront_rounded, color: b['active'] == 1 ? MColors.purple : MColors.text3),
                title: Text(ar ? '${b['name_ar']}' : '${b['name_en'] ?? b['name_ar']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: Text('${b['city'] ?? ''}\n${context.t('${b['redemptions']} استخدام · ${Fmt.money(b['revenue'] as num?, ar: true)}', '${b['redemptions']} redeemed · ${Fmt.money(b['revenue'] as num?, ar: false)}')}'),
                isThreeLine: true,
                trailing: canManage
                    ? PopupMenuButton<String>(
                        onSelected: (v) => v == 'edit' ? _edit(b) : _delete(b),
                        itemBuilder: (_) => [PopupMenuItem(value: 'edit', child: Text(context.t('تعديل', 'Edit'))), PopupMenuItem(value: 'delete', child: Text(context.t('حذف', 'Delete'), style: const TextStyle(color: MColors.red)))],
                      )
                    : null,
              ),
            ),
        ]),
      ),
    );
  }
}
