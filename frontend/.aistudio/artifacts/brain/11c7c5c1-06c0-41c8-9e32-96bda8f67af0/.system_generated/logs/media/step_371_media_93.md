# تعليمات استبدال مجلد Backend في MediBook

هذه الحزمة تحتوي مجلدًا واحدًا اسمه `backend` في جذر ملف ZIP. عند فك الضغط في مجلد `MediBook` سيصبح المسار النهائي `MediBook\backend` مباشرة، وليس `backend\backend`.

## 1. خذ نسخة احتياطية

1. أوقف السيرفر الحالي من Terminal باستخدام `Ctrl + C`.
2. ارجع إلى مجلد `E:\Users\Full-Stack\MediBook`.
3. أعد تسمية المجلد الحالي `backend` إلى `backend_backup`، أو انسخه بالكامل في مكان آمن.
4. احتفظ بملف `.env` الخاص بك من النسخة القديمة. لا ترفعه ولا ترسله في المحادثة.

## 2. فك الحزمة

فك ملف `MediBook-backend-complete.zip` داخل:

```text
E:\Users\Full-Stack\MediBook
```

تأكد أن الملفات أصبحت مثل:

```text
MediBook/
└── backend/
    ├── package.json
    ├── package-lock.json
    ├── index.js
    ├── src/
    ├── scripts/
    └── test/
```

## 3. أعد ملف البيئة

انسخ ملف `.env` القديم إلى مجلد `backend` الجديد. الحزمة لا تحتوي على `.env` حتى لا تستبدل مفاتيحك أو تكشفها.

راجع القيم التالية محليًا:

- `JWT_SECRET`: مفتاح عشوائي قوي، ولا تغيّره بلا داعٍ لأن تغييره يبطل الجلسات الحالية.
- `MONGODB_URI`: قاعدة التطوير الأساسية، مثل `MediBook`، وتعمل كـ Replica Set باسم `rs0`.
- `KASHIER_ENABLED=false`: اتركه كما هو حاليًا.
- مفاتيح WhatsApp فارغة: لا حاجة لإعدادها الآن.
- مفاتيح Paymob يمكن تركها فارغة إذا لم تكن ستجرب الدفع الإلكتروني حاليًا؛ الدفع النقدي والإشعارات داخل التطبيق يظلان قابلين للتشغيل.

إذا لم يكن عندك ملف `.env`، انسخ `.env.example` إلى `.env` وعدّل القيم اللازمة للتطوير المحلي.

## 4. تثبيت وتشغيل الفحوصات

افتح PowerShell داخل `MediBook\backend` ونفّذ:

```powershell
npm install
npm run validate:env
npm run check
npm test
npm run test:all
```

`npm run test:all` يشغّل فحص الصياغة والاختبارات الوحدوية واختبارات API على قاعدة اختبار منفصلة اسمها `MediBook_test` إذا كانت قاعدة `MONGODB_URI` اسمها `MediBook`.

**مهم جدًا:** MongoDB يجب أن تعمل كـ Replica Set. الاختبارات تحذف Collections الخاصة بقاعدة `_test` فقط؛ لا تجعل `TEST_MONGODB_URI` يشير إلى قاعدة التطوير أو الإنتاج.

## 5. بعد ظهور نجاح الاختبارات

```powershell
npm run dev
```

ثم اختبر:

- `GET http://localhost:3000/`
- `GET http://localhost:3000/health/ready`

## 6. اختبارات الخدمات الخارجية

- SMTP: بعد إضافة بياناته، شغّل `npm run smtp:verify`؛ هذا يتحقق من الاتصال والمصادقة فقط ولا يرسل رسالة. بعد ذلك اختبر رسالة حقيقية من Staging.
- Paymob: لا تستخدم مفاتيح Live في الاختبارات. جهّز Sandbox وWebhook عام قابل للوصول، ثم نفّذ عملية اختبار صغيرة من Staging.
- WhatsApp: يظل غير مفعل. لا تحتاج إلى رقمك الشخصي ولا إلى رقم جديد لإكمال تطوير واختبار الـ Backend محليًا.
- Kashier: يظل غير مفعل حتى تصبح الخدمة متاحة وتُجرى تجربة Sandbox كاملة.

لا تشغّل `npm run db:indexes` على قاعدة بيانات الإنتاج قبل Backup ومراجعة التكرارات وخطة الفهارس.

## Marketplace additions (doctor applications, waitlist, messaging)

بعد تثبيت الحزم وإنشاء نسخة احتياطية من قاعدة البيانات، شغّل migrations بالترتيب التالي على قاعدة البيانات المقصودة:

```bash
npm run db:migrate:roles
npm run db:migrate:notification-dedupe
npm run db:indexes
```

- `db:migrate:roles` يضيف `roles` للمستخدمين القدامى اعتمادًا على `role` الحالي، ولا يغيّر قيمة `role` القديمة.
- `db:migrate:notification-dedupe` يستبدل فهرس الإشعارات القديم بفهرس جزئي يسمح بإشعارات لا ترتبط بموعد، ويضيف `dedupeKey`. خذ Backup قبل تشغيله.
- `db:indexes` ينشئ فهارس الموديلات الجديدة، ومنها فهرس `2dsphere` للبحث الجغرافي.

### رفع ملفات الطبيب

رفع الملفات في هذه النسخة يستخدم **raw binary request body** وليس `multipart/form-data`:

- صورة الملف الشخصي: `POST /api/doctor/profile-image` مع `Content-Type: image/jpeg` أو `image/png`، وحجم أقصى 5MB.
- مستند التحقق: `POST /api/doctor/verification-documents?documentType=medical_license&filename=license.pdf` مع `Content-Type: application/pdf` أو صورة JPEG/PNG، وحجم أقصى 10MB.
- الملفات الخاصة تُحفظ تحت `storage/private` ولا تُعرض عبر static hosting. صور الملف الشخصي فقط تحت `storage/public/doctor-profiles`.
- لا ترفع مجلد `storage` إلى Git. في الإنتاج استخدم قرصًا دائمًا ومقيد الصلاحيات، أو استبدل مزود التخزين المحلي بمزود تخزين خاص دائم.

### Marketplace endpoints

- `POST /api/doctor-applications`, `GET /api/doctor-applications/me`
- `GET /api/admin/doctor-applications`, `PATCH /api/admin/doctor-applications/:id`, `GET /api/admin/specialties`
- `POST /api/doctor/profile-image`, `POST /api/doctor/verification-documents`, `GET /api/doctor/verification-documents`
- `GET /api/admin/doctors/:doctorId/documents`, `GET /api/admin/doctors/:doctorId/documents/:documentId`, `PATCH /api/admin/doctors/:doctorId/documents/:documentId`
- `GET /api/doctors` يدعم `governorate`, `city`, `area`, `minFee`, `maxFee`, `minRating`, `sort`, و`lat`, `lng`, `maxDistanceKm`.
- `POST /api/waitlist`, `GET /api/waitlist/me`, `DELETE /api/waitlist/:id`, `POST /api/waitlist/:id/claim`
- `POST /api/conversations`, `GET /api/conversations`, `GET/POST /api/conversations/:id/messages`, `PATCH /api/conversations/:id/read`
- `GET /api/admin/analytics/overview`, `GET /api/admin/analytics/doctors`, `GET /api/admin/doctors/:doctorId/reviews`

الـ waitlist offer صالح 15 دقيقة، لكنه ليس حجزًا مؤكدًا. Claim ينشئ appointment hold عبر `appointmentBookingService` ثم يستكمل المستخدم مسار الدفع المعتاد.
