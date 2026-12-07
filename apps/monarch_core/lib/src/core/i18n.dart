import 'package:flutter/widgets.dart';

import 'api.dart';
import 'settings.dart';

/// Bilingual helper: `context.t('عربي', 'English')`, and bilingual API maps `{ar, en}`.
extension MonarchI18n on BuildContext {
  bool get isAr => SettingsScope.of(this).isAr;
  String t(String ar, String en) => isAr ? ar : en;
  String tr(dynamic m) {
    if (m == null) return '';
    if (m is String) return m;
    if (m is Map) return ((isAr ? m['ar'] : (m['en'] ?? m['ar'])) ?? m['ar'] ?? '').toString();
    if (m is List && m.isNotEmpty) return (isAr ? m[0] : (m.length > 1 ? m[1] : m[0])).toString();
    return m.toString();
  }
}

/// Human messages for the API's stable error codes (shared by both apps).
String errorText(BuildContext c, Object e) {
  final code = e is ApiException ? e.code : '';
  const m = <String, List<String>>{
    'network': ['تعذّر الاتصال بالخادم، تحقق من الإنترنت', 'Cannot reach the server — check your connection'],
    'timeout': ['انتهت مهلة الاتصال، حاول مجدداً', 'The request timed out, try again'],
    'invalid': ['تحقق من البيانات المدخلة', 'Please check your details'],
    'invalid_credentials': ['بيانات الدخول غير صحيحة', 'Incorrect credentials'],
    'too_many': ['محاولات كثيرة، حاول بعد قليل', 'Too many attempts, try again shortly'],
    'too_many_attempts': ['محاولات كثيرة، حاول بعد قليل', 'Too many attempts, try again shortly'],
    'too_soon': ['انتظر دقيقة قبل طلب رمز جديد', 'Wait a minute before requesting a new code'],
    'otp_invalid': ['الرمز غير صحيح', 'Incorrect code'],
    'otp_expired': ['انتهت صلاحية الرمز، اطلب رمزاً جديداً', 'Code expired, request a new one'],
    'otp_locked': ['محاولات خاطئة كثيرة، اطلب رمزاً جديداً', 'Too many wrong attempts, request a new code'],
    'otp_required': ['يجب التحقق من رقم الهاتف أولاً', 'Verify your phone number first'],
    'account_required': ['سجّل الدخول بحساب مكتمل أولاً', 'Sign in with a complete account first'],
    'sms_failed': ['تعذّر إرسال الرسالة، حاول لاحقاً', 'Could not send the SMS, try later'],
    'exists': ['رقم الهاتف أو البريد مستخدم مسبقاً', 'Phone or email already in use'],
    'confirm_required': ['اكتب كلمة حذف للتأكيد', 'Type the word حذف to confirm'],
    'unavailable': ['العرض غير متاح حالياً', 'This offer is not available'],
    'sold_out': ['نفدت الكمية', 'Sold out'],
    'already_redeemed': ['تم استخدام هذا الكوبون مسبقاً', 'This coupon was already used'],
    'invalid_status': ['حالة الكوبون لا تسمح بالاستخدام', 'This coupon cannot be redeemed'],
    'expired': ['انتهت صلاحية العرض', 'This offer has expired'],
    'wrong_branch': ['العرض غير صالح في هذا الفرع', 'Offer not valid at this branch'],
    'not_found': ['غير موجود', 'Not found'],
    'no_permission': ['لا تملك صلاحية لهذا الإجراء', 'You do not have permission for this'],
    'owner_only': ['هذا الإجراء لمالك المتجر فقط', 'Store owner only'],
    'forbidden': ['لا تملك صلاحية لهذا الإجراء', 'You do not have permission for this'],
    'store_pending': ['متجرك قيد المراجعة', 'Your store is under review'],
    'store_suspended': ['تم إيقاف المتجر', 'Store suspended'],
    'store_rejected': ['تم رفض طلب المتجر', 'Store application rejected'],
    'account_disabled': ['الحساب معطّل', 'Account disabled'],
    'disabled': ['الحساب معطّل', 'Account disabled'],
    'banned': ['الحساب محظور', 'Account banned'],
    'offer_limit': ['وصلت للحد الأقصى من العروض', 'Offer limit reached'],
    'has_claims': ['لا يمكن حذف عرض عليه حجوزات — أوقفه بدلاً من ذلك', 'Offers with claims cannot be deleted — pause it'],
    'has_transactions': ['لا يمكن حذف عرض عليه عمليات مالية', 'Offers with financial records cannot be deleted'],
    'last_branch': ['لا يمكن حذف الفرع الوحيد', 'Cannot delete the only branch'],
    'branch_invalid': ['فرع غير صالح', 'Invalid branch'],
    'locality_invalid': ['اختر مدينة أو بلدة أو قرية', 'Choose a city, town or village'],
    'price_invalid': ['السعر بعد الخصم يجب أن يكون أقل من الأصلي', 'Discounted price must be lower than the original'],
    'dates_invalid': ['تاريخ الانتهاء يجب أن يكون بعد البداية', 'End date must be after the start date'],
    'title_required': ['عنوان العرض مطلوب', 'Offer title is required'],
    'invalid_file': ['ملف غير مدعوم (PDF أو صورة)', 'Unsupported file (PDF or image)'],
    'file_too_large': ['الملف كبير جداً (الحد 10MB)', 'File too large (max 10 MB)'],
    'weak_password': ['كلمة المرور 8 أحرف على الأقل', 'Password must be at least 8 characters'],
    'wrong_password': ['كلمة المرور الحالية غير صحيحة', 'Current password is incorrect'],
    'empty': ['اكتب نص الرسالة', 'Write a message'],
    'not_eligible': ['يمكنك التقييم بعد استخدام عرض من هذا المتجر', 'You can review after using an offer from this store'],
    'registration_closed': ['التسجيل مغلق حالياً', 'Registration is closed'],
    'wrong_portal': ['هذا الحساب لا يملك صلاحية الدخول هنا', 'This account cannot sign in here'],
    'subscription_limit_exceeded': ['وصلت لحد الاشتراك الحالي', 'Current subscription limit reached'],
    'subscription_inactive': ['الاشتراك غير نشط', 'Subscription is not active'],
    'loyalty_insufficient': ['رصيد النقاط غير كافٍ', 'Not enough loyalty points'],
    'loyalty_inactive': ['برنامج الولاء غير نشط حالياً', 'Loyalty program is currently inactive'],
    'already_confirmed': ['تم تأكيد هذه الدفعة مسبقاً', 'This payment was already confirmed'],
    'already_exists': ['موجود مسبقاً', 'Already exists'],
  };
  final x = m[code];
  if (x != null) return c.t(x[0], x[1]);
  return c.t('حدث خطأ، حاول مجدداً', 'Something went wrong, try again') + (code.isNotEmpty ? ' ($code)' : '');
}
