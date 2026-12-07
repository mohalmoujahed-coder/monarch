import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/refresh.dart';
import '../../core/scope.dart';
import 'cards.dart';

class VendorScreen extends StatefulWidget {
  const VendorScreen({super.key, required this.vendorId});
  final String vendorId;
  @override
  State<VendorScreen> createState() => _VendorScreenState();
}

class _VendorScreenState extends State<VendorScreen> {
  late Future<List> _reviews;
  @override
  void initState() {
    super.initState();
    final store = StoreScope.read(context);
    _reviews = _load();
    WidgetsBinding.instance.addPostFrameCallback((_) => store.track('vendor_view', null, vendor: widget.vendorId));
  }

  Future<List> _load() async => (await StoreScope.read(context).api.get('/public/reviews/${widget.vendorId}')) as List;

  Future<void> _launch(String url, String event) async {
    StoreScope.read(context).track(event, null, vendor: widget.vendorId);
    if (!await launchUrl(Uri.parse(url), mode: LaunchMode.externalApplication) && mounted) {
      showMsg(context, context.t('تعذّر فتح الرابط', 'Could not open the link'), error: true);
    }
  }

  Future<void> _writeReview() async {
    var rating = 5;
    final text = TextEditingController();
    final ok = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (c) => StatefulBuilder(
        builder: (c, set) => Padding(
          padding: EdgeInsets.fromLTRB(20, 0, 20, MediaQuery.of(c).viewInsets.bottom + 20),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Text(context.t('قيّم تجربتك', 'Rate your experience'), style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            Row(mainAxisAlignment: MainAxisAlignment.center, children: [
              for (var i = 1; i <= 5; i++)
                IconButton(
                    onPressed: () => set(() => rating = i),
                    icon: Icon(i <= rating ? Icons.star_rounded : Icons.star_outline_rounded, color: MColors.gold, size: 34)),
            ]),
            TextField(
                controller: text,
                maxLines: 3,
                maxLength: 500,
                decoration: InputDecoration(hintText: context.t('اكتب رأيك (اختياري)', 'Write your review (optional)'))),
            const SizedBox(height: 8),
            SizedBox(width: double.infinity, child: FilledButton(onPressed: () => Navigator.pop(c, true), child: Text(context.t('إرسال', 'Submit')))),
          ]),
        ),
      ),
    );
    if (ok != true || !mounted) return;
    try {
      await StoreScope.read(context).api.post('/public/reviews', {'vendor': widget.vendorId, 'rating': rating, 'text': text.text.trim()});
      if (!mounted) return;
      showMsg(context, context.t('شكراً لتقييمك', 'Thanks for your review'));
      setState(() => _reviews = _load());
    } catch (e) {
      if (mounted) showMsg(context, errorText(context, e), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final store = StoreScope.of(context);
    final v = store.catalog!.vendorById[widget.vendorId];
    if (v == null) {
      return Scaffold(appBar: AppBar(), body: EmptyState(icon: Icons.storefront_outlined, text: context.t('المكان غير متاح', 'Place not available')));
    }
    final accent = MColors.section(v.type);
    final offers = store.catalog!.offersOf(v.id).where((o) => o.endsAt > DateTime.now().millisecondsSinceEpoch).toList();
    return Scaffold(
      body: MRefresh(
        onRefresh: () async {
          await monarchRefresh(context);
          if (mounted) setState(() => _reviews = _load());
        },
        child: CustomScrollView(slivers: [
        SliverAppBar(
            pinned: true,
            expandedHeight: 220,
            backgroundColor: accent,
            foregroundColor: Colors.white,
            flexibleSpace: FlexibleSpaceBar(background: NetImg(v.img, tint: accent))),
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 0),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                VendorLogo(v, size: 56),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(context.tr(v.name), style: const TextStyle(fontSize: 21, fontWeight: FontWeight.w700)),
                    Text(context.tr(v.tagline), style: TextStyle(color: MColors.mutedOf(context), fontSize: 13)),
                  ]),
                ),
              ]),
              const SizedBox(height: 12),
              Wrap(spacing: 14, runSpacing: 6, children: [
                if (v.reviews > 0)
                  Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [const Icon(Icons.star_rounded, color: MColors.gold, size: 18), Flexible(child: Text(' ${v.rating.toStringAsFixed(1)} (${v.reviews})'))]),
                Row(mainAxisSize: MainAxisSize.min, children: [
                  Icon(Icons.place_outlined, size: 17, color: MColors.faintOf(context)),
                  Flexible(child: Text(' ${context.tr(v.address).isNotEmpty ? context.tr(v.address) : context.tr(v.area)}'))
                ]),
                if (v.hours != null)
                  Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [Icon(Icons.schedule_rounded, size: 17, color: MColors.faintOf(context)), Flexible(child: Text(' ${v.hours}', textDirection: TextDirection.ltr))]),
              ]),
              const SizedBox(height: 14),
              Row(children: [
                if (v.phone != null)
                  Expanded(
                      child: OutlinedButton.icon(
                          onPressed: () => _launch('tel:${v.phone!.replaceAll(' ', '')}', 'call'),
                          icon: const Icon(Icons.call_outlined),
                          label: Text(context.t('اتصال', 'Call')))),
                if (v.phone != null && v.lat != null) const SizedBox(width: 10),
                if (v.lat != null)
                  Expanded(
                      child: OutlinedButton.icon(
                          onPressed: () => _launch('https://www.google.com/maps/search/?api=1&query=${v.lat},${v.lng}', 'directions'),
                          icon: const Icon(Icons.directions_outlined),
                          label: Text(context.t('الاتجاهات', 'Directions')))),
              ]),
            ]),
          ),
        ),
        SliverToBoxAdapter(child: SectionHeader(context.t('العروض', 'Offers'), accent: accent)),
        if (offers.isEmpty) SliverToBoxAdapter(child: EmptyState(icon: Icons.local_offer_outlined, text: context.t('لا عروض حالياً', 'No offers right now'))),
        OfferGrid(offers),
        if (v.branches.length > 1) ...[
          SliverToBoxAdapter(child: SectionHeader(context.t('الفروع', 'Branches'), accent: accent)),
          SliverList.list(children: [
            for (final b in v.branches)
              ListTile(
                leading: const Icon(Icons.storefront_outlined),
                title: Text(context.tr(b['name'])),
                subtitle: Text(context.tr(b['area'])),
                trailing: b['lat'] != null
                    ? IconButton(
                        icon: const Icon(Icons.directions_outlined),
                        onPressed: () => _launch('https://www.google.com/maps/search/?api=1&query=${b['lat']},${b['lng']}', 'directions'))
                    : null,
              ),
          ]),
        ],
        SliverToBoxAdapter(
            child: SectionHeader(context.t('التقييمات', 'Reviews'), accent: accent, action: context.t('أضف تقييمك', 'Add review'), onAction: _writeReview)),
        SliverToBoxAdapter(
          child: AsyncView<List>(
            future: _reviews,
            onRetry: () => setState(() => _reviews = _load()),
            builder: (c, list) => list.isEmpty
                ? EmptyState(icon: Icons.star_outline_rounded, text: context.t('لا توجد تقييمات بعد', 'No reviews yet'))
                : Column(children: [
                    for (final r in list)
                      ListTile(
                        title: Row(children: [
                          Text('${r['name'] ?? context.t('عميل', 'Customer')}', style: const TextStyle(fontWeight: FontWeight.w600)),
                          const Spacer(),
                          for (var i = 0; i < 5; i++)
                            Icon(i < (r['rating'] as num) ? Icons.star_rounded : Icons.star_outline_rounded, size: 15, color: MColors.gold)
                        ]),
                        subtitle: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          if ((r['text'] ?? '').toString().isNotEmpty) Padding(padding: const EdgeInsets.only(top: 4), child: Text('${r['text']}')),
                          if (r['reply'] != null)
                            Container(
                                margin: const EdgeInsets.only(top: 6),
                                padding: const EdgeInsets.all(10),
                                decoration: BoxDecoration(color: accent.withValues(alpha: .08), borderRadius: BorderRadius.circular(12)),
                                child: Text('${context.t('رد المكان: ', 'Reply: ')}${r['reply']}')),
                        ]),
                      ),
                  ]),
          ),
        ),
        const SliverToBoxAdapter(child: SizedBox(height: 32)),
      ]),
      ),
    );
  }
}
