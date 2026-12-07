import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/refresh.dart';
import '../../core/scope.dart';
import '../catalog/cards.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});
  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  late Future<List> _f = _load();
  Future<List> _load() async {
    final store = StoreScope.read(context);
    final list = (await store.api.get('/public/notifications')) as List;
    final unread = list.where((n) => n['read'] != true).map((n) => n['id']).toList();
    if (unread.isNotEmpty) {
      store.api.post('/public/notifications/read', {'ids': unread}).then((_) => store.refreshMe()).catchError((_) {});
    }
    return list;
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(context.t('الإشعارات', 'Notifications'))),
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
                  child: list.isEmpty
                      ? ListView(children: [SizedBox(height: MediaQuery.sizeOf(c).height * .22), EmptyState(icon: Icons.notifications_none_rounded, text: context.t('لا توجد إشعارات', 'No notifications'))])
                      : ListView.separated(
                    itemCount: list.length,
                    separatorBuilder: (_, __) => const Divider(indent: 72),
                    itemBuilder: (c, i) {
                      final n = list[i];
                      return ListTile(
                        leading: CircleAvatar(
                            backgroundColor: n['read'] == true ? MColors.surface2Of(context) : MColors.purpleSoftOf(context),
                            child: Icon(Icons.notifications_rounded, color: n['read'] == true ? MColors.faintOf(context) : MColors.accentOf(context))),
                        title: Text(context.tr(n['title']), style: TextStyle(fontWeight: n['read'] == true ? FontWeight.w500 : FontWeight.w700)),
                        subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(context.tr(n['body'])),
                          const SizedBox(height: 2),
                          Text(Fmt.dateTime(n['at'] as int?), style: TextStyle(fontSize: 11.5, color: MColors.faintOf(context)))
                        ]),
                        onTap: n['offer'] == null
                            ? null
                            : () {
                                final o = StoreScope.read(context).catalog!.offers.where((x) => x.id == n['offer']);
                                if (o.isNotEmpty) openOffer(context, o.first);
                              },
                      );
                    },
                  ),
                ),
        ),
      );
}
