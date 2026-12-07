/// Build-time configuration (no secrets). Override local Laravel with:
///   flutter run --dart-define=MONARCH_API=http://10.0.2.2:8000
class MonarchConfig {
  /// Base URL of the Laravel backend (no trailing slash). Default is production.
  /// Android emulator → local PC: `--dart-define=MONARCH_API=http://10.0.2.2:8000`.
  static const String apiBase = String.fromEnvironment('MONARCH_API', defaultValue: 'https://monarch.domains');

  static final Uri apiUri = Uri.parse(apiBase);

  /// True when [uri] is the compiled API origin (same host, optional `www.`, matching port).
  /// Production (`https` apiBase) refuses HTTP. Dev HTTP apiBase still allows HTTPS to that host.
  static bool isAllowedUri(Uri uri) {
    final base = apiUri;
    if (uri.host.isEmpty || base.host.isEmpty) return false;
    final host = uri.host.toLowerCase();
    final want = base.host.toLowerCase();
    if (host != want && host != 'www.$want' && want != 'www.$host') return false;
    if (base.scheme == 'https') {
      return uri.scheme == 'https' && _port(uri) == _port(base);
    }
    if (uri.scheme == 'http') return _port(uri) == _port(base);
    return uri.scheme == 'https';
  }

  static int _port(Uri u) => u.hasPort ? u.port : (u.scheme == 'https' ? 443 : 80);

  /// Resolves an image reference coming from the API: bundled art keys (e.g. "r-arabic") are served by the
  /// backend at /img/KEY.webp, uploaded media are relative (/uploads/...) or absolute URLs on the API host.
  static String? image(String? ref, {bool small = false}) {
    if (ref == null || ref.isEmpty) return null;
    if (ref.startsWith('http://') || ref.startsWith('https://')) {
      final u = Uri.tryParse(ref);
      if (u == null || !isAllowedUri(u)) return null;
      return ref;
    }
    if (ref.startsWith('/')) return '$apiBase$ref';
    if (ref.startsWith('data:')) return null;
    return '$apiBase/img/$ref${small ? '-sm' : ''}.webp';
  }
}
