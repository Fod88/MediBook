# دليل تشغيل واختبار MediBook Backend

## 1. أول تشغيل

من داخل مجلد `backend`:

```powershell
npm install
```

انسخ `.env.example` إلى `.env`، ثم ضع قيمة عشوائية قوية في `JWT_SECRET` (32 حرفًا على الأقل). لا ترفع `.env` إلى GitHub ولا ترسل المفاتيح أو كلمات المرور في المحادثة.

تأكد أن MongoDB تعمل كـ Replica Set، ثم نفّذ:

```powershell
npm run validate:env
npm run dev
```

## 2. الاختبار اليومي الكامل

أوقف السيرفر إن كان يعمل، ثم نفّذ من Terminal داخل `backend`:

```powershell
npm run test:all
```

الأمر يشغّل:

1. فحص Syntax لكل ملفات JavaScript.
2. اختبارات Unit وPolicy.
3. اختبارات API عبر Express الحقيقي وقاعدة MongoDB منفصلة اسمها منتهي بـ `_test`.

## 3. قاعدة الاختبار مهمة جدًا

لو ملف `.env` يحتوي مثلًا:

```env
MONGODB_URI=mongodb://127.0.0.1:27017/MediBook?replicaSet=rs0
```

فالاختبارات تستخدم قاعدة:

```text
MediBook_test
```

أو حدّدها صراحة:

```env
TEST_MONGODB_URI=mongodb://127.0.0.1:27017/MediBook_test?replicaSet=rs0
```

السكريبت يرفض أي قاعدة لا ينتهي اسمها بـ `_test`، ويمسح Collections الخاصة بقاعدة الاختبار فقط قبل التشغيل. لا تضع رابط قاعدة الإنتاج في `TEST_MONGODB_URI`.

## 4. حدود الاختبار الخارجي

- Paymob checkout وrefund داخل Integration Tests يتم استبدال provider boundary بدوال وهمية؛ الكود الحقيقي للـ API والخدمة وقواعد البيانات يشتغل، لكن لا توجد عملية خصم أو رد أموال حقيقية.
- التوقيع والتحقق من Paymob webhook يجري اختباره ببيانات اصطناعية.
- SMTP يتم اختباره ببديل محلي يلتقط الرسائل؛ لا يخرج بريد حقيقي.
- WhatsApp لا يرسل أي رسائل، ولا يحتاج الاختبار لرقم إضافي.
- Kashier متوقف افتراضيًا بـ `KASHIER_ENABLED=false`، والاختبار يتأكد من رفض طلبه بأمان.

## 5. أوامر مفيدة

```powershell
npm run check
npm test
npm run test:integration
npm run test:all
npm run db:indexes
npm run smtp:verify
```

`npm run smtp:verify` يفحص اتصال SMTP وبيانات تسجيل الدخول فقط، ولا يرسل بريدًا. بعد نجاحه اختبر رسالة فعلية من بيئة Staging.

شغّل `npm run db:indexes` بعد Backup ومراجعة التكرارات وقبل نشر نسخة جديدة. لا تشغّله على Production دون خطة ترحيل ومراجعة.

## 6. ما يحتاج بيانات حساباتك وقت Staging/Production

لا تشارك الأسرار هنا؛ أضفها محليًا في `.env`:

- رابط MongoDB الخاص ببيئة الإنتاج أو Staging (Replica Set).
- Paymob Sandbox Secret/Public/HMAC وPayment Methods وWebhook URL عام HTTPS، ثم اعمل اختبارًا حقيقيًا بمبلغ Sandbox فقط. في Production لن يبدأ السيرفر بتكامل Paymob دون `PAYMOB_NOTIFICATION_URL`.
- SMTP Host/User/Password/From ورابط واجهة Frontend الحقيقي لتجربة التحقق واستعادة كلمة المرور.
- الدومين وCORS origins ورابط عودة الدفع HTTPS.
- WhatsApp يظل غير مفعّل حتى توفر حساب Meta Cloud API ورقم إرسال مخصص/متحقق والقوالب المعتمدة؛ لا تستخدم رقمك الشخصي لمجرد إكمال الاختبارات.
- Kashier يظل مغلقًا حتى عودة الخدمة وتوفر بيانات Sandbox.

نجاح `test:all` لا يغني عن Sandbox smoke tests أو فحص النشر والأمان ومراقبة الأخطاء.

## Marketplace test notes

- Unit tests تشمل fallback للأدوار القديمة، multi-role، وفحص توقيع أنواع الملفات المرفوعة.
- اختبارات التكامل تحتاج MongoDB replica set وقاعدة منفصلة ينتهي اسمها بـ `_test`، بالإضافة إلى تثبيت جميع dependencies باستخدام `npm ci`.
- اختبر migrations على نسخة staging أو قاعدة اختبار أولًا، وبالترتيب الموضح في `INSTALL-AR.md`.
- اختبر رفع الملفات باستخدام raw binary body كما هو موضح في `INSTALL-AR.md`؛ إرسال `multipart/form-data` غير مدعوم في endpoints الحالية.
