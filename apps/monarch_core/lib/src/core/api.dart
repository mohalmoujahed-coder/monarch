import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

import 'config.dart';

/// Error returned by the API: [code] is the stable machine code (e.g. `already_redeemed`, `otp_invalid`).
class ApiException implements Exception {
  final int status;
  final String code;
  final Map<String, dynamic> data;
  ApiException(this.status, this.code, [this.data = const {}]);
  bool get isNetwork => status == 0;
  bool get isUnauthorized => status == 401;
  @override
  String toString() => 'ApiException($status, $code)';
}

/// Single HTTP client for every MONARCH endpoint. The bearer token (Laravel Sanctum) is kept in the
/// platform secure storage (Android Keystore / iOS Keychain) — never in plain preferences.
class Api {
  Api({required this.tokenKey, http.Client? client, FlutterSecureStorage? storage})
      : _http = client ?? http.Client(),
        _storage = storage ?? const FlutterSecureStorage();

  final String tokenKey;
  final http.Client _http;
  final FlutterSecureStorage _storage;
  String? _token;
  final _unauthorized = StreamController<void>.broadcast();

  /// Fires when the server rejects the session (expired / revoked / account disabled).
  Stream<void> get onUnauthorized => _unauthorized.stream;
  String? get token => _token;
  bool get hasToken => _token != null && _token!.isNotEmpty;

  Future<void> loadToken() async {
    try {
      _token = await _storage.read(key: tokenKey);
    } catch (_) {
      _token = null;
    }
  }

  Future<void> setToken(String? t) async {
    _token = t;
    try {
      if (t == null) {
        await _storage.delete(key: tokenKey);
      } else {
        await _storage.write(key: tokenKey, value: t);
      }
    } catch (_) {/* storage unavailable (tests) — keep in memory */}
  }

  Uri uri(String path, [Map<String, dynamic>? query]) {
    final q = <String, String>{};
    query?.forEach((k, v) {
      if (v != null && v.toString().isNotEmpty) q[k] = v.toString();
    });
    final next = Uri.parse('${MonarchConfig.apiBase}/api$path').replace(queryParameters: q.isEmpty ? null : q);
    if (!MonarchConfig.isAllowedUri(next)) throw ApiException(0, 'blocked_host');
    return next;
  }

  Map<String, String> get _headers => {
        'accept': 'application/json',
        if (hasToken) 'authorization': 'Bearer $_token',
      };

  Future<dynamic> get(String path, [Map<String, dynamic>? query]) => _send('GET', path, query: query);
  Future<dynamic> post(String path, [Object? body]) => _send('POST', path, body: body);
  Future<dynamic> patch(String path, [Object? body]) => _send('PATCH', path, body: body);
  Future<dynamic> put(String path, [Object? body]) => _send('PUT', path, body: body);
  Future<dynamic> delete(String path, [Object? body]) => _send('DELETE', path, body: body);

  Future<dynamic> _send(String method, String path, {Map<String, dynamic>? query, Object? body}) async {
    final req = http.Request(method, uri(path, query))..headers.addAll(_headers);
    if (body != null) {
      req.headers['content-type'] = 'application/json';
      req.body = jsonEncode(body);
    }
    http.StreamedResponse res;
    try {
      res = await _http.send(req).timeout(const Duration(seconds: 30));
    } on TimeoutException {
      throw ApiException(0, 'timeout');
    } on SocketException {
      throw ApiException(0, 'network');
    } on http.ClientException {
      throw ApiException(0, 'network');
    }
    return _decode(res.statusCode, await res.stream.bytesToString(), path);
  }

  /// Multipart upload (merchant documents, images).
  Future<dynamic> upload(String path, String filePath, {String field = 'file', Map<String, String> fields = const {}}) async {
    final req = http.MultipartRequest('POST', uri(path))
      ..headers.addAll(_headers)
      ..fields.addAll(fields)
      ..files.add(await http.MultipartFile.fromPath(field, filePath));
    try {
      final res = await _http.send(req).timeout(const Duration(minutes: 2));
      return _decode(res.statusCode, await res.stream.bytesToString(), path);
    } on TimeoutException {
      throw ApiException(0, 'timeout');
    } on SocketException {
      throw ApiException(0, 'network');
    }
  }

  /// Authenticated binary download (Excel / PDF reports, document files). Returns the bytes and the server file name.
  Future<({List<int> bytes, String name, String type})> download(String path, [Map<String, dynamic>? query]) async {
    http.Response res;
    try {
      res = await _http.get(uri(path, query), headers: {..._headers, 'accept': '*/*'}).timeout(const Duration(minutes: 2));
    } on TimeoutException {
      throw ApiException(0, 'timeout');
    } on SocketException {
      throw ApiException(0, 'network');
    } on http.ClientException {
      throw ApiException(0, 'network');
    }
    if (res.statusCode >= 300) _decode(res.statusCode, res.body, path);
    final cd = res.headers['content-disposition'] ?? '';
    final m = RegExp(r'filename="?([^";]+)"?').firstMatch(cd);
    return (bytes: res.bodyBytes, name: m?.group(1) ?? path.split('/').last, type: res.headers['content-type'] ?? 'application/octet-stream');
  }

  dynamic _decode(int status, String text, String path) {
    dynamic data;
    try {
      data = text.isEmpty ? <String, dynamic>{} : jsonDecode(text);
    } catch (_) {
      data = <String, dynamic>{};
    }
    if (status >= 200 && status < 300) return data;
    final map = data is Map<String, dynamic> ? data : <String, dynamic>{};
    if (status == 401 && !path.startsWith('/auth/login') && !path.startsWith('/public/login')) _unauthorized.add(null);
    throw ApiException(status, (map['error'] ?? 'http_$status').toString(), map);
  }
}
