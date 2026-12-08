import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/chrome.dart';
import '../../core/refresh.dart';
import '../../core/scope.dart';
import '../catalog/cards.dart';

class FavoritesScreen extends StatelessWidget {
  const FavoritesScreen({super.key});
  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    final now = DateTime.now().millisecondsSinceEpoch;
    final list = store.catalog!.offers.where((o) => store.favs.contains(o.id) && o.endsAt > now).toList();
    return MRefresh(
      onRefresh: () => monarchRefresh(context),
      child: CustomScrollView(slivers: [
      SliverAppBar(floating: true, title: Text(context.t('المفضلة', 'Saved'))),
      if (list.isEmpty)
        SliverFillRemaining(
            hasScrollBody: false,
            child: EmptyState(icon: Icons.favorite_border_rounded, text: context.t('اضغط ♡ على أي عرض لحفظه هنا', 'Tap ♡ on any offer to save it here')))
      else ...[
        OfferGrid(list),
        SliverToBoxAdapter(child: SizedBox(height: CustomerChrome.tabClearance(context))),
      ],
    ]),
    );
  }
}
