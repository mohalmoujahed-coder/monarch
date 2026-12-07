import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/session.dart';

/// Messages: customer messages addressed to the store + the store's tickets to MONARCH support.
class TicketsScreen extends StatefulWidget {
  const TicketsScreen({super.key});
  @override
  State<TicketsScreen> createState() => _TicketsScreenState();
}

class _TicketsScreenState extends State<TicketsScreen> {
  late Future<List> _f = _load();
  Future<List> _load() async => (await context.api.get('/merchant/tickets')) as List;
  void _reload() => setState(() => _f = _load());

  Future<void> _new() async {
    final subject = TextEditingController(), body = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text(context.t('رسالة إلى دعم MONARCH', 'Message MONARCH support')),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          TextField(controller: subject, decoration: InputDecoration(labelText: context.t('الموضوع', 'Subject'))),
          TextField(controller: body, maxLines: 4, decoration: InputDecoration(labelText: context.t('الرسالة', 'Message'))),
        ]),
        actions: [TextButton(onPressed: () => Navigator.pop(d, false), child: Text(context.t('إلغاء', 'Cancel'))), FilledButton(onPressed: () => Navigator.pop(d, true), child: Text(context.t('إرسال', 'Send')))],
      ),
    );
    if (ok != true || !mounted) return;
    if (await context.act(() => context.api.post('/merchant/tickets', {'kind': 'support', 'subject': subject.text.trim(), 'body': body.text.trim()}), ok: context.t('تم الإرسال', 'Sent'))) _reload();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(context.t('الرسائل والدعم', 'Messages & support'))),
        floatingActionButton: FloatingActionButton(onPressed: _new, child: const Icon(Icons.edit_outlined)),
        body: AsyncView<List>(
          future: _f,
          onRetry: _reload,
          builder: (c, list) => list.isEmpty
              ? EmptyState(icon: Icons.forum_outlined, text: context.t('لا توجد رسائل', 'No messages'))
              : ListView.separated(
                  itemCount: list.length,
                  separatorBuilder: (_, __) => const Divider(height: 1),
                  itemBuilder: (c, i) {
                    final t = list[i];
                    return ListTile(
                      leading: Icon(t['channel'] == 'merchant' ? Icons.person_outline : Icons.support_agent),
                      title: Text('${t['subject']}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: Text('${t['from_name'] ?? ''} · ${Fmt.dateTime(t['updated_at'] as int?)}'),
                      trailing: StatusChip('${t['status']}'),
                      onTap: () async {
                        await Navigator.of(context).push(MaterialPageRoute(builder: (_) => TicketThread(id: (t['id'] as num).toInt())));
                        _reload();
                      },
                    );
                  },
                ),
        ),
      );
}

class TicketThread extends StatefulWidget {
  const TicketThread({super.key, required this.id});
  final int id;
  @override
  State<TicketThread> createState() => _TicketThreadState();
}

class _TicketThreadState extends State<TicketThread> {
  late Future<dynamic> _f = _load();
  final _msg = TextEditingController();
  Future<dynamic> _load() => context.api.get('/merchant/tickets/${widget.id}');

  Future<void> _send() async {
    if (_msg.text.trim().isEmpty) return;
    if (await context.act(() => context.api.post('/merchant/tickets/${widget.id}/messages', {'body': _msg.text.trim()}))) {
      _msg.clear();
      setState(() => _f = _load());
    }
  }

  Future<void> _close(String status) async {
    if (await context.act(() => context.api.patch('/merchant/tickets/${widget.id}', {'status': status}), ok: context.t('تم التحديث', 'Updated'))) setState(() => _f = _load());
  }

  @override
  Widget build(BuildContext context) => AsyncView<dynamic>(
        future: _f,
        onRetry: () => setState(() => _f = _load()),
        builder: (c, d) {
          final t = d['ticket'], msgs = d['messages'] as List;
          final me = context.session.user?['id'];
          return Scaffold(
            appBar: AppBar(title: Text('${t['subject']}'), actions: [
              if (t['status'] != 'closed') TextButton(onPressed: () => _close('closed'), child: Text(context.t('إغلاق', 'Close'))) else TextButton(onPressed: () => _close('open'), child: Text(context.t('إعادة فتح', 'Reopen'))),
            ]),
            body: Column(children: [
              Expanded(
                child: ListView(padding: const EdgeInsets.all(16), children: [
                  for (final m in msgs)
                    Align(
                      alignment: m['user_id'] == me ? AlignmentDirectional.centerEnd : AlignmentDirectional.centerStart,
                      child: Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(12),
                        constraints: const BoxConstraints(maxWidth: 320),
                        decoration: BoxDecoration(color: m['user_id'] == me ? MColors.purple50 : MColors.gold.withValues(alpha: .18), borderRadius: BorderRadius.circular(16)),
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${m['name'] ?? m['author_role']}', style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: MColors.text2)),
                          Text('${m['body']}', style: const TextStyle(color: MColors.night)),
                          Text(Fmt.dateTime(m['created_at'] as int?), style: const TextStyle(fontSize: 10.5, color: MColors.text3)),
                        ]),
                      ),
                    ),
                ]),
              ),
              if (t['status'] != 'closed')
                SafeArea(
                  top: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(12, 4, 12, 8),
                    child: Row(children: [
                      Expanded(child: TextField(controller: _msg, minLines: 1, maxLines: 4, decoration: InputDecoration(hintText: context.t('اكتب رداً…', 'Write a reply…')))),
                      IconButton.filled(onPressed: _send, icon: const Icon(Icons.send_rounded)),
                    ]),
                  ),
                ),
            ]),
          );
        },
      );
}
