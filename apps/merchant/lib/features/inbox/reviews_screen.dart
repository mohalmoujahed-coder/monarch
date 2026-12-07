import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/session.dart';

class ReviewsScreen extends StatefulWidget {
  const ReviewsScreen({super.key});
  @override
  State<ReviewsScreen> createState() => _ReviewsScreenState();
}

class _ReviewsScreenState extends State<ReviewsScreen> {
  late Future<List> _f = _load();
  Future<List> _load() async => (await context.api.get('/merchant/reviews')) as List;

  Future<void> _reply(Map r) async {
    final c = TextEditingController(text: r['reply'] ?? '');
    final text = await showDialog<String>(
      context: context,
      builder: (d) => AlertDialog(
        title: Text(context.t('الرد على التقييم', 'Reply to review')),
        content: TextField(controller: c, maxLines: 4, maxLength: 600, autofocus: true),
        actions: [TextButton(onPressed: () => Navigator.pop(d), child: Text(context.t('إلغاء', 'Cancel'))), FilledButton(onPressed: () => Navigator.pop(d, c.text.trim()), child: Text(context.t('نشر الرد', 'Post reply')))],
      ),
    );
    if (text == null || text.isEmpty || !mounted) return;
    if (await context.act(() => context.api.post('/merchant/reviews/${r['id']}/reply', {'reply': text}), ok: context.t('تم نشر الرد', 'Reply posted'))) setState(() => _f = _load());
  }

  @override
  Widget build(BuildContext context) {
    final canReply = SessionScope.of(context).can('reviews.reply');
    return Scaffold(
      appBar: AppBar(title: Text(context.t('التقييمات', 'Reviews'))),
      body: AsyncView<List>(
        future: _f,
        onRetry: () => setState(() => _f = _load()),
        builder: (c, list) => list.isEmpty
            ? EmptyState(icon: Icons.star_outline_rounded, text: context.t('لا توجد تقييمات بعد', 'No reviews yet'))
            : ListView(padding: const EdgeInsets.all(16), children: [
                for (final r in list)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Expanded(child: Text('${r['name'] ?? context.t('عميل', 'Customer')}', style: const TextStyle(fontWeight: FontWeight.w700))),
                          for (var i = 0; i < 5; i++) Icon(i < (r['rating'] as num) ? Icons.star_rounded : Icons.star_outline_rounded, size: 16, color: MColors.gold),
                        ]),
                        Text(Fmt.dateTime(r['created_at'] as int?), style: const TextStyle(fontSize: 11.5, color: MColors.text3)),
                        if ((r['text'] ?? '').toString().isNotEmpty) Padding(padding: const EdgeInsets.only(top: 6), child: Text('${r['text']}')),
                        if (r['reply'] != null)
                          Container(
                            margin: const EdgeInsets.only(top: 8),
                            padding: const EdgeInsets.all(10),
                            decoration: BoxDecoration(color: MColors.purple50, borderRadius: BorderRadius.circular(12)),
                            child: Text('${context.t('ردك: ', 'Your reply: ')}${r['reply']}', style: const TextStyle(color: MColors.night)),
                          ),
                        if (canReply) Align(alignment: AlignmentDirectional.centerEnd, child: TextButton(onPressed: () => _reply(r), child: Text(r['reply'] == null ? context.t('رد', 'Reply') : context.t('تعديل الرد', 'Edit reply')))),
                      ]),
                    ),
                  ),
              ]),
      ),
    );
  }
}
