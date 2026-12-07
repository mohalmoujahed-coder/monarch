import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/session.dart';

/// Verification documents (commercial register, licence, ID). Reviewed and approved by the admin panel.
class DocumentsScreen extends StatefulWidget {
  const DocumentsScreen({super.key});
  @override
  State<DocumentsScreen> createState() => _DocumentsScreenState();
}

class _DocumentsScreenState extends State<DocumentsScreen> {
  late Future<List> _f = _load();
  bool _busy = false;
  Future<List> _load() async => (await context.api.get('/merchant/documents')) as List;
  void _reload() => setState(() => _f = _load());

  String _kind(String k) => switch (k) {
        'commercial_register' => context.t('السجل التجاري', 'Commercial register'),
        'license' => context.t('الترخيص', 'License'),
        'id' => context.t('الهوية', 'ID'),
        _ => context.t('أخرى', 'Other'),
      };

  Future<void> _upload() async {
    final kind = await showModalBottomSheet<String>(
      context: context,
      showDragHandle: true,
      builder: (c) => SafeArea(child: Column(mainAxisSize: MainAxisSize.min, children: [for (final k in ['commercial_register', 'license', 'id', 'other']) ListTile(title: Text(_kind(k)), onTap: () => Navigator.pop(c, k))])),
    );
    if (kind == null) return;
    final r = await FilePicker.platform.pickFiles(type: FileType.custom, allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp']);
    final path = r?.files.single.path;
    if (path == null || !mounted) return;
    setState(() => _busy = true);
    final ok = await context.act(() => context.api.upload('/merchant/documents', path, fields: {'kind': kind}), ok: context.t('تم الرفع — بانتظار المراجعة', 'Uploaded — awaiting review'));
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) _reload();
  }

  Future<void> _delete(Map d) async {
    if (!await context.confirm(context.t('حذف هذا المستند؟', 'Delete this document?'), danger: true) || !mounted) return;
    if (await context.act(() => context.api.delete('/merchant/documents/${d['id']}'), ok: context.t('تم الحذف', 'Deleted'))) _reload();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(context.t('الوثائق', 'Documents'))),
        floatingActionButton: FloatingActionButton.extended(onPressed: _busy ? null : _upload, icon: _busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.upload_file), label: Text(context.t('رفع مستند', 'Upload'))),
        body: AsyncView<List>(
          future: _f,
          onRetry: _reload,
          builder: (c, list) => ListView(padding: const EdgeInsets.fromLTRB(16, 16, 16, 96), children: [
            Text(context.t('ارفع السجل التجاري والترخيص (PDF أو صورة، حتى 10 ميغابايت). تراجعها الإدارة قبل تفعيل المتجر.', 'Upload your commercial register and licence (PDF or image, up to 10 MB). The admin reviews them before activating the store.'), style: const TextStyle(color: MColors.text2, height: 1.5)),
            const SizedBox(height: 12),
            if (list.isEmpty) EmptyState(icon: Icons.description_outlined, text: context.t('لم تُرفع وثائق بعد', 'No documents uploaded yet')),
            for (final d in list)
              Card(
                child: ListTile(
                  leading: const Icon(Icons.description_outlined),
                  title: Text(_kind('${d['kind']}'), style: const TextStyle(fontWeight: FontWeight.w700)),
                  subtitle: Text('${d['original_name']} · ${Fmt.date(d['created_at'] as int?)}${d['review_note'] != null ? '\n${d['review_note']}' : ''}'),
                  trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                    StatusChip('${d['status']}'),
                    if (d['status'] != 'approved') IconButton(onPressed: () => _delete(d), icon: const Icon(Icons.delete_outline, color: MColors.red)),
                  ]),
                ),
              ),
          ]),
        ),
      );
}
