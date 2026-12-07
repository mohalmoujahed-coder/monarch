import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/session.dart';

/// Store profile shown to customers (name, tagline, description, contact, hours, logo). Saved to the same
/// `merchants` row the customer app and admin panel read.
class StoreScreen extends StatefulWidget {
  const StoreScreen({super.key});
  @override
  State<StoreScreen> createState() => _StoreScreenState();
}

class _StoreScreenState extends State<StoreScreen> {
  static const _keys = ['name_ar', 'name_en', 'tagline_ar', 'tagline_en', 'desc_ar', 'desc_en', 'phone', 'hours', 'address_ar', 'address_en'];
  final _c = {for (final k in _keys) k: TextEditingController()};
  Map? _store;
  String? _logo;
  bool _busy = false;
  Object? _err;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    try {
      final s = await context.api.get('/merchant/store');
      for (final k in _keys) {
        _c[k]!.text = s[k] == null ? '' : '${s[k]}';
      }
      setState(() {
        _store = s;
        _logo = s['logo_img'];
        _err = null;
      });
    } catch (e) {
      setState(() => _err = e);
    }
  }

  Future<void> _pickLogo() async {
    final r = await FilePicker.platform.pickFiles(type: FileType.image);
    final p = r?.files.single.path;
    if (p == null || !mounted) return;
    try {
      final up = await context.api.upload('/upload', p);
      setState(() => _logo = up['url']);
    } catch (e) {
      if (mounted) showMsg(context, errorText(context, e), error: true);
    }
  }

  Future<void> _save() async {
    setState(() => _busy = true);
    final ok = await context.act(() => context.api.patch('/merchant/store', {for (final k in _keys) k: _c[k]!.text.trim(), 'logo_img': _logo}), ok: context.t('تم حفظ ملف المتجر', 'Store profile saved'));
    if (ok && mounted) await context.session.refresh();
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final canEdit = SessionScope.of(context).can('store.edit');
    final labels = {
      'name_ar': context.t('الاسم (عربي)', 'Name (Arabic)'),
      'name_en': context.t('الاسم (إنجليزي)', 'Name (English)'),
      'tagline_ar': context.t('الشعار (عربي)', 'Tagline (Arabic)'),
      'tagline_en': context.t('الشعار (إنجليزي)', 'Tagline (English)'),
      'desc_ar': context.t('الوصف (عربي)', 'Description (Arabic)'),
      'desc_en': context.t('الوصف (إنجليزي)', 'Description (English)'),
      'phone': context.t('الهاتف', 'Phone'),
      'hours': context.t('ساعات العمل', 'Opening hours'),
      'address_ar': context.t('العنوان (عربي)', 'Address (Arabic)'),
      'address_en': context.t('العنوان (إنجليزي)', 'Address (English)'),
    };
    return Scaffold(
      appBar: AppBar(title: Text(context.t('ملف المتجر', 'Store profile'))),
      body: _store == null
          ? (_err != null ? ErrorView(error: _err!, onRetry: _load) : const Loading())
          : ListView(padding: const EdgeInsets.all(20), children: [
              Row(children: [
                NetImg(_logo ?? _store!['cover'], width: 72, height: 72, radius: 22),
                const SizedBox(width: 14),
                if (canEdit) OutlinedButton.icon(onPressed: _pickLogo, icon: const Icon(Icons.image_outlined), label: Text(context.t('تغيير الشعار', 'Change logo'))),
              ]),
              const SizedBox(height: 16),
              for (final k in _keys)
                Padding(
                  padding: const EdgeInsets.only(bottom: 12),
                  child: TextField(controller: _c[k], enabled: canEdit, maxLines: k.startsWith('desc') ? 4 : 1, decoration: InputDecoration(labelText: labels[k])),
                ),
              if (canEdit) FilledButton(onPressed: _busy ? null : _save, child: Text(context.t('حفظ', 'Save'))),
            ]),
    );
  }
}
