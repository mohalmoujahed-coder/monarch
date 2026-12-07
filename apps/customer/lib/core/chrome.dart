import 'package:flutter/widgets.dart';

/// Tests set [playSplash] false so the 2.9s splash does not cover the catalogue.
class CustomerChrome {
  static bool playSplash = true;
  static const navHeight = 70.0;
  static const navInset = 14.0;

  /// Space so tab pages clear the floating bar and the home indicator.
  static double tabClearance(BuildContext context) => navInset + navHeight + 20 + MediaQuery.paddingOf(context).bottom;

  /// Space so offer content clears the claim bar (HTML spacer is 120px).
  static double claimClearance(BuildContext context) => 120 + MediaQuery.paddingOf(context).bottom;
}

class CustomerTab extends InheritedWidget {
  const CustomerTab({super.key, required this.index, required this.select, required super.child});
  final int index;
  final ValueChanged<int> select;
  static CustomerTab of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<CustomerTab>()!;
  @override
  bool updateShouldNotify(CustomerTab old) => old.index != index;
}

const customerNavKey = ValueKey<String>('customer-nav');
