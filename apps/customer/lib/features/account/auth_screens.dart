import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/scope.dart';

/// Opens the phone flow unless the account is already complete (verified phone, name, age, gender).
Future<bool> requireAccount(BuildContext context) async {
  final store = StoreScope.read(context);
  if (store.complete) return true;
  final ok = await Navigator.of(context).push<bool>(MaterialPageRoute(builder: (_) => const AuthFlow()));
  if (!context.mounted) return false;
  return ok == true && StoreScope.read(context).complete;
}

/// One screen for sign-up and sign-in: phone, then OTP, then profile only when the number is new or unfinished.
class AuthFlow extends StatefulWidget {
  const AuthFlow({super.key});
  @override
  State<AuthFlow> createState() => _AuthFlowState();
}

class _AuthFlowState extends State<AuthFlow> with TickerProviderStateMixin {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  final _codeFocus = FocusNode();
  final _name = TextEditingController();
  final _nameFocus = FocusNode();
  String _gender = 'male';
  double _age = 25;
  bool _exists = false;
  bool _busy = false;
  int _step = 0;
  int _wait = 0;
  String? _otp;
  String? _devCode;
  Timer? _timer;
  late final AnimationController _halo = AnimationController(vsync: this, duration: const Duration(milliseconds: 2800))..repeat();

  @override
  void initState() {
    super.initState();
    _codeFocus.addListener(() {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    _halo.dispose();
    _phone.dispose();
    _code.dispose();
    _codeFocus.dispose();
    _name.dispose();
    _nameFocus.dispose();
    super.dispose();
  }

  void _armWait() {
    _timer?.cancel();
    setState(() => _wait = 60);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted || _wait <= 1) t.cancel();
      if (mounted) setState(() => _wait = _wait > 0 ? _wait - 1 : 0);
    });
  }

  void _setStep(int step) {
    setState(() => _step = step);
    HapticFeedback.lightImpact();
    if (step == 1) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _codeFocus.requestFocus();
      });
    } else if (step == 2) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _nameFocus.requestFocus();
      });
    }
  }

  String? get _syPhone => SyrianPhone.canonicalize(_phone.text);

  Future<void> _continuePhone() async {
    final phone = _syPhone;
    if (phone == null) {
      showMsg(context, context.t('أدخل رقماً سورياً من 10 أرقام يبدأ بـ 09', 'Enter a Syrian number: 10 digits starting with 09'), error: true);
      return;
    }
    setState(() => _busy = true);
    final api = StoreScope.read(context).api;
    try {
      final start = await api.post('/public/auth/start', {'phone': phone});
      final exists = start['exists'] == true;
      final otpOn = start['otp_enabled'] != false;
      if (!mounted) return;
      setState(() => _exists = exists);
      if (!otpOn) {
        await _skipOtp(exists, phone);
        return;
      }
      final purpose = exists ? 'login' : 'verify';
      final sent = await api.post('/auth/otp/request', {'phone': phone, 'purpose': purpose});
      if (!mounted) return;
      setState(() {
        _devCode = sent is Map ? sent['dev_code']?.toString() : null;
        _code.clear();
      });
      _setStep(1);
      _armWait();
    } catch (e) {
      if (mounted) showMsg(context, errorText(context, e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _skipOtp(bool exists, String phone) async {
    final store = StoreScope.read(context);
    if (exists) {
      await store.afterLogin(await store.api.post('/public/login-otp', {'phone': phone}));
      if (!mounted) return;
      if (store.complete) {
        HapticFeedback.mediumImpact();
        showMsg(context, context.t('أهلاً بعودتك', 'Welcome back'));
        Navigator.of(context).pop(true);
        return;
      }
      _setStep(2);
      return;
    }
    setState(() => _otp = null);
    _setStep(2);
  }

  Future<void> _resend() async {
    setState(() => _busy = true);
    try {
      final sent = await StoreScope.read(context).api.post('/auth/otp/request', {'phone': _syPhone, 'purpose': _exists ? 'login' : 'verify'});
      if (!mounted) return;
      setState(() => _devCode = sent is Map ? sent['dev_code']?.toString() : null);
      _armWait();
    } catch (e) {
      if (mounted) showMsg(context, errorText(context, e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verify() async {
    if (_code.text.trim().length < 4) return;
    setState(() => _busy = true);
    final store = StoreScope.read(context);
    final phone = _syPhone;
    if (phone == null) return;
    try {
      final proof = await store.api.post('/auth/otp/verify', {'phone': phone, 'purpose': _exists ? 'login' : 'verify', 'code': _code.text.trim()});
      final token = '${proof['otp_token']}';
      if (_exists) {
        await store.afterLogin(await store.api.post('/public/login-otp', {'phone': phone, 'otp_token': token}));
        if (!mounted) return;
        if (store.complete) {
          HapticFeedback.mediumImpact();
          showMsg(context, context.t('أهلاً بعودتك', 'Welcome back'));
          Navigator.of(context).pop(true);
          return;
        }
        _setStep(2);
      } else {
        setState(() => _otp = token);
        _setStep(2);
      }
    } catch (e) {
      if (mounted) showMsg(context, errorText(context, e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _saveProfile() async {
    final name = _name.text.trim();
    final age = _age.round();
    if (name.isEmpty || age < 13 || age > 100) {
      showMsg(context, context.t('أدخل الاسم وعمراً بين 13 و 100', 'Enter your name and an age from 13 to 100'), error: true);
      return;
    }
    setState(() => _busy = true);
    final store = StoreScope.read(context);
    try {
      if (_exists) {
        await store.api.patch('/public/me', {'name': name, 'age': age, 'gender': _gender});
        await store.refreshMe();
      } else {
        await store.api.post('/public/register', {'name': name, 'age': age, 'gender': _gender, 'phone': _syPhone, 'otp_token': _otp});
        await store.refreshMe();
      }
      if (!mounted) return;
      HapticFeedback.mediumImpact();
      showMsg(context, context.t('تم تجهيز حسابك', 'Your account is ready'));
      Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) showMsg(context, errorText(context, e), error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final dark = MColors.darkOf(context);
    final on = dark ? Colors.white : MColors.night;
    final title = _step == 0
        ? context.t('ادخل برقمك', 'Enter with your number')
        : _step == 1
            ? context.t('رمز التحقق', 'Verification code')
            : context.t('أكمل حسابك', 'Finish your account');
    final sub = _step == 0
        ? context.t('رقم جديد ينشئ حساباً، ورقم موجود يسجّل دخولك. بلا كلمة مرور.', 'A new number creates your account. An existing one signs you in. No password.')
        : _step == 1
            ? context.t('أرسلنا رمزاً من 6 أرقام إلى ${_syPhone ?? _phone.text}', 'We sent a 6-digit code to ${_syPhone ?? _phone.text}')
            : context.t('الاسم والعمر والجنس مرة واحدة، ثم يصبح الحساب مكتملاً.', 'Name, age and gender, once. Then the account is complete.');
    return Scaffold(
      backgroundColor: dark ? MColors.night : const Color(0xFFFFFBF7),
      body: Stack(
        children: [
          Positioned.fill(
            child: AnimatedBuilder(
              animation: _halo,
              builder: (context, _) {
                final t = _halo.value;
                return Stack(clipBehavior: Clip.none, children: [
                  Positioned(top: -80 + math.sin(t * math.pi * 2) * 18, right: -40, child: _Orb(size: 220, color: MColors.purple.withValues(alpha: dark ? .45 : .28))),
                  Positioned(top: 180 + math.cos(t * math.pi * 2) * 16, left: -70, child: _Orb(size: 180, color: MColors.gold.withValues(alpha: dark ? .22 : .35))),
                ]);
              },
            ),
          ),
          SafeArea(
            child: ListView(
              padding: const EdgeInsets.fromLTRB(22, 8, 22, 28),
              children: [
                Align(
                  alignment: AlignmentDirectional.centerStart,
                  child: _GlassIcon(icon: Icons.arrow_back_rounded, onTap: () => Navigator.of(context).maybePop()),
                ),
                const SizedBox(height: 8),
                Center(child: AnimatedBuilder(animation: _halo, builder: (context, _) => _CrownStage(turn: _halo.value))),
                const SizedBox(height: 18),
                    Text('MONARCH', textAlign: TextAlign.center, style: TextStyle(fontFamily: MonarchTheme.display, letterSpacing: 4, fontSize: 13, color: MColors.gold)),
                    const SizedBox(height: 14),
                    _StepDots(step: _step),
                    const SizedBox(height: 18),
                    AnimatedSwitcher(
                      duration: const Duration(milliseconds: 520),
                      switchInCurve: MMotion.curve,
                      switchOutCurve: MMotion.curve,
                      transitionBuilder: (child, anim) => FadeTransition(
                        opacity: anim,
                        child: SlideTransition(position: Tween<Offset>(begin: const Offset(0, .08), end: Offset.zero).animate(anim), child: child),
                      ),
                      child: Column(
                        key: ValueKey(_step),
                        children: [
                          Text(title, textAlign: TextAlign.center, style: TextStyle(color: on, fontSize: 30, fontWeight: FontWeight.w700, height: 1.2)),
                          const SizedBox(height: 8),
                          Text(sub, textAlign: TextAlign.center, style: TextStyle(color: dark ? Colors.white70 : MColors.text2, fontSize: 14, height: 1.6)),
                          const SizedBox(height: 22),
                          if (_step == 0) _phoneStep(context, dark, on) else if (_step == 1) _codeStep(context, dark, on) else _profileStep(context, dark, on),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
    );
  }

  Widget _phoneStep(BuildContext context, bool dark, Color on) {
    final valid = _syPhone != null;
    return Column(children: [
      _Panel(
        child: TextField(
          controller: _phone,
          autofocus: true,
          keyboardType: TextInputType.phone,
          textDirection: TextDirection.ltr,
          textAlign: TextAlign.center,
          maxLength: 10,
          inputFormatters: [SyrianMobileFormatter()],
          onChanged: (_) => setState(() {}),
          style: TextStyle(fontFamily: MonarchTheme.latin, fontSize: 26, fontWeight: FontWeight.w700, letterSpacing: 1.2, color: on),
          decoration: _bareField(hint: '09xxxxxxxx', hintStyle: TextStyle(fontFamily: MonarchTheme.latin, color: MColors.faintOf(context), letterSpacing: 1)),
        ),
      ),
      const SizedBox(height: 10),
      Text(
        context.t('رقم سوري من 10 أرقام يبدأ بـ 09', 'Syrian number: 10 digits starting with 09'),
        textAlign: TextAlign.center,
        style: TextStyle(color: valid ? MColors.gold : (dark ? Colors.white54 : MColors.text2), fontSize: 12.5),
      ),
      const SizedBox(height: 18),
      _GoldButton(busy: _busy, label: context.t('متابعة', 'Continue'), onTap: _busy || !valid ? null : _continuePhone),
    ]);
  }

  Widget _codeStep(BuildContext context, bool dark, Color on) {
    final code = _code.text;
    return Column(children: [
      GestureDetector(
        onTap: () => _codeFocus.requestFocus(),
        child: Directionality(
          textDirection: TextDirection.ltr,
          child: Row(
            children: List.generate(6, (i) {
              final ch = i < code.length ? code[i] : '';
              final active = _codeFocus.hasFocus && (i == code.length || (i == 5 && code.length == 6));
              return Expanded(
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 220),
                  curve: MMotion.curve,
                  height: 58,
                  margin: const EdgeInsets.symmetric(horizontal: 4),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: dark ? const Color(0xFF161628) : Colors.white,
                    borderRadius: BorderRadius.circular(16),
                    border: Border.all(color: active ? MColors.gold : (ch.isEmpty ? MColors.lineOf(context) : MColors.gold.withValues(alpha: .7)), width: active ? 1.6 : 1),
                    boxShadow: [BoxShadow(color: const Color(0x140D0D1A), blurRadius: 12, offset: const Offset(0, 6))],
                  ),
                  child: Text(ch, style: TextStyle(fontFamily: MonarchTheme.latin, fontSize: 22, fontWeight: FontWeight.w700, color: on)),
                ),
              );
            }),
          ),
        ),
      ),
      Offstage(
        child: TextField(
          controller: _code,
          focusNode: _codeFocus,
          autofocus: true,
          keyboardType: TextInputType.number,
          maxLength: 6,
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          decoration: _bareField(),
          onChanged: (_) => setState(() {}),
        ),
      ),
      if (_devCode != null) ...[
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
          decoration: BoxDecoration(color: MColors.gold.withValues(alpha: .14), borderRadius: BorderRadius.circular(20)),
          child: Text(context.t('رمز التطوير $_devCode', 'Dev code $_devCode'), style: const TextStyle(color: Color(0xFF8A6420), fontWeight: FontWeight.w600, fontSize: 12.5)),
        ),
      ],
      const SizedBox(height: 18),
      _GoldButton(busy: _busy, label: context.t('تحقق', 'Verify'), onTap: _busy || code.trim().length < 4 ? null : _verify),
      TextButton(
        onPressed: _wait > 0 || _busy ? null : _resend,
        child: Text(_wait > 0 ? context.t('إعادة الإرسال بعد $_wait ث', 'Resend in ${_wait}s') : context.t('إعادة إرسال الرمز', 'Resend code')),
      ),
    ]);
  }

  Widget _profileStep(BuildContext context, bool dark, Color on) {
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _Panel(
        child: TextField(
          controller: _name,
          focusNode: _nameFocus,
          textCapitalization: TextCapitalization.words,
          textAlign: TextAlign.center,
          style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: on),
          decoration: _bareField(hint: context.t('الاسم', 'Name'), hintStyle: TextStyle(color: MColors.faintOf(context))),
        ),
      ),
      const SizedBox(height: 16),
      _Panel(
        child: Column(children: [
          Text('${_age.round()}', style: TextStyle(fontFamily: MonarchTheme.latin, fontSize: 36, fontWeight: FontWeight.w700, color: on, height: 1)),
          Text(context.t('العمر', 'Age'), style: TextStyle(color: MColors.faintOf(context), fontSize: 12.5)),
          Slider(
            value: _age,
            min: 13,
            max: 100,
            divisions: 87,
            activeColor: MColors.purple,
            label: '${_age.round()}',
            onChanged: (v) => setState(() => _age = v),
          ),
        ]),
      ),
      const SizedBox(height: 16),
      Row(children: [
        Expanded(child: _GenderCard(selected: _gender == 'male', label: context.t('ذكر', 'Male'), icon: Icons.male_rounded, onTap: () => setState(() => _gender = 'male'))),
        const SizedBox(width: 12),
        Expanded(child: _GenderCard(selected: _gender == 'female', label: context.t('أنثى', 'Female'), icon: Icons.female_rounded, onTap: () => setState(() => _gender = 'female'))),
      ]),
      const SizedBox(height: 18),
      _GoldButton(busy: _busy, label: context.t('حفظ الحساب', 'Save account'), onTap: _busy ? null : _saveProfile),
    ]);
  }
}

InputDecoration _bareField({String? hint, TextStyle? hintStyle}) {
  const none = InputBorder.none;
  return InputDecoration(
    hintText: hint,
    hintStyle: hintStyle,
    filled: false,
    isCollapsed: true,
    counterText: '',
    contentPadding: const EdgeInsets.symmetric(vertical: 14),
    border: none,
    enabledBorder: none,
    focusedBorder: none,
    disabledBorder: none,
    errorBorder: none,
    focusedErrorBorder: none,
  );
}

class _CrownStage extends StatelessWidget {
  const _CrownStage({required this.turn});
  final double turn;
  @override
  Widget build(BuildContext context) {
    return SizedBox(
      width: 128,
      height: 128,
      child: CustomPaint(
        painter: _RingPainter(turn),
        child: Center(
          child: Container(
            width: 78,
            height: 78,
            decoration: BoxDecoration(
              shape: BoxShape.circle,
              gradient: const RadialGradient(colors: [Color(0xFF3A1580), Color(0xFF12081F)]),
              boxShadow: [BoxShadow(color: MColors.purple.withValues(alpha: .35), blurRadius: 24, offset: const Offset(0, 10))],
            ),
            child: const Center(child: CrownMark(size: 36)),
          ),
        ),
      ),
    );
  }
}

class _RingPainter extends CustomPainter {
  _RingPainter(this.turn);
  final double turn;
  @override
  void paint(Canvas canvas, Size size) {
    final c = Offset(size.width / 2, size.height / 2);
    final r = size.width / 2 - 4;
    final track = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.2
      ..color = MColors.gold.withValues(alpha: .35);
    canvas.drawCircle(c, r, track);
    final arc = Paint()
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2.4
      ..strokeCap = StrokeCap.round
      ..shader = const SweepGradient(colors: [Color(0x00D6B46A), Color(0xFFEBD59C), Color(0xFFD6B46A)]).createShader(Rect.fromCircle(center: c, radius: r));
    canvas.drawArc(Rect.fromCircle(center: c, radius: r), turn * math.pi * 2, 1.4, false, arc);
    final dot = Offset(c.dx + r * math.cos(turn * math.pi * 2 + 1.4), c.dy + r * math.sin(turn * math.pi * 2 + 1.4));
    canvas.drawCircle(dot, 3.2, Paint()..color = MColors.gold2);
  }

  @override
  bool shouldRepaint(covariant _RingPainter old) => old.turn != turn;
}

class _Orb extends StatelessWidget {
  const _Orb({required this.size, required this.color});
  final double size;
  final Color color;
  @override
  Widget build(BuildContext context) {
    return IgnorePointer(
      child: Container(
        width: size,
        height: size,
        decoration: BoxDecoration(shape: BoxShape.circle, gradient: RadialGradient(colors: [color, color.withValues(alpha: 0)])),
      ),
    );
  }
}

class _StepDots extends StatelessWidget {
  const _StepDots({required this.step});
  final int step;
  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.center,
      children: List.generate(3, (i) {
        final on = i <= step;
        return AnimatedContainer(
          duration: const Duration(milliseconds: 320),
          curve: MMotion.curve,
          margin: const EdgeInsets.symmetric(horizontal: 4),
          width: i == step ? 28 : 8,
          height: 8,
          decoration: BoxDecoration(color: on ? MColors.gold : MColors.gold.withValues(alpha: .28), borderRadius: BorderRadius.circular(8)),
        );
      }),
    );
  }
}

class _Panel extends StatelessWidget {
  const _Panel({required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) {
    final dark = MColors.darkOf(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
      decoration: BoxDecoration(
        color: dark ? const Color(0xFF161628) : Colors.white,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: MColors.gold.withValues(alpha: dark ? .28 : .45)),
        boxShadow: MColors.sh1(context),
      ),
      child: child,
    );
  }
}

class _GlassIcon extends StatelessWidget {
  const _GlassIcon({required this.icon, required this.onTap});
  final IconData icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final dark = MColors.darkOf(context);
    return Material(
      color: dark ? const Color(0xFF161628) : Colors.white,
      shape: const CircleBorder(),
      elevation: 0,
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: SizedBox(width: 42, height: 42, child: Icon(icon, color: dark ? Colors.white : MColors.night)),
      ),
    );
  }
}

class _GoldButton extends StatelessWidget {
  const _GoldButton({required this.label, required this.onTap, required this.busy});
  final String label;
  final VoidCallback? onTap;
  final bool busy;
  @override
  Widget build(BuildContext context) {
    final enabled = onTap != null;
    return Opacity(
      opacity: enabled ? 1 : .55,
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(18),
          gradient: const LinearGradient(colors: [Color(0xFFF3E2B0), Color(0xFFD6B46A), Color(0xFFA9823A)]),
          boxShadow: [BoxShadow(color: MColors.gold.withValues(alpha: .35), blurRadius: 18, offset: const Offset(0, 8))],
        ),
        child: Material(
          color: Colors.transparent,
          child: InkWell(
            borderRadius: BorderRadius.circular(18),
            onTap: onTap,
            child: SizedBox(
              height: 54,
              child: Center(
                child: busy
                    ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4, color: Color(0xFF2A1C05)))
                    : Text(label, style: const TextStyle(color: Color(0xFF2A1C05), fontWeight: FontWeight.w700, fontSize: 16)),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _GenderCard extends StatelessWidget {
  const _GenderCard({required this.selected, required this.label, required this.icon, required this.onTap});
  final bool selected;
  final String label;
  final IconData icon;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final dark = MColors.darkOf(context);
    return GestureDetector(
      onTap: () {
        HapticFeedback.selectionClick();
        onTap();
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 280),
        curve: MMotion.curve,
        height: 92,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(20),
          color: selected ? null : (dark ? const Color(0xFF161628) : Colors.white),
          gradient: selected ? const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [Color(0xFF7C3CEC), Color(0xFF3E128F)]) : null,
          border: Border.all(color: selected ? MColors.gold : MColors.lineOf(context)),
          boxShadow: selected ? [BoxShadow(color: MColors.purple.withValues(alpha: .28), blurRadius: 16, offset: const Offset(0, 8))] : MColors.sh1(context),
        ),
        child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
          Icon(icon, color: selected ? MColors.gold2 : (dark ? Colors.white70 : MColors.text2), size: 28),
          const SizedBox(height: 6),
          Text(label, style: TextStyle(color: selected ? Colors.white : (dark ? Colors.white : MColors.night), fontWeight: FontWeight.w700)),
        ]),
      ),
    );
  }
}
