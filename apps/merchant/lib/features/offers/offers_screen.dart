import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/session.dart';
import '../../core/widgets.dart';

/// Offers: list with live stats, create / edit (linked to one or many branches), pause / resume / submit, delete.
/// New or edited offers go to admin review unless the store has auto-publish.
class OffersScreen extends StatefulWidget {
  const OffersScreen({super.key});
  @override
  State<OffersScreen> createState() => _OffersScreenState();
}

class _OffersScreenState extends State<OffersScreen> {
  late Future<List> _f = _load();
  List _branches = const [];
  int? _remaining;
  int? _monthlyLeft;
  bool _writeBlocked = false;
  Future<List> _load() async {
    final r = await Future.wait([
      context.api.get('/merchant/offers'),
      context.api.get('/merchant/branches'),
      context.api.get('/merchant/subscription'),
    ]);
    _branches = r[1] as List;
    final sub = r[2] is Map ? Map<String, dynamic>.from(r[2] as Map) : <String, dynamic>{};
    final st = sub['subscription'] is Map ? '${(sub['subscription'] as Map)['status']}' : '';
    _writeBlocked = ['pending', 'grace', 'suspended'].contains(st);
    if (sub['enforced'] == true) {
      final slot = (sub['usage'] is Map ? sub['usage']['offers.active.limit'] : null);
      final monthly = (sub['usage'] is Map ? sub['usage']['offers.monthly.created.limit'] : null);
      _remaining = slot is Map ? (slot['remaining'] as num?)?.toInt() : null;
      _monthlyLeft = monthly is Map ? (monthly['remaining'] as num?)?.toInt() : null;
    } else {
      _remaining = null;
      _monthlyLeft = null;
    }
    return r[0] as List;
  }

  void _reload() => setState(() => _f = _load());

  Future<void> _action(Map o, String action) async {
    if (await context.act(() => context.api.patch('/merchant/offers/${o['id']}', {'action': action}), ok: context.t('تم التحديث', 'Updated'))) _reload();
  }

  Future<void> _delete(Map o) async {
    if (!await context.confirm(context.t('حذف العرض "${o['title_ar']}"؟', 'Delete offer "${o['title_en'] ?? o['title_ar']}"?'), danger: true)) return;
    if (!mounted) return;
    if (await context.act(() => context.api.delete('/merchant/offers/${o['id']}'), ok: context.t('تم الحذف', 'Deleted'))) _reload();
  }

  Future<void> _edit([Map? o]) async {
    final saved = await openSheet<bool>(context, (c) => OfferForm(offer: o, branches: _branches));
    if (saved == true) _reload();
  }

  @override
  Widget build(BuildContext context) {
    final s = SessionScope.of(context);
    final ar = context.isAr;
    final canCreate = !_writeBlocked && s.storeAllows('create_offers') && (_remaining == null || _remaining! > 0) && (_monthlyLeft == null || _monthlyLeft! > 0);
    return Scaffold(
      floatingActionButton: canCreate ? FloatingActionButton.extended(onPressed: () => _edit(), icon: const Icon(Icons.add), label: Text(context.t('عرض جديد', 'New offer'))) : null,
      body: RefreshIndicator(
        onRefresh: () async => _reload(),
        child: AsyncView<List>(
          future: _f,
          onRetry: _reload,
          builder: (c, list) => list.isEmpty
              ? ListView(children: [EmptyState(icon: Icons.local_offer_outlined, text: context.t('لا توجد عروض بعد — أضف أول عرض', 'No offers yet — add your first one'))])
              : ListView.separated(
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
                  itemCount: list.length,
                  separatorBuilder: (_, __) => gap(8),
                  itemBuilder: (c, i) {
                    final o = list[i] as Map;
                    final status = o['expired'] == true ? 'expired' : '${o['status']}';
                    final bids = ((o['branch_ids'] as List?) ?? const []).map((e) => (e as num).toInt()).toSet();
                    final bnames = _branches.where((b) => bids.contains((b['id'] as num).toInt())).map((b) => ar ? b['name_ar'] : b['name_en'] ?? b['name_ar']).join('، ');
                    return Card(
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(14, 12, 6, 8),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Row(children: [
                            NetImg(o['img'], width: 54, height: 54, radius: 12, small: true),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Text(ar ? '${o['title_ar']}' : '${o['title_en'] ?? o['title_ar']}', maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700)),
                                Text('${Fmt.money(o['price'] as num?, ar: ar)} · ${context.t('بدلاً من', 'was')} ${Fmt.number(o['old_price'] as num?)}', style: const TextStyle(fontSize: 12.5, color: MColors.text2)),
                              ]),
                            ),
                            StatusChip(status),
                            PopupMenuButton<String>(
                              onSelected: (v) => v == 'edit' ? _edit(o) : v == 'delete' ? _delete(o) : _action(o, v),
                              itemBuilder: (_) => [
                                PopupMenuItem(value: 'edit', child: Text(context.t('تعديل', 'Edit'))),
                                if (o['status'] == 'active') PopupMenuItem(value: 'pause', child: Text(context.t('إيقاف مؤقت', 'Pause'))),
                                if (o['status'] == 'paused' && !_writeBlocked) PopupMenuItem(value: 'resume', child: Text(context.t('استئناف', 'Resume'))),
                                if ((o['status'] == 'draft' || o['status'] == 'rejected') && !_writeBlocked) PopupMenuItem(value: 'submit', child: Text(context.t('إرسال للمراجعة', 'Submit for review'))),
                                PopupMenuItem(value: 'delete', child: Text(context.t('حذف', 'Delete'), style: const TextStyle(color: MColors.red))),
                              ],
                            ),
                          ]),
                          gap(8),
                          Wrap(spacing: 14, runSpacing: 4, children: [
                            Text(context.t('${o['views']} مشاهدة', '${o['views']} views'), style: const TextStyle(fontSize: 12, color: MColors.text3)),
                            Text(context.t('${o['claims']} حجز', '${o['claims']} claims'), style: const TextStyle(fontSize: 12, color: MColors.text3)),
                            Text(context.t('${o['redemptions'] ?? 0} استخدام', '${o['redemptions'] ?? 0} redeemed'), style: const TextStyle(fontSize: 12, color: MColors.text3)),
                            Text(context.t('ينتهي ${Fmt.date(o['ends_at'] as int?)}', 'Ends ${Fmt.date(o['ends_at'] as int?)}'), style: const TextStyle(fontSize: 12, color: MColors.text3)),
                          ]),
                          if (bnames.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text('${context.t('الفروع: ', 'Branches: ')}$bnames', style: const TextStyle(fontSize: 12, color: MColors.text2))),
                          if (o['reject_reason'] != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text('${context.t('سبب الرفض: ', 'Rejected: ')}${o['reject_reason']}', style: const TextStyle(fontSize: 12, color: MColors.red))),
                        ]),
                      ),
                    );
                  },
                ),
        ),
      ),
    );
  }
}

class OfferForm extends StatefulWidget {
  const OfferForm({super.key, this.offer, required this.branches});
  final Map? offer;
  final List branches;
  @override
  State<OfferForm> createState() => _OfferFormState();
}

class _OfferFormState extends State<OfferForm> {
  late final Map o = widget.offer ?? const {};
  late final _c = {
    for (final k in ['title_ar', 'title_en', 'desc_ar', 'desc_en', 'old_price', 'price', 'max_claims']) k: TextEditingController(text: o[k] == null ? '' : '${o[k]}'),
  };
  late final _terms = TextEditingController(text: ((o['terms_ar'] as List?) ?? const []).join('\n'));
  late final _termsEn = TextEditingController(text: ((o['terms_en'] as List?) ?? const []).join('\n'));
  late DateTime _start = o['starts_at'] != null ? DateTime.fromMillisecondsSinceEpoch(o['starts_at']) : DateTime.now();
  late DateTime _end = o['ends_at'] != null ? DateTime.fromMillisecondsSinceEpoch(o['ends_at']) : DateTime.now().add(const Duration(days: 14));
  late Set<int> _bids = {...((o['branch_ids'] as List?) ?? const []).map((e) => (e as num).toInt())};
  late String? _img = o['img'];
  bool _busy = false, _uploading = false;

  @override
  void initState() {
    super.initState();
    if (_bids.isEmpty && widget.branches.length == 1) _bids = {(widget.branches.first['id'] as num).toInt()};
  }

  Future<void> _pickImage() async {
    final r = await FilePicker.platform.pickFiles(type: FileType.image);
    final path = r?.files.single.path;
    if (path == null || !mounted) return;
    setState(() => _uploading = true);
    try {
      final up = await context.api.upload('/upload', path);
      setState(() => _img = up['url']);
    } catch (e) {
      if (mounted) showMsg(context, errorText(context, e), error: true);
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  Future<void> _save({bool draft = false}) async {
    final old = int.tryParse(_c['old_price']!.text.replaceAll(',', '')), price = int.tryParse(_c['price']!.text.replaceAll(',', ''));
    if (_c['title_ar']!.text.trim().isEmpty || old == null || price == null || price >= old || price <= 0) {
      showMsg(context, context.t('أدخل العنوان وسعرين صحيحين (السعر بعد الخصم أقل من الأصلي)', 'Enter a title and valid prices (offer price below the original)'), error: true);
      return;
    }
    if (!_end.isAfter(_start)) {
      showMsg(context, context.t('تاريخ الانتهاء يجب أن يكون بعد البداية', 'End date must be after the start'), error: true);
      return;
    }
    if (_bids.isEmpty) {
      showMsg(context, context.t('اختر فرعاً واحداً على الأقل', 'Choose at least one branch'), error: true);
      return;
    }
    List<String> lines(TextEditingController c) => c.text.split('\n').map((e) => e.trim()).where((e) => e.isNotEmpty).toList();
    final body = {
      for (final k in ['title_ar', 'title_en', 'desc_ar', 'desc_en']) k: _c[k]!.text.trim(),
      'old_price': old,
      'price': price,
      'max_claims': int.tryParse(_c['max_claims']!.text),
      'starts_at': _start.millisecondsSinceEpoch,
      'ends_at': _end.millisecondsSinceEpoch,
      'terms_ar': lines(_terms),
      'terms_en': lines(_termsEn),
      'branch_ids': _bids.toList(),
      'img': _img,
      if (draft) 'draft': true,
    };
    setState(() => _busy = true);
    final id = o['id'];
    final ok = await context.act(() => id == null ? context.api.post('/merchant/offers', body) : context.api.patch('/merchant/offers/$id', body),
        ok: context.session.storeAllows('auto_publish') && context.session.storePerms['auto_publish'] == true ? context.t('تم النشر', 'Published') : context.t('تم الحفظ — بانتظار مراجعة الإدارة', 'Saved — awaiting admin review'));
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) Navigator.pop(context, true);
  }

  Future<void> _pickDate(bool start) async {
    final d = await showDatePicker(context: context, initialDate: start ? _start : _end, firstDate: DateTime.now().subtract(const Duration(days: 1)), lastDate: DateTime.now().add(const Duration(days: 730)));
    if (d == null) return;
    setState(() => start ? _start = DateTime(d.year, d.month, d.day, _start.hour, _start.minute) : _end = DateTime(d.year, d.month, d.day, 23, 59));
  }

  @override
  Widget build(BuildContext context) {
    final ar = context.isAr;
    Widget f(String k, String l, {TextInputType? type, int lines = 1}) => Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: TextField(controller: _c[k], keyboardType: type, maxLines: lines, decoration: InputDecoration(labelText: l)),
        );
    return FormSheet(
      title: o['id'] == null ? context.t('عرض جديد', 'New offer') : context.t('تعديل العرض', 'Edit offer'),
      onSave: _busy ? () {} : () => _save(),
      saveLabel: context.t('حفظ وإرسال', 'Save & submit'),
      children: [
        Row(children: [
          NetImg(_img, width: 84, height: 84, radius: 16),
          const SizedBox(width: 14),
          OutlinedButton.icon(onPressed: _uploading ? null : _pickImage, icon: _uploading ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.image_outlined), label: Text(context.t('صورة العرض', 'Offer image'))),
        ]),
        gap(),
        f('title_ar', context.t('العنوان (عربي) *', 'Title (Arabic) *')),
        f('title_en', context.t('العنوان (إنجليزي)', 'Title (English)')),
        Row(children: [
          Expanded(child: f('old_price', context.t('السعر الأصلي *', 'Original price *'), type: TextInputType.number)),
          const SizedBox(width: 10),
          Expanded(child: f('price', context.t('السعر بعد الخصم *', 'Offer price *'), type: TextInputType.number)),
        ]),
        f('max_claims', context.t('الحد الأقصى للكوبونات (اختياري)', 'Max coupons (optional)'), type: TextInputType.number),
        Row(children: [
          Expanded(child: OutlinedButton(onPressed: () => _pickDate(true), child: Text('${context.t('يبدأ', 'Starts')} ${Fmt.date(_start.millisecondsSinceEpoch)}'))),
          const SizedBox(width: 10),
          Expanded(child: OutlinedButton(onPressed: () => _pickDate(false), child: Text('${context.t('ينتهي', 'Ends')} ${Fmt.date(_end.millisecondsSinceEpoch)}'))),
        ]),
        gap(),
        Text(context.t('الفروع التي يُقبل فيها العرض *', 'Branches where the offer is valid *'), style: const TextStyle(fontWeight: FontWeight.w600)),
        gap(6),
        Wrap(spacing: 8, runSpacing: 6, children: [
          for (final b in widget.branches)
            FilterChip(
              label: Text(ar ? '${b['name_ar']}' : '${b['name_en'] ?? b['name_ar']}'),
              selected: _bids.contains((b['id'] as num).toInt()),
              onSelected: (on) => setState(() => on ? _bids.add((b['id'] as num).toInt()) : _bids.remove((b['id'] as num).toInt())),
            ),
        ]),
        gap(),
        f('desc_ar', context.t('الوصف (عربي)', 'Description (Arabic)'), lines: 3),
        f('desc_en', context.t('الوصف (إنجليزي)', 'Description (English)'), lines: 3),
        TextField(controller: _terms, maxLines: 4, decoration: InputDecoration(labelText: context.t('الشروط (عربي) — سطر لكل شرط', 'Terms (Arabic) — one per line'))),
        gap(),
        TextField(controller: _termsEn, maxLines: 3, decoration: InputDecoration(labelText: context.t('الشروط (إنجليزي)', 'Terms (English)'))),
        if (o['id'] == null) TextButton(onPressed: _busy ? null : () => _save(draft: true), child: Text(context.t('حفظ كمسودة', 'Save as draft'))),
      ],
    );
  }
}
