import 'package:flutter/material.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// App-wide preferences: language (Arabic RTL default / English LTR) and light/dark theme.
class AppSettings extends ChangeNotifier {
  String _lang = 'ar';
  ThemeMode _theme = ThemeMode.system;
  String get lang => _lang;
  bool get isAr => _lang == 'ar';
  ThemeMode get theme => _theme;
  Locale get locale => Locale(_lang);

  Future<void> load() async {
    final p = await SharedPreferences.getInstance();
    _lang = p.getString('lang') ?? 'ar';
    _theme = ThemeMode.values.byName(p.getString('theme') ?? 'system');
    notifyListeners();
  }

  Future<void> setLang(String l) async {
    _lang = l;
    notifyListeners();
    (await SharedPreferences.getInstance()).setString('lang', l);
  }

  Future<void> setTheme(ThemeMode m) async {
    _theme = m;
    notifyListeners();
    (await SharedPreferences.getInstance()).setString('theme', m.name);
  }
}

/// Gives every widget access to [AppSettings] without extra packages.
class SettingsScope extends InheritedNotifier<AppSettings> {
  const SettingsScope({super.key, required AppSettings settings, required super.child}) : super(notifier: settings);
  static AppSettings of(BuildContext context) => context.dependOnInheritedWidgetOfExactType<SettingsScope>()!.notifier!;
}
