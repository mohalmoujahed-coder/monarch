import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/refresh.dart';
import '../../core/scope.dart';
import '../account/auth_screens.dart';
import 'coupon_screen.dart';

/// My coupons: active (ready to scan) and history (used / cancelled / expired), straight from `/public/me`.
class CouponsScreen extends StatelessWidget {
  const CouponsScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    final ar = context.isAr;
    final now = DateTime.now().millisecondsSinceEpoch;
    final active = store.claims.where((c) => c['status'] == 'claimed' && ((c['expires'] as int?) ?? now + 1) > now).toList();
    final history = store.claims.where((c) => !active.contains(c)).toList();
    Widget tile(Map c) {
      final expired = c['status'] == 'claimed' && ((c['expires'] as int?) ?? now + 1) <= now;
      return Card(
        child: ListTile(
          onTap: () async {
            if (!await requireAccount(context) || !context.mounted) return;
            CouponScreen.show(context, '${c['code']}');
          },
          leading: CircleAvatar(backgroundColor: MColors.purpleSoftOf(context), child: Icon(Icons.qr_code_2_rounded, color: MColors.accentOf(context))),
          title: Text(ar ? '${c['title_ar']}' : '${c['title_en'] ?? c['title_ar']}',
              maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700)),
          subtitle: Text('${ar ? c['name_ar'] : c['name_en'] ?? c['name_ar']} · ${c['code']}', style: const TextStyle(fontSize: 12.5)),
          trailing: StatusChip(expired ? 'expired' : '${c['status']}'),
        ),
      );
    }

    return MRefresh(
      onRefresh: () => monarchRefresh(context),
      child: CustomScrollView(slivers: [
        SliverAppBar(floating: true, title: Text(context.t('كوبوناتي', 'My coupons'))),
        if (store.claims.isEmpty)
          SliverFillRemaining(
              hasScrollBody: false,
              child: EmptyState(
                  icon: Icons.confirmation_number_outlined,
                  text: context.t('لم تحصل على أي كوبون بعد — تصفح العروض واحصل على أول كوبون', 'No coupons yet — browse offers and get your first one'))),
        if (active.isNotEmpty) ...[
          SliverToBoxAdapter(child: SectionHeader(context.t('جاهزة للاستخدام', 'Ready to use'), accent: MColors.purple)),
          SliverPadding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              sliver: SliverList.separated(
                  itemCount: active.length, separatorBuilder: (_, __) => const SizedBox(height: 8), itemBuilder: (c, i) => tile(active[i]))),
        ],
        if (history.isNotEmpty) ...[
          SliverToBoxAdapter(child: SectionHeader(context.t('السجل', 'History'))),
          SliverPadding(
              padding: const EdgeInsets.symmetric(horizontal: 16),
              sliver: SliverList.separated(
                  itemCount: history.length, separatorBuilder: (_, __) => const SizedBox(height: 8), itemBuilder: (c, i) => tile(history[i]))),
        ],
        const SliverToBoxAdapter(child: SizedBox(height: 24)),
      ]),
    );
  }
}
