import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:monarch_core/monarch_core.dart';

/// FCM registration. Firebase is optional at build time: until the owner adds `google-services.json` (Android) and
/// `GoogleService-Info.plist` (iOS) from their own Firebase project, initialisation fails quietly and the app keeps
/// working with in-app notifications (fetched from /public/notifications).
class Push {
  static Future<void> register(Api api) async {
    try {
      await Firebase.initializeApp();
      final fm = FirebaseMessaging.instance;
      await fm.requestPermission();
      final token = await fm.getToken();
      if (token != null) await api.post('/device-tokens', {'token': token, 'platform': defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android'});
      fm.onTokenRefresh.listen(
          (t) => api.post('/device-tokens', {'token': t, 'platform': defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android'}).catchError((_) => null));
    } catch (e) {
      if (kDebugMode) debugPrint('Push disabled (Firebase not configured): $e');
    }
  }
}
