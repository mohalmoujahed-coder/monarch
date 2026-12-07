import 'package:flutter/material.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/session.dart';
import 'register_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _id = TextEditingController(), _pw = TextEditingController();
  bool _busy = false, _show = false;

  Future<void> _login() async {
    if (_id.text.trim().isEmpty || _pw.text.isEmpty) return;
    setState(() => _busy = true);
    try {
      await context.session.login(_id.text, _pw.text);
    } catch (e) {
      if (mounted) showMsg(context, errorText(context, e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = SessionScope.of(context);
    final settings = SettingsScope.of(context);
    return Scaffold(
      backgroundColor: MColors.night,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: TextButton(
                    onPressed: () => settings.setLang(settings.isAr ? 'en' : 'ar'),
                    child: Text(settings.isAr ? 'English' : 'العربية', style: const TextStyle(color: MColors.gold2)),
                  ),
                ),
                const CrownMark(size: 56),
                const SizedBox(height: 12),
                const Center(child: MonarchWordmark(size: 26, color: Colors.white)),
                const SizedBox(height: 4),
                Text(context.t('بوابة الشركاء', 'Partner portal'), textAlign: TextAlign.center, style: const TextStyle(color: MColors.gold2, letterSpacing: 1)),
                const SizedBox(height: 32),
                if (s.notice == 'expired')
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: Text(context.t('انتهت الجلسة — سجّل الدخول مجدداً', 'Session expired — please sign in again'), textAlign: TextAlign.center, style: const TextStyle(color: MColors.gold)),
                  ),
                Card(
                  child: Padding(
                    padding: const EdgeInsets.all(20),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                      TextField(
                        controller: _id,
                        keyboardType: TextInputType.emailAddress,
                        textDirection: TextDirection.ltr,
                        autofillHints: const [AutofillHints.email],
                        decoration: InputDecoration(labelText: context.t('البريد أو الهاتف', 'Email or phone'), prefixIcon: const Icon(Icons.alternate_email_rounded)),
                      ),
                      const SizedBox(height: 12),
                      TextField(
                        controller: _pw,
                        obscureText: !_show,
                        onSubmitted: (_) => _login(),
                        decoration: InputDecoration(
                          labelText: context.t('كلمة المرور', 'Password'),
                          prefixIcon: const Icon(Icons.lock_outline_rounded),
                          suffixIcon: IconButton(icon: Icon(_show ? Icons.visibility_off : Icons.visibility), onPressed: () => setState(() => _show = !_show)),
                        ),
                      ),
                      const SizedBox(height: 18),
                      FilledButton(
                        onPressed: _busy ? null : _login,
                        child: _busy ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Text(context.t('دخول', 'Sign in')),
                      ),
                    ]),
                  ),
                ),
                const SizedBox(height: 16),
                TextButton(
                  onPressed: () => Navigator.of(context).push(MaterialPageRoute(builder: (_) => const RegisterScreen())),
                  child: Text(context.t('مكان جديد؟ قدّم طلب انضمام', 'New place? Apply to join'), style: const TextStyle(color: MColors.gold2)),
                ),
              ]),
            ),
          ),
        ),
      ),
    );
  }
}
