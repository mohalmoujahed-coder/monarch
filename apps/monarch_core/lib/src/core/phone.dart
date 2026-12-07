import 'package:flutter/services.dart';

/// Syrian mobile: local form `09xxxxxxxx` (10 digits). Accepts paste of `+9639…` / `00963…` / Eastern Arabic digits.
class SyrianPhone {
  static const _eastern = {
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  };

  static String digits(String raw) {
    final b = StringBuffer();
    for (final r in raw.runes) {
      final c = String.fromCharCode(r);
      final mapped = _eastern[c];
      if (mapped != null) {
        b.write(mapped);
      } else if (r >= 48 && r <= 57) {
        b.write(c);
      }
    }
    return b.toString();
  }

  /// `09` + 8 digits, or null if the input is not a Syrian mobile.
  static String? canonicalize(String raw) {
    var d = digits(raw);
    if (d.startsWith('00963')) {
      d = d.substring(5);
    } else if (d.startsWith('963')) {
      d = d.substring(3);
    }
    if (d.startsWith('9') && d.length == 9) d = '0$d';
    if (d.length == 10 && d.startsWith('09')) return d;
    return null;
  }

  static bool isValid(String raw) => canonicalize(raw) != null;

  /// Keep only a prefix of a valid local mobile (`0` / `09` / `09xxxxxxxx`).
  static String constrain(String raw) {
    var d = digits(raw);
    if (d.startsWith('00963') && d.length >= 14) {
      d = '0${d.substring(5)}';
    } else if (d.startsWith('963') && d.length >= 12) {
      d = '0${d.substring(3)}';
    }
    if (d.startsWith('9')) d = '0$d';
    if (d.isEmpty) return '';
    if (d == '0') return '0';
    if (!d.startsWith('09')) return d.startsWith('0') ? '0' : '';
    return d.length > 10 ? d.substring(0, 10) : d;
  }
}

class SyrianMobileFormatter extends TextInputFormatter {
  @override
  TextEditingValue formatEditUpdate(TextEditingValue oldValue, TextEditingValue newValue) {
    final d = SyrianPhone.constrain(newValue.text);
    return TextEditingValue(text: d, selection: TextSelection.collapsed(offset: d.length));
  }
}
