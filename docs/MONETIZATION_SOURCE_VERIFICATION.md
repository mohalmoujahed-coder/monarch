# تثبيت المصدر — Phase 0 (P0)

التاريخ: 2026-12-08. بلا تغيير سلوك في هذا الملف؛ العقود أدناه هي ما نُفِّذ بعدها.

## MariaDB والقيد الفريد للاشتراك المفتوح

- فحص `SELECT VERSION()` على بيئة التطوير المحلية (2026-12-08، لاحقاً في نفس اليوم): **Connection refused** (`127.0.0.1:3306` وsocket XAMPP غير موجود — `mysqld` متوقف ويحتاج root للتشغيل). لم تُعتمد Generated Column.
- لم تُجرَ تجربة up+down لعمود مولَّد STORED+UNIQUE على نسخة مطابقة؛ لذلك **لا يُعتمد `open_slot` في الإنتاج**.
- العقد: قائمة الحالات المانعة ثابت واحد `SubscriptionService::BLOCKING_STATUSES` = `pending, trial, active, grace, past_due, suspended`. نفس القائمة تُستخدم في فحص Laravel (`request()` بعد `SELECT merchants … FOR UPDATE`) وفي بذر/شغل جدول القفل (`syncOpenSlot` / `acquireOpenSlot`).
- الحماية الفريدة: جدول `merchant_open_subscriptions (merchant_id PK)` — البديل المنصوص عليه عند تعذر العمود المولَّد. يُدرج داخل نفس معاملة قفل صف `merchants`. `expired` / `cancelled` يحذفان صف القفل.
- اختبارات السباق على `monarch_test` MySQL/InnoDB فقط (`backend/phpunit.xml`). SQLite مرفوض.

## صلاحيات المدير (جرد فعلي)

من `Access::PERMISSIONS` — لا يوجد مفتاح `plans.override_limits`:

| المفتاح | الدور |
|---|---|
| `subscriptions.overrides.manage` | تجاوز مستمر لحدود تاجر |
| `subscriptions.plans.manage` | إنشاء/تعديل الخطط العامة |
| `offers.manage` | إدارة العروض |
| `offers.override_quota` | **جديد في P0** — تجاوز لمرة واحدة عند إنشاء/موافقة عرض |

مرشّح التجاوز لمرة واحدة بعد الجرد: `offers.override_quota` (وليس `subscriptions.plans.manage`).

## تكرارات `claims (offer_id, user_id)`

- الفهرس الحالي `(offer_id, user_id, status)` غير فريد.
- لم يُستعلم العدد على إنتاج/نسخة مطابقة: قاعدة التطوير المحلية غير متاحة (`Connection refused`). لذلك **لا UNIQUE على `claims`**.
- مصدر الحقيقة بعد P0: أي صف في `claims`. جدول `offer_user_claim_locks` ضمان UNIQUE إضافي (`UNIQUE(offer_id, user_id)` + `ON DELETE CASCADE` مع العرض).
- لا حذف لصفوف المطالبة أو `transactions`. البذر: `INSERT IGNORE` قفل واحد لكل زوج، يفضّل الصف المرتبط بمعاملة ثم أقدم `redeemed` ثم أقدم `id`.
- إلغاء الكوبون = `status=cancelled` دون حذف الصف ودون حذف القفل.

## مصفوفة الظهور (عقد)

| الحالة | الكتالوج |
|---|---|
| `subscription_enforced=0` والمتجر `active` | ظاهر (توافق، دون تغيير) |
| `trial`/`active` ونافذة ظهور سارية | ظاهر |
| `pending` بلا نافذة | مخفي إن `enforced=1` |
| فاتورة تجديد/تحويل غير مدفوعة | لا تمدد الظهور |
| `grace` / `expired` / `past_due` / `suspended` | مخفي |
| متجر غير `active` | مخفي |

`GET /merchant/subscription` يعيد أيضاً `pending` (لوحة ≠ كتالوج).

## خط أساس التوافق

تاجر `enforced=0` بلا صفوف `merchant_subscriptions`: حد `max_offers` (50 افتراضياً)، ظهور، مطالبة، صرف — يجب أن يبقى مطابقاً لما قبل P0.

`merchants.subscription_enforced` يبقى افتراضي `false` في الهجرة.

## تجميد الولاء

الكسب: لقطة `offers.price` داخل معاملة الصرف عبر `system_outbox` (`loyalty_earn:{claim_id}` / `event_type=loyalty.earn`). `InvoiceReportService` إحصائي فقط.
