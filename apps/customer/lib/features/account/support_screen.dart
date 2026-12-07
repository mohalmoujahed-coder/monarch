import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/refresh.dart';
import '../../core/scope.dart';

/// Support: the customer's tickets with the team's replies (answered from the admin panel), plus a new-ticket form.
class SupportScreen extends StatefulWidget {
  const SupportScreen({super.key});
  @override
  State<SupportScreen> createState() => _SupportScreenState();
}

class _SupportScreenState extends State<SupportScreen> {
  late Future<List> _f = _load();
  Future<List> _load() async => (await StoreScope.read(context).api.get('/public/tickets')) as List;

  Future<void> _new() async {
    var kind = 'support';
    final subject = TextEditingController(), body = TextEditingController();
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(c).viewInsets.bottom + 20),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(context.t('رسالة جديدة', 'New message'), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: kind,
              decoration: InputDecoration(labelText: context.t('النوع', 'Type')),
              items: [
                DropdownMenuItem(value: 'support', child: Text(context.t('مساعدة', 'Help'))),
                DropdownMenuItem(value: 'inquiry', child: Text(context.t('استفسار', 'Inquiry'))),
                DropdownMenuItem(value: 'complaint', child: Text(context.t('شكوى', 'Complaint'))),
                DropdownMenuItem(value: 'report', child: Text(context.t('إبلاغ عن مشكلة', 'Report a problem'))),
              ],
              onChanged: (v) => set(() => kind = v ?? 'support'),
            ),
            const SizedBox(height: 10),
            TextField(controller: subject, maxLength: 140, decoration: InputDecoration(labelText: context.t('الموضوع', 'Subject'))),
            TextField(controller: body, maxLines: 4, maxLength: 2000, decoration: InputDecoration(labelText: context.t('الرسالة', 'Message'))),
            const SizedBox(height: 8),
            FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(context.t('إرسال', 'Send'))),
          ]),
        ),
      ),
    );
    if (ok != true || !mounted) return;
    try {
      await StoreScope.read(context).api.post('/public/tickets', {'kind': kind, 'subject': subject.text.trim(), 'body': body.text.trim()});
      if (!mounted) return;
      showMsg(context, context.t('وصلتنا رسالتك وسنرد قريباً', 'Message received — we will reply soon'));
      setState(() => _f = _load());
    } catch (e) {
      if (mounted) showMsg(context, errorText(context, e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = StoreScope.of(context).catalog?.settings ?? const {};
    return Scaffold(
      appBar: AppBar(title: Text(context.t('الدعم والمساعدة', 'Help & support'))),
      floatingActionButton:
          FloatingActionButton.extended(onPressed: _new, icon: const Icon(Icons.edit_outlined), label: Text(context.t('رسالة جديدة', 'New message'))),
      body: AsyncView<List>(
        future: _f,
        onRetry: () => setState(() => _f = _load()),
        builder: (c, list) => MRefresh(
          onRefresh: () async {
            await monarchRefresh(context);
            final next = _load();
            setState(() => _f = next);
            await next;
          },
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 8, 16, 96), children: [
          if ((s['supportPhone'] ?? '').toString().isNotEmpty)
            ListTile(
                leading: const Icon(Icons.call_outlined),
                title: Text('${s['supportPhone']}', textDirection: TextDirection.ltr),
                onTap: () => launchUrl(Uri.parse('tel:${s['supportPhone']}'))),
          if ((s['supportEmail'] ?? '').toString().isNotEmpty)
            ListTile(
                leading: const Icon(Icons.mail_outline_rounded),
                title: Text('${s['supportEmail']}'),
                onTap: () => launchUrl(Uri.parse('mailto:${s['supportEmail']}'))),
          const Divider(),
          if (list.isEmpty) EmptyState(icon: Icons.support_agent_rounded, text: context.t('لا توجد رسائل سابقة', 'No previous messages')),
          for (final t in list)
            Card(
              child: ExpansionTile(
                shape: const Border(),
                title: Text('${t['subject']}', style: const TextStyle(fontWeight: FontWeight.w700)),
                subtitle: Text(Fmt.dateTime(t['created_at'] as int?), style: const TextStyle(fontSize: 12)),
                trailing: StatusChip('${t['status']}'),
                childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
                children: [
                  for (final m in (t['messages'] as List? ?? const []))
                    Align(
                      alignment: m['role'] == 'customer' ? AlignmentDirectional.centerStart : AlignmentDirectional.centerEnd,
                      child: Container(
                        margin: const EdgeInsets.only(top: 6),
                        padding: const EdgeInsets.all(10),
                        constraints: const BoxConstraints(maxWidth: 300),
                        decoration: BoxDecoration(
                            color: m['role'] == 'customer' ? MColors.purpleSoftOf(context) : MColors.gold.withValues(alpha: .18), borderRadius: BorderRadius.circular(14)),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${m['body']}'),
                          Text(Fmt.dateTime(m['at'] as int?), style: TextStyle(fontSize: 10.5, color: MColors.faintOf(context))),
                        ]),
                      ),
                    ),
                ],
              ),
            ),
        ]),
        ),
      ),
    );
  }
}

class PageScreen extends StatefulWidget {
  const PageScreen({super.key, required this.pageKey, required this.title});
  final String pageKey, title;
  @override
  State<PageScreen> createState() => _PageScreenState();
}

class _PageScreenState extends State<PageScreen> {
  late final Future<dynamic> _f = StoreScope.read(context).api.get('/public/pages/${widget.pageKey}');
  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(widget.title)),
        body: AsyncView<dynamic>(
          future: _f,
          builder: (c, p) => MRefresh(
            onRefresh: () => monarchRefresh(context),
            child: ListView(padding: const EdgeInsets.all(20), children: [
            Text(context.tr(p), style: const TextStyle(height: 1.75)),
            if (p['updated_at'] != null)
              Padding(
                  padding: const EdgeInsets.only(top: 16),
                  child: Text(context.t('آخر تحديث: ${Fmt.date(p['updated_at'] as int?)}', 'Last updated: ${Fmt.date(p['updated_at'] as int?)}'),
                      style: TextStyle(color: MColors.faintOf(context), fontSize: 12))),
          ]),
          ),
          errorBuilder: (c, e) =>
              EmptyState(icon: Icons.description_outlined, text: context.t('لم تُنشر هذه الصفحة بعد', 'This page has not been published yet')),
        ),
      );
}
