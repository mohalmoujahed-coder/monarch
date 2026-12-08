import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:monarch_core/monarch_core.dart';

import '../../core/session.dart';

/// Coupon scanner. The camera only READS the code — validity is decided by the server:
///   GET  /merchant/claims/{code}  → details (status, offer, customer, expiry)
///   POST /merchant/redeem {code, branch_id} → atomic `UPDATE … WHERE status='claimed'` + ledger transaction.
/// A second scan of the same code returns 409 already_redeemed, so a coupon can never be used twice.
class ScanScreen extends StatefulWidget {
  const ScanScreen({super.key});

  /// Widget tests run without the native camera plugin; they set this to false and use manual entry.
  static bool cameraEnabled = true;
  @override
  State<ScanScreen> createState() => _ScanScreenState();
}

final _codeRe = RegExp(r'MON-[A-Z0-9]{4}-[A-Z0-9]{4}');

String? extractCode(String raw) => _codeRe.firstMatch(raw.toUpperCase().replaceAll(' ', ''))?.group(0);

class _ScanScreenState extends State<ScanScreen> with WidgetsBindingObserver {
  MobileScannerController? _cam;
  bool _busy = false, _camError = false;
  String? _last;
  DateTime _lastAt = DateTime(2000);
  final _manual = TextEditingController();
  List _branches = const [];
  int? _branch;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    if (ScanScreen.cameraEnabled) _cam = MobileScannerController(detectionSpeed: DetectionSpeed.noDuplicates, formats: const [BarcodeFormat.qrCode]);
    _loadBranches();
  }

  Future<void> _loadBranches() async {
    final s = context.session;
    if (s.employeeBranch != null) return; // employees redeem only at their assigned branch (server enforces it)
    try {
      final b = (await context.api.get('/merchant/branches')) as List;
      if (!mounted) return;
      setState(() {
        _branches = b.where((x) => x['active'] == 1 || x['active'] == true).toList();
        if (_branches.length == 1) _branch = (_branches.first['id'] as num).toInt();
      });
    } catch (_) {}
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final c = _cam;
    if (c == null) return;
    if (state == AppLifecycleState.paused || state == AppLifecycleState.inactive) c.stop();
    if (state == AppLifecycleState.resumed && !_busy) c.start();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _cam?.dispose();
    _manual.dispose();
    super.dispose();
  }

  void _onDetect(BarcodeCapture cap) {
    if (_busy) return;
    for (final b in cap.barcodes) {
      final code = extractCode(b.rawValue ?? '');
      if (code == null) continue;
      if (code == _last && DateTime.now().difference(_lastAt).inSeconds < 4) return; // debounce the same frame burst
      _last = code;
      _lastAt = DateTime.now();
      HapticFeedback.mediumImpact();
      _handle(code);
      return;
    }
  }

  Future<void> _handle(String code) async {
    setState(() => _busy = true);
    final api = context.api;
    await _cam?.stop();
    try {
      final c = await api.get('/merchant/claims/${Uri.encodeComponent(code)}');
      if (!mounted) return;
      await _showClaim(Map<String, dynamic>.from(c));
    } catch (e) {
      if (mounted) await _result(false, errorText(context, e), code: code);
    } finally {
      if (mounted) {
        setState(() => _busy = false);
        await _cam?.start();
      }
    }
  }

  Future<void> _showClaim(Map<String, dynamic> c) async {
    final ar = context.isAr;
    final status = '${c['status']}';
    final redeem = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (s) => StatefulBuilder(
        builder: (s, set) => Padding(
          padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
          child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Expanded(child: Text('${c['code']}', textDirection: TextDirection.ltr, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w800, letterSpacing: 2))),
              StatusChip(status),
            ]),
            const SizedBox(height: 10),
            Text(ar ? '${c['title_ar']}' : '${c['title_en'] ?? c['title_ar']}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
            const SizedBox(height: 10),
            _kv(context.t('السعر للعميل', 'Customer pays'), Fmt.money(c['price'] as num?, ar: ar)),
            _kv(context.t('السعر الأصلي', 'Original price'), Fmt.money(c['old_price'] as num?, ar: ar)),
            if (c['name'] != null) _kv(context.t('العميل', 'Customer'), '${c['name']}'),
            _kv(context.t('تاريخ الحجز', 'Claimed on'), Fmt.dateTime(c['created_at'] as int?)),
            _kv(context.t('ينتهي العرض', 'Offer ends'), Fmt.dateTime(c['ends_at'] as int?)),
            if (c['redeemed_at'] != null) _kv(context.t('استُخدم في', 'Used on'), Fmt.dateTime(c['redeemed_at'] as int?)),
            if (c['cancel_reason'] != null) _kv(context.t('سبب الإلغاء', 'Cancel reason'), '${c['cancel_reason']}'),
            if (status == 'claimed' && _branches.isNotEmpty && context.session.employeeBranch == null) ...[
              const SizedBox(height: 10),
              DropdownButtonFormField<int>(
                initialValue: _branch,
                decoration: InputDecoration(labelText: context.t('الفرع الذي يتم فيه الاستخدام', 'Branch where it is used')),
                items: [for (final b in _branches) DropdownMenuItem(value: (b['id'] as num).toInt(), child: Text(ar ? '${b['name_ar']}' : '${b['name_en'] ?? b['name_ar']}'))],
                onChanged: (v) => set(() => _branch = v),
              ),
            ],
            const SizedBox(height: 16),
            if (status == 'claimed')
              FilledButton.icon(onPressed: () => Navigator.pop(s, true), icon: const Icon(Icons.check_circle_outline), label: Text(context.t('تأكيد الاستخدام', 'Confirm redemption')))
            else
              Text(
                status == 'redeemed' ? context.t('هذا الكوبون مستخدم مسبقاً — لا يمكن استخدامه مرة ثانية.', 'This coupon was already used — it cannot be used again.') : context.t('هذا الكوبون غير صالح للاستخدام.', 'This coupon is not valid.'),
                textAlign: TextAlign.center,
                style: const TextStyle(color: MColors.red, fontWeight: FontWeight.w600),
              ),
            TextButton(onPressed: () => Navigator.pop(s, false), child: Text(context.t('إغلاق', 'Close'))),
          ]),
        ),
      ),
    );
    if (redeem != true || !mounted) return;
    try {
      final emp = context.session.employeeBranch;
      if (_branch == null && emp == null) {
        if (mounted) await _result(false, context.t('اختر الفرع قبل الصرف', 'Choose a branch before redeeming'), code: '${c['code']}');
        return;
      }
      final r = await context.api.post('/merchant/redeem', {'code': c['code'], 'branch_id': emp ?? _branch});
      if (!mounted) return;
      HapticFeedback.heavyImpact();
      await _result(true, context.t('تم تأكيد الاستخدام ✓', 'Redeemed ✓'), code: '${c['code']}', detail: r is Map ? r : null, claimId: (c['id'] as num?)?.toInt());
    } catch (e) {
      if (mounted) await _result(false, errorText(context, e), code: '${c['code']}');
    }
  }

  Future<void> _result(bool ok, String text, {required String code, Map? detail, int? claimId}) {
    final inv = TextEditingController();
    return showDialog(
      context: context,
      builder: (d) => AlertDialog(
        icon: Icon(ok ? Icons.check_circle_rounded : Icons.error_rounded, color: ok ? MColors.green : MColors.red, size: 52),
        title: Text(text, textAlign: TextAlign.center),
        content: Column(mainAxisSize: MainAxisSize.min, children: [
          Text(code, textDirection: TextDirection.ltr, style: const TextStyle(fontWeight: FontWeight.w700, letterSpacing: 1.5)),
          if (detail != null) ...[
            const SizedBox(height: 10),
            _kv(context.t('المبلغ', 'Amount'), Fmt.money(detail['gross'] as num?, ar: context.isAr)),
            _kv(context.t('عمولة المنصة', 'Platform commission'), Fmt.money(detail['commission'] as num?, ar: context.isAr)),
          ],
          if (ok && claimId != null) ...[
            const SizedBox(height: 12),
            Text(context.t('فاتورة العميل اختيارية وإحصائية فقط — لا تدخل في العمولة أو الولاء.', 'Customer invoice is optional and statistical only — it never enters commission or loyalty.'), style: const TextStyle(fontSize: 12)),
            const SizedBox(height: 8),
            TextField(controller: inv, keyboardType: TextInputType.number, decoration: InputDecoration(labelText: context.t('المبلغ ل.س (اختياري)', 'Amount SYP (optional)'))),
            TextButton(
              onPressed: () async {
                final n = int.tryParse(inv.text.trim());
                if (n == null || n < 0) return;
                try {
                  await context.api.post('/merchant/invoice-reports', {'claim_id': claimId, 'invoice_amount': n});
                  if (d.mounted) showMsg(d, d.t('حُفظت كإحصاء فقط', 'Saved as statistics only'));
                } catch (e) {
                  if (d.mounted) showMsg(d, errorText(d, e), error: true);
                }
              },
              child: Text(context.t('حفظ كإحصاء فقط', 'Save as statistics only')),
            ),
          ],
        ]),
        actions: [FilledButton(onPressed: () => Navigator.pop(d), child: Text(context.t('مسح التالي', 'Scan next')))],
      ),
    );
  }

  Widget _kv(String k, String v) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Row(children: [Text(k, style: const TextStyle(color: MColors.text3)), const SizedBox(width: 12), Expanded(child: Text(v, textAlign: TextAlign.end, style: const TextStyle(fontWeight: FontWeight.w600)))]),
      );

  void _submitManual() {
    final code = extractCode(_manual.text);
    if (code == null) {
      showMsg(context, context.t('الصيغة: MON-XXXX-XXXX', 'Format: MON-XXXX-XXXX'), error: true);
      return;
    }
    FocusScope.of(context).unfocus();
    _manual.clear();
    _handle(code);
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(context.t('مسح كوبون', 'Scan coupon')),
        actions: [
          if (_cam != null) IconButton(tooltip: context.t('الفلاش', 'Torch'), onPressed: () => _cam!.toggleTorch(), icon: const Icon(Icons.flashlight_on_outlined)),
          if (_cam != null) IconButton(tooltip: context.t('تبديل الكاميرا', 'Switch camera'), onPressed: () => _cam!.switchCamera(), icon: const Icon(Icons.cameraswitch_outlined)),
        ],
      ),
      body: Column(children: [
        Expanded(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: ClipRRect(
              borderRadius: BorderRadius.circular(24),
              child: Stack(fit: StackFit.expand, children: [
                if (_cam != null && !_camError)
                  MobileScanner(
                    controller: _cam!,
                    onDetect: _onDetect,
                    errorBuilder: (c, e) {
                      WidgetsBinding.instance.addPostFrameCallback((_) {
                        if (mounted && !_camError) setState(() => _camError = true);
                      });
                      return const SizedBox();
                    },
                  )
                else
                  ColoredBox(
                    color: MColors.night,
                    child: Center(
                      child: Padding(
                        padding: const EdgeInsets.all(24),
                        child: Text(
                          context.t('تعذّر تشغيل الكاميرا. اسمح بإذن الكاميرا من إعدادات الجهاز، أو أدخل الرمز يدوياً بالأسفل.', 'Camera unavailable. Allow camera permission in device settings, or enter the code manually below.'),
                          textAlign: TextAlign.center,
                          style: const TextStyle(color: Colors.white70),
                        ),
                      ),
                    ),
                  ),
                IgnorePointer(child: Center(child: Container(width: 230, height: 230, decoration: BoxDecoration(border: Border.all(color: MColors.gold, width: 3), borderRadius: BorderRadius.circular(22))))),
                if (_busy) const ColoredBox(color: Color(0x880D0D1A), child: Center(child: CircularProgressIndicator(color: MColors.gold))),
              ]),
            ),
          ),
        ),
        SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
            child: Row(children: [
              Expanded(
                child: TextField(
                  controller: _manual,
                  textDirection: TextDirection.ltr,
                  textCapitalization: TextCapitalization.characters,
                  onSubmitted: (_) => _submitManual(),
                  decoration: InputDecoration(hintText: 'MON-XXXX-XXXX', labelText: context.t('إدخال يدوي', 'Manual entry')),
                ),
              ),
              const SizedBox(width: 10),
              FilledButton(onPressed: _busy ? null : _submitManual, child: Text(context.t('تحقق', 'Check'))),
            ]),
          ),
        ),
      ]),
    );
  }
}
