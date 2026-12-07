import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/session.dart';
import '../../core/widgets.dart';

/// Employees (store owner only): accounts with granular permissions, optionally restricted to one branch.
class EmployeesScreen extends StatefulWidget {
  const EmployeesScreen({super.key});
  @override
  State<EmployeesScreen> createState() => _EmployeesScreenState();
}

class _EmployeesScreenState extends State<EmployeesScreen> {
  late Future<List> _f = _load();
  List _branches = const [];
  List<String> _perms = MerchantSession.employeePerms;
  Future<List> _load() async {
    final r = await Future.wait([context.api.get('/merchant/employees'), context.api.get('/merchant/branches')]);
    _branches = r[1] as List;
    _perms = [for (final p in (r[0]['permissions'] as List)) '$p'];
    return r[0]['rows'] as List;
  }

  void _reload() => setState(() => _f = _load());

  Future<void> _edit([Map? e]) async {
    final c = {for (final k in ['name', 'email', 'phone', 'password']) k: TextEditingController(text: e != null && k != 'password' && e[k] != null ? '${e[k]}' : '')};
    final perms = <String>{...((e?['permissions'] as List?) ?? const ['redeem']).map((x) => '$x')};
    int? branch = (e?['branch_id'] as num?)?.toInt();
    var active = e == null || e['active'] == 1 || e['active'] == true;
    final saved = await openSheet<bool>(
      context,
      (sc) => StatefulBuilder(
        builder: (sc, set) => FormSheet(
          title: e == null ? context.t('موظف جديد', 'New employee') : context.t('تعديل الموظف', 'Edit employee'),
          onSave: () async {
            final body = <String, dynamic>{
              'name': c['name']!.text.trim(),
              'phone': c['phone']!.text.trim(),
              'permissions': perms.toList(),
              'branch_id': branch,
              'active': active,
              if (e == null) 'email': c['email']!.text.trim(),
              if (c['password']!.text.isNotEmpty) 'password': c['password']!.text,
            };
            final ok = await context.act(() => e == null ? context.api.post('/merchant/employees', body) : context.api.patch('/merchant/employees/${e['id']}', body), ok: context.t('تم الحفظ', 'Saved'));
            if (ok && sc.mounted) Navigator.pop(sc, true);
          },
          children: [
            TextField(controller: c['name'], decoration: InputDecoration(labelText: context.t('الاسم *', 'Name *'))),
            gap(),
            TextField(controller: c['email'], enabled: e == null, keyboardType: TextInputType.emailAddress, textDirection: TextDirection.ltr, decoration: InputDecoration(labelText: context.t('البريد (اسم الدخول) *', 'Email (login) *'))),
            gap(),
            TextField(controller: c['phone'], keyboardType: TextInputType.phone, textDirection: TextDirection.ltr, decoration: InputDecoration(labelText: context.t('الهاتف', 'Phone'))),
            gap(),
            TextField(controller: c['password'], obscureText: true, decoration: InputDecoration(labelText: e == null ? context.t('كلمة المرور (8+ أحرف) *', 'Password (8+ characters) *') : context.t('كلمة مرور جديدة (اتركها فارغة للإبقاء)', 'New password (leave empty to keep)'))),
            gap(),
            DropdownButtonFormField<int?>(
              initialValue: branch,
              decoration: InputDecoration(labelText: context.t('الفرع', 'Branch')),
              items: [
                DropdownMenuItem<int?>(value: null, child: Text(context.t('كل الفروع', 'All branches'))),
                for (final b in _branches) DropdownMenuItem<int?>(value: (b['id'] as num).toInt(), child: Text(context.isAr ? '${b['name_ar']}' : '${b['name_en'] ?? b['name_ar']}')),
              ],
              onChanged: (v) => set(() => branch = v),
            ),
            gap(),
            Text(context.t('الصلاحيات', 'Permissions'), style: const TextStyle(fontWeight: FontWeight.w600)),
            for (final p in _perms) CheckboxListTile(contentPadding: EdgeInsets.zero, dense: true, value: perms.contains(p), title: Text(permLabel(context, p)), onChanged: (v) => set(() => v == true ? perms.add(p) : perms.remove(p))),
            if (e != null) SwitchListTile(contentPadding: EdgeInsets.zero, value: active, title: Text(context.t('الحساب مفعّل', 'Account enabled')), onChanged: (v) => set(() => active = v)),
          ],
        ),
      ),
    );
    if (saved == true) _reload();
  }

  Future<void> _delete(Map e) async {
    if (!await context.confirm(context.t('حذف حساب ${e['name']}؟ سيفقد صلاحية الدخول فوراً.', 'Delete ${e['name']}? They lose access immediately.'), danger: true) || !mounted) return;
    if (await context.act(() => context.api.delete('/merchant/employees/${e['id']}'), ok: context.t('تم الحذف', 'Deleted'))) _reload();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(context.t('الموظفون', 'Employees'))),
        floatingActionButton: FloatingActionButton(onPressed: () => _edit(), child: const Icon(Icons.person_add_alt_1)),
        body: AsyncView<List>(
          future: _f,
          onRetry: _reload,
          builder: (c, list) => ListView(padding: const EdgeInsets.all(16), children: [
            if (list.isEmpty) EmptyState(icon: Icons.badge_outlined, text: context.t('لا يوجد موظفون — أضف كاشيراً ليمسح الكوبونات', 'No employees — add a cashier to scan coupons')),
            for (final e in list)
              Card(
                child: ListTile(
                  leading: CircleAvatar(backgroundColor: e['active'] == 1 ? MColors.purple50 : MColors.grey, child: Icon(Icons.person_outline, color: e['active'] == 1 ? MColors.purple : MColors.text3)),
                  title: Text('${e['name']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text('${e['email']}\n${((e['permissions'] as List?) ?? const []).map((p) => permLabel(context, '$p')).join('، ')}', maxLines: 3, overflow: TextOverflow.ellipsis),
                  isThreeLine: true,
                  trailing: PopupMenuButton<String>(
                    onSelected: (v) => v == 'edit' ? _edit(e) : _delete(e),
                    itemBuilder: (_) => [PopupMenuItem(value: 'edit', child: Text(context.t('تعديل', 'Edit'))), PopupMenuItem(value: 'delete', child: Text(context.t('حذف', 'Delete'), style: const TextStyle(color: MColors.red)))],
                  ),
                ),
              ),
          ]),
        ),
      );
}
