# انتقال التجار الحاليين إلى الاشتراك

الافتراضي يبقى `subscription_enforced = false`. لا يوجد زر أو أمر يفرض الاشتراك على كل التجار دفعة واحدة.

## الخطوات الخمس

1. **تاجر تجريبي**  
   في لوحة المدير → الاشتراكات → **انتقال**: علّم متجراً داخلياً «تجريبي». عيّن خطة (عمولة فقط أو مدفوعة) **بدون فرض**. تحقق من اللوحة والفواتير. ثم «فرض الآن» بعد الجاهزية. إن لزم: تراجع يعيد التوافق.

2. **مطابقة الخطة**  
   العمود «موصى» هو أرخص خطة تغطي العروض/الفروع/الموظفين/المكافآت وتفتح الظهور. إن ظهر «يحتاج منحة» أضف وحدات إضافية على الاشتراك قبل الفرض. العروض الزائدة لا تُحذف؛ الفرض يُرفض ما دام الفيض قائماً.

3. **تاريخ تفعيل لكل تاجر**  
   «جدولة» يضبط `scheduled_at`. الكرون `monarch:expire-monetization` يشغّل `RolloutService::applyDue()` كل دقيقة. غير الجاهز يبقى `blocked` ولا يُفرض.

4. **فرض تدريجي**  
   البوابة ترفض: بلا اشتراك، `pending` مدفوع، `grace`/`suspended`، فيض حصة، خطة بلا ظهور، أو بلا سبب عند الفرض الفوري. التعيين وحده لا يقلب العلم.

5. **مراقبة 7 أيام**  
   ظاهر / مخفي / فيض / فاتورة معلّقة، مع فواتير الاشتراك (ليست مبيعات معلَنة) وoutbox الولاء. تراجع = `enforced=0`.

## واجهات

- `GET /api/admin/subscriptions/rollout`
- `GET /api/admin/subscriptions/rollout/watch`
- `GET /api/admin/subscriptions/rollout/{merchantId}`
- `POST /api/admin/subscriptions/rollout/schedule`
- `POST /api/admin/subscriptions/rollout/pilot`
- `POST /api/admin/subscriptions/enforce` `{ merchant_id, on, reason }`

صلاحية: `subscriptions.manage`.
