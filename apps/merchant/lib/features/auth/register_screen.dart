import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/geo_cache.dart';
import '../../core/session.dart';

/// Merchant application → `POST /auth/register-merchant`. The store is created as *pending*; the admin reviews the
/// documents and approves it from the admin panel (same DB).
class RegisterScreen extends StatefulWidget {
  const RegisterScreen({super.key});
  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final _f = {for (final k in ['name_ar', 'name_en', 'contact_name', 'email', 'phone', 'password', 'address_ar']) k: TextEditingController()};
  String _type = 'restaurant';
  String? _category;
  GeoNode? _loc;
  bool _busy = false, _done = false;
  late final Future<List> _cats = context.api.get('/catalog/categories').then((v) => v as List);

  static const _sectionOf = {'restaurant': 'restaurants', 'cafe': 'cafes', 'store': 'products', 'tourism': 'tourism'};

  Future<void> _submit() async {
    if (_f['name_ar']!.text.trim().isEmpty || _f['email']!.text.trim().isEmpty || _f['password']!.text.length < 8 || _loc == null) {
      showMsg(context, context.t('أكمل الحقول المطلوبة: الاسم، البريد، كلمة مرور 8+ أحرف، والموقع حتى مستوى المدينة/القرية', 'Complete the required fields: name, email, 8+ character password, and location down to city/village'), error: true);
      return;
    }
    setState(() => _busy = true);
    final ok = await context.act(() => context.api.post('/auth/register-merchant', {
          for (final e in _f.entries) e.key: e.value.text.trim(),
          'type': _type,
          'category': _category,
          'locality_id': _loc!.id,
        }));
    if (mounted) {
      setState(() {
        _busy = false;
        _done = ok;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_done) {
      return Scaffold(
        appBar: AppBar(),
        body: EmptyState(
          icon: Icons.mark_email_read_outlined,
          text: context.t('تم إرسال طلبك. سجّل الدخول بالبريد وكلمة المرور لرفع وثائقك ومتابعة حالة الموافقة.', 'Application sent. Sign in with your email and password to upload your documents and follow the approval.'),
          action: FilledButton(onPressed: () => Navigator.pop(context), child: Text(context.t('تسجيل الدخول', 'Sign in'))),
        ),
      );
    }
    Widget field(String k, String ar, String en, {TextInputType? type, bool ltr = false, bool secret = false}) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: TextField(controller: _f[k], keyboardType: type, obscureText: secret, textDirection: ltr ? TextDirection.ltr : null, decoration: InputDecoration(labelText: context.t(ar, en))),
        );
    return Scaffold(
      appBar: AppBar(title: Text(context.t('طلب انضمام شريك', 'Partner application'))),
      body: ListView(padding: const EdgeInsets.all(20), children: [
        SegmentedButton<String>(
          segments: [
            ButtonSegment(value: 'restaurant', label: Text(context.t('مطعم', 'Restaurant'))),
            ButtonSegment(value: 'cafe', label: Text(context.t('مقهى', 'Café'))),
            ButtonSegment(value: 'store', label: Text(context.t('متجر', 'Store'))),
            ButtonSegment(value: 'tourism', label: Text(context.t('سياحة', 'Tourism'))),
          ],
          selected: {_type},
          showSelectedIcon: false,
          onSelectionChanged: (s) => setState(() {
            _type = s.first;
            _category = null;
          }),
        ),
        const SizedBox(height: 14),
        FutureBuilder<List>(
          future: _cats,
          builder: (c, s) {
            final list = (s.data ?? const []).where((x) => x['section'] == _sectionOf[_type] && x['parent_id'] == null).toList();
            if (list.isEmpty) return const SizedBox();
            return Padding(
              padding: const EdgeInsets.only(bottom: 12),
              child: DropdownButtonFormField<String>(
                initialValue: _category,
                decoration: InputDecoration(labelText: context.t('التصنيف', 'Category')),
                items: [for (final x in list) DropdownMenuItem(value: '${x['key']}', child: Text(context.isAr ? '${x['ar']}' : '${x['en']}'))],
                onChanged: (v) => setState(() => _category = v),
              ),
            );
          },
        ),
        field('name_ar', 'اسم المكان (عربي) *', 'Place name (Arabic) *'),
        field('name_en', 'اسم المكان (إنجليزي)', 'Place name (English)', ltr: true),
        field('contact_name', 'اسم المسؤول', 'Contact person'),
        field('email', 'البريد الإلكتروني *', 'Email *', type: TextInputType.emailAddress, ltr: true),
        field('phone', 'الهاتف', 'Phone', type: TextInputType.phone, ltr: true),
        field('password', 'كلمة المرور (8+ أحرف) *', 'Password (8+ characters) *', secret: true),
        ListTile(
          contentPadding: EdgeInsets.zero,
          leading: const Icon(Icons.place_outlined),
          title: Text(_loc == null ? context.t('الموقع (حتى المدينة/القرية) *', 'Location (down to city/village) *') : (context.isAr ? _loc!.ar : _loc!.en)),
          trailing: const Icon(Icons.chevron_right),
          onTap: () async {
            final tree = await GeoCache.get(context.api);
            if (!context.mounted) return;
            final n = await pickGeo(context, tree);
            if (n != null) setState(() => _loc = n);
          },
        ),
        field('address_ar', 'العنوان التفصيلي', 'Street address'),
        const SizedBox(height: 8),
        FilledButton(onPressed: _busy ? null : _submit, child: Text(context.t('إرسال الطلب', 'Submit application'))),
      ]),
    );
  }
}
