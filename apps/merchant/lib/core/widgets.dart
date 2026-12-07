import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

class Kpi extends StatelessWidget {
  const Kpi(this.label, this.value, {super.key, this.icon, this.color = MColors.purple});
  final String label, value;
  final IconData? icon;
  final Color color;
  @override
  Widget build(BuildContext context) => Card(
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            if (icon != null) Icon(icon, size: 20, color: color),
            const SizedBox(height: 6),
            FittedBox(fit: BoxFit.scaleDown, alignment: AlignmentDirectional.centerStart, child: Text(value, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w800))),
            Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: MColors.text3)),
          ]),
        ),
      );
}

class KpiGrid extends StatelessWidget {
  const KpiGrid(this.items, {super.key});
  final List<Kpi> items;
  @override
  Widget build(BuildContext context) => GridView(
        gridDelegate: SliverGridDelegateWithFixedCrossAxisCount(crossAxisCount: MediaQuery.of(context).size.width > 700 ? 4 : 2, mainAxisExtent: 104, mainAxisSpacing: 8, crossAxisSpacing: 8),
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        children: items,
      );
}

/// Minimal bar chart of a real time series (no chart package, no fake data).
class Bars extends StatelessWidget {
  const Bars({super.key, required this.values, required this.labels, this.color = MColors.purple, this.height = 140});
  final List<num> values;
  final List<String> labels;
  final Color color;
  final double height;
  @override
  Widget build(BuildContext context) {
    final max = values.isEmpty ? 0 : values.reduce((a, b) => a > b ? a : b);
    return SizedBox(
      height: height,
      child: Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
        for (var i = 0; i < values.length; i++)
          Expanded(
            child: Tooltip(
              message: '${labels.length > i ? labels[i] : ''}: ${Fmt.number(values[i])}',
              child: Container(
                margin: const EdgeInsets.symmetric(horizontal: 1.5),
                height: max == 0 ? 2 : (values[i] / max * (height - 4)).clamp(2, height).toDouble(),
                decoration: BoxDecoration(color: color.withValues(alpha: i == values.length - 1 ? 1 : .55), borderRadius: const BorderRadius.vertical(top: Radius.circular(4))),
              ),
            ),
          ),
      ]),
    );
  }
}

class FormSheet extends StatelessWidget {
  const FormSheet({super.key, required this.title, required this.children, required this.onSave, this.saveLabel});
  final String title;
  final List<Widget> children;
  final VoidCallback onSave;
  final String? saveLabel;
  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(context).viewInsets.bottom),
        child: DraggableScrollableSheet(
          expand: false,
          initialChildSize: .85,
          maxChildSize: .95,
          builder: (c, sc) => ListView(controller: sc, padding: const EdgeInsets.fromLTRB(20, 0, 20, 24), children: [
            Text(title, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700)),
            const SizedBox(height: 14),
            ...children,
            const SizedBox(height: 16),
            FilledButton(onPressed: onSave, child: Text(saveLabel ?? context.t('حفظ', 'Save'))),
          ]),
        ),
      );
}

Future<T?> openSheet<T>(BuildContext context, Widget Function(BuildContext) builder) =>
    showModalBottomSheet<T>(context: context, isScrollControlled: true, showDragHandle: true, useSafeArea: true, builder: builder);

Widget gap([double h = 12]) => SizedBox(height: h);
