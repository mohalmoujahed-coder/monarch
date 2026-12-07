/// Build-time configuration (no secrets). Set with:
///   flutter build apk --dart-define=MONARCH_API=https://api.your-domain.com
class MonarchConfig {
  /// Base URL of the Laravel backend (no trailing slash). Android emulator → host machine is 10.0.2.2.
  static const String apiBase = String.fromEnvironment('MONARCH_API', defaultValue: 'http://10.0.2.2:8000');

  /// Resolves an image reference coming from the API: bundled art keys (e.g. "r-arabic") are served by the
  /// backend at /img/KEY.webp, uploaded media are relative (/uploads/...) or absolute URLs.
  static String? image(String? ref, {bool small = false}) {
    if (ref == null || ref.isEmpty) return null;
    if (ref.startsWith('http://') || ref.startsWith('https://')) return ref;
    if (ref.startsWith('/')) return '$apiBase$ref';
    if (ref.startsWith('data:')) return null;
    return '$apiBase/img/$ref${small ? '-sm' : ''}.webp';
  }
}
