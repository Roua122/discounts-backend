# توثيق واجهات برمجة التطبيقات — FEAT-001 (المصادقة، الأدوار، وإعداد الملفات التعريفية)
## DISCOUNTS Platform — Backend API Documentation (v1.1 — Live on Render)

**الميزة:** `FEAT-001` — Auth, Roles & Profile Setup (`P0 / MVP`)  
**المرجع:** `FEAT-001 / SRS / v1.2` + مطابقة بروتوتايب الواجهات التفاعلي  
**الرابط الأساسي الحي (Live Base URL — Render):** `https://discounts-backend.onrender.com/api/v1`  
**الرابط المحلي (Local Base URL):** `http://localhost:3000/api/v1`  
**فرع الكود على GitHub:** `https://github.com/Roua122/discounts-backend/tree/backend/feat-001`  
**تنسيق البيانات:** `application/json` (ما عدا رفع الصور `multipart/form-data`)

> **ملاحظة حول الاستضافة المجانية (Render Free Tier):** عند خمول السيرفر لأكثر من 15 دقيقة، قد يستغرق أول طلب فقط حوالي 30–50 ثانية لإيقاظ السيرفر، ثم تصبح جميع الطلبات التالية فورية (~300ms).  
> **ملاحظة بيئة التجربة (`staging`):** حقل `devVerification.token` مفعّل حالياً في استجابة طلب البريد لتسهيل تجربة فريق الفرونت إند وPostman قبل ربط SMTP، وحساب الأدمن الافتراضي هو `admin@discounts.ye`.

---

## 1. القواعد العامة للاستجابات والأخطاء

### 1.1 شكل الاستجابة الناجحة (Success Envelope)
```json
{
  "success": true,
  "data": {},
  "message": "رسالة توضيحية اختيارية باللغة العربية"
}
```

### 1.2 شكل الاستجابة للقوائم المقسمة لصفحات (Paginated Response)
```json
{
  "success": true,
  "data": {
    "items": [],
    "meta": {
      "total": 42,
      "page": 1,
      "limit": 20,
      "totalPages": 3
    }
  }
}
```

### 1.3 شكل الاستجابة عند الخطأ (Error Envelope)
```json
{
  "success": false,
  "error": {
    "code": "ROLE_MISMATCH",
    "message": "الدور المختار لا يطابق الدور المسجل لهذا الحساب؛ يرجى اختيار دورك الصحيح",
    "details": null
  },
  "timestamp": "2026-12-13T14:30:00.000Z",
  "path": "/api/v1/auth/email/verify"
}
```

### 1.4 المصادقة والترويسات (Headers)
- للواجهات المحمية يجب إرسال الترويسة:
  ```http
  Authorization: Bearer <accessToken>
  ```
- جميع الطلبات المقيدة بالسرعة (`Rate Limiting`) تعيد `429 Too Many Requests` بالرمز `RATE_LIMIT_EXCEEDED` عند التجاوز.

### 1.5 القيم المرجعية للحالات والأدوار (Enums)
- **أدوار المستخدم (`RoleCode`):** `CONSUMER` | `MERCHANT` | `ADMIN`
- **حالة الحساب الشخصي (`UserStatus`):** `ACTIVE` | `SUSPENDED`
- **حالة الملف التجاري (`MerchantProfileStatus`):** `NONE` (عند عدم وجود ملف) | `DRAFT` | `PENDING` | `APPROVED` | `REJECTED` | `SUSPENDED`
- **حالة طلب المراجعة (`MerchantSubmissionStatus`):** `DRAFT` | `PENDING` | `APPROVED` | `REJECTED`
- **قرارات الإدارة (`MerchantReviewDecision`):** `APPROVE` | `REJECT` | `APPROVE_EDIT` | `REJECT_EDIT` | `SUSPEND` | `REACTIVATE`
- **الخطوة التالية للفرونت إند بعد المصادقة (`nextStep`):**
  - `COMPLETE_PERSONAL_PROFILE`: مستهلك جديد (يمكنه تعبئة الاسم/الصورة أو التخطي للرئيسية).
  - `SETUP_MERCHANT_PROFILE`: تاجر جديد أو لم يكمل إرسال ملفه التجاري (إلزامي).
  - `ADMIN_DASHBOARD`: مسؤول نظام (`ADMIN`).
  - `HOME`: مستخدم قائم مكتمل الإعداد.

---

## 2. واجهات المصادقة والجلسات (Auth & Sessions)

### 2.1 طلب رابط تحقق بالبريد الإلكتروني (مستهلك / تاجر)
- **Endpoint:** `POST /api/v1/auth/email/request`
- **المصادقة:** عام (Public) — Rate Limit: `5 طلبات / دقيقة`
- **Headers:** `Content-Type: application/json`
- **Request Body:**
```json
{
  "email": "user@example.com",
  "role": "CONSUMER"
}
```
  - `email` (string, إجباري): بريد إلكتروني صالح.
  - `role` (enum, إجباري): `CONSUMER` أو `MERCHANT` فقط (يُرفض `ADMIN` قطعياً).
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "message": "تم إرسال رابط التحقق إلى بريدك الإلكتروني",
    "expiresInMinutes": 15,
    "devVerification": {
      "token": "abc123_dev_only_token",
      "verificationUrl": "https://discounts-admin-lilac.vercel.app/app/auth?token=abc123_dev_only_token"
    }
  }
}
```
> **ملاحظة لبيئة التطوير:** حقل `devVerification` يظهر فقط عندما `NODE_ENV !== 'production'` و`EXPOSE_DEV_AUTH_TOKEN=true` لتسهيل اختبار Postman والفرونت إند قبل ربط SMTP.
- **الأخطاء المحتملة:**
  - `400 VALIDATION_ERROR`: الدور غير صالح أو حقل ناقص.
  - `400 INVALID_EMAIL`: صيغة البريد غير صحيحة.
  - `429 RATE_LIMIT_EXCEEDED`: تجاوز عدد المحاولات المسموح.

---

### 2.2 طلب رابط تحقق للوحة الإدارة (Admin Login)
- **Endpoint:** `POST /api/v1/auth/admin/email/request`
- **المصادقة:** عام (للحسابات الإدارية المسجلة مسبقاً فقط — لا ينشئ حسابات جديدة مطلقاً) — Rate Limit: `5 طلبات / دقيقة`
- **Request Body:**
```json
{
  "email": "admin@discounts.ye"
}
```
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "message": "تم إرسال رابط التحقق إلى بريدك الإلكتروني",
    "expiresInMinutes": 15,
    "devVerification": {
      "token": "admin_dev_token...",
      "verificationUrl": "https://discounts-admin-lilac.vercel.app/app/auth?token=admin_dev_token..."
    }
  }
}
```
- **الأخطاء المحتملة:**
  - `400 INVALID_EMAIL`
  - `429 RATE_LIMIT_EXCEEDED`

---

### 2.3 التحقق من رابط البريد وإصدار الجلسة (Verify Magic Link)
- **Endpoint:** `POST /api/v1/auth/email/verify`
- **المصادقة:** عام (Public) — Rate Limit: `10 طلبات / دقيقة`
- **Request Body:**
```json
{
  "token": "abc123_dev_only_token"
}
```
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "تمت المصادقة بنجاح",
  "data": {
    "tokens": {
      "accessToken": "eyJhbGciOiJIUzI1NiIs...",
      "refreshToken": "opaque_refresh_token...",
      "tokenType": "Bearer",
      "expiresInSeconds": 900,
      "sessionId": "8f2a1f4a-1234-4567-89ab-cdef01234567"
    },
    "isNewUser": true,
    "nextStep": "COMPLETE_PERSONAL_PROFILE",
    "user": {
      "id": "5b1c2d3e-1111-4222-8333-444444444444",
      "email": "user@example.com",
      "status": "ACTIVE",
      "selectedRole": "CONSUMER",
      "roles": ["CONSUMER"],
      "personalProfile": {
        "fullName": null,
        "avatarAssetId": null
      },
      "merchantProfileStatus": "NONE"
    }
  }
}
```
- **الأخطاء المحتملة:**
  - `400 INVALID_OR_EXPIRED_TOKEN`: الرابط غير صالح أو منتهي الصلاحية أو استُخدم سابقاً (أحادي الاستخدام).
  - `403 ROLE_MISMATCH`: المستخدم مسجل مسبقاً بدور مختلف عن الدور الذي اختاره قبل المصادقة (`AC-05`).
  - `403 ACCOUNT_SUSPENDED`: الحساب الشخصي معلق.
  - `403 FORBIDDEN_ROLE`: محاولة إنشاء حساب إداري غير مخولة.

---

### 2.4 المصادقة عبر Google (Sign Up / Login)
- **Endpoint:** `POST /api/v1/auth/google`
- **المصادقة:** عام (Public) — Rate Limit: `10 طلبات / دقيقة`
- **Request Body:**
```json
{
  "idToken": "eyJhbGciOiJSUzI1NiIsImtpZCI6...",
  "role": "CONSUMER"
}
```
- **Success Response (`200 OK`):** نفس هيكل استجابة `POST /api/v1/auth/email/verify`.
- **الأخطاء المحتملة:**
  - `401 INVALID_GOOGLE_TOKEN`: رمز Google غير صالح أو منتهي.
  - `401 GOOGLE_EMAIL_NOT_VERIFIED`: بريد Google غير موثق.
  - `403 ROLE_MISMATCH`: الدور المختار لا يطابق الدور المسجل للحساب.
  - `403 ACCOUNT_SUSPENDED`: الحساب معلق.
  - `409 ACCOUNT_LINK_REQUIRED`: يوجد حساب بريد قائم بنفس البريد؛ يجب الدخول بالبريد أولاً ثم الربط عبر `POST /auth/google/link` (`FR-AUTH-09`).
  - `503 GOOGLE_AUTH_NOT_CONFIGURED`: `GOOGLE_CLIENT_IDS` غير مضبوط في بيئة الخادم.

---

### 2.5 ربط حساب Google بحساب قائم بعد إثبات الملكية
- **Endpoint:** `POST /api/v1/auth/google/link`
- **المصادقة:** `Bearer Token` (أي مستخدم نشط)
- **Request Body:**
```json
{
  "idToken": "eyJhbGciOiJSUzI1NiIsImtpZCI6..."
}
```
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "تم ربط حساب Google بنجاح",
  "data": {
    "linked": true,
    "provider": "GOOGLE",
    "email": "user@example.com"
  }
}
```
- **الأخطاء المحتملة:**
  - `400 GOOGLE_EMAIL_MISMATCH`: بريد Google لا يطابق بريد الحساب الحالي.
  - `401 INVALID_GOOGLE_TOKEN`
  - `409 GOOGLE_IDENTITY_ALREADY_LINKED`: هوية Google مرتبطة بحساب آخر.

---

### 2.6 تجديد رمز الدخول (Refresh Token Rotation)
- **Endpoint:** `POST /api/v1/auth/refresh`
- **المصادقة:** عام (Public) — Rate Limit: `20 طلباً / دقيقة`
- **Request Body:**
```json
{
  "refreshToken": "opaque_refresh_token..."
}
```
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "تم تجديد الجلسة بنجاح",
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIs...",
    "refreshToken": "new_rotated_opaque_refresh_token...",
    "tokenType": "Bearer",
    "expiresInSeconds": 900,
    "sessionId": "8f2a1f4a-1234-4567-89ab-cdef01234567"
  }
}
```
- **الأخطاء المحتملة:**
  - `401 INVALID_REFRESH_TOKEN`: رمز التحديث غير موجود.
  - `401 REFRESH_TOKEN_REUSED`: تم إعادة استخدام رمز مستهلك (يتم إبطال الجلسة فوراً لحماية الحساب).
  - `401 SESSION_REVOKED_OR_EXPIRED`: الجلسة منتهية أو مبطلة.
  - `403 ACCOUNT_SUSPENDED`: الحساب معلق.

---

### 2.7 تسجيل الخروج (Logout)
- **Endpoint:** `POST /api/v1/auth/logout`
- **المصادقة:** `Bearer Token`
- **Request Body:** لا يوجد.
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "تم تسجيل الخروج بنجاح",
  "data": {
    "loggedOut": true
  }
}
```
- **الأخطاء المحتملة:** `401 MISSING_ACCESS_TOKEN`, `401 INVALID_ACCESS_TOKEN`, `401 SESSION_REVOKED_OR_EXPIRED`.

---

### 2.8 جلب بيانات الحساب والصلاحيات الحالية (Get Current User & Capabilities)
- **Endpoint:** `GET /api/v1/auth/me`
- **المصادقة:** `Bearer Token`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "user": {
      "id": "5b1c2d3e-1111-4222-8333-444444444444",
      "email": "merchant@example.com",
      "status": "ACTIVE",
      "emailVerifiedAt": "2026-12-13T14:00:00.000Z",
      "roles": ["CONSUMER", "MERCHANT"],
      "selectedRole": "MERCHANT",
      "linkedProviders": ["EMAIL"],
      "createdAt": "2026-12-13T14:00:00.000Z"
    },
    "personalProfile": {
      "fullName": "أحمد محمد",
      "avatarAssetId": null,
      "avatarUrl": null,
      "governorateId": "22222222-2222-4222-8222-222222222222",
      "governorate": { "id": "22222222-2222-4222-8222-222222222222", "nameAr": "أمانة العاصمة (صنعاء)" },
      "districtId": "33333333-3333-4333-8333-333333333333",
      "district": { "id": "33333333-3333-4333-8333-333333333333", "nameAr": "السبعين", "governorateId": "22222222-2222-4222-8222-222222222222" }
    },
    "merchantProfile": {
      "id": "9a8b7c6d-1111-4222-8333-444444444444",
      "status": "PENDING",
      "businessName": null,
      "hasPendingSubmission": true,
      "latestDecision": null,
      "latestDecisionReason": null
    },
    "capabilities": {
      "canUseConsumerFeatures": true,
      "canRegisterAsMerchant": false,
      "canManageMerchantProfile": true,
      "canCreateOffers": false,
      "canAccessAdminPanel": false
    }
  }
}
```
- **الأخطاء المحتملة:** `401 UNAUTHORIZED`, `401 SESSION_REVOKED_OR_EXPIRED`, `403 ACCOUNT_SUSPENDED`.

---

## 3. واجهات الملف الشخصي (Personal Profile)

### 3.1 عرض الملف الشخصي الخاص
- **Endpoint:** `GET /api/v1/profile`
- **المصادقة:** `Bearer Token` (خاص بصاحب الحساب فقط)
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "userId": "5b1c2d3e-1111-4222-8333-444444444444",
    "email": "user@example.com",
    "status": "ACTIVE",
    "fullName": "خالد علي",
    "avatarAssetId": "11111111-2222-4333-8444-555555555555",
    "avatarUrl": "/api/v1/media/11111111-2222-4333-8444-555555555555/file",
    "governorateId": "22222222-2222-4222-8222-222222222222",
    "governorate": { "id": "22222222-2222-4222-8222-222222222222", "nameAr": "أمانة العاصمة (صنعاء)" },
    "districtId": "33333333-3333-4333-8333-333333333333",
    "district": { "id": "33333333-3333-4333-8333-333333333333", "nameAr": "السبعين", "governorateId": "22222222-2222-4222-8222-222222222222" },
    "updatedAt": "2026-12-13T14:15:00.000Z"
  }
}
```

### 3.2 تعديل الملف الشخصي مباشرةً (حفظ فوري دون مراجعة إدارية)
- **Endpoint:** `PATCH /api/v1/profile`
- **المصادقة:** `Bearer Token`
- **Request Body:**
```json
{
  "fullName": "خالد علي محمد",
  "avatarAssetId": "11111111-2222-4333-8444-555555555555",
  "governorateId": "22222222-2222-4222-8222-222222222222",
  "districtId": "33333333-3333-4333-8333-333333333333"
}
```
  - جميع الحقول اختيارية ويمكن إرسال `null` لمسح القيمة. عند تغيير المحافظة دون إرسال مديرية يتم تصفير `districtId` تلقائياً (`FR-MD-02`).
- **Success Response (`200 OK`):** يعيد نفس هيكل `GET /api/v1/profile` مع رسالة `"تم تحديث الملف الشخصي بنجاح"`.
- **الأخطاء المحتملة:**
  - `400 INVALID_FULL_NAME`: إرسال نص فارغ/مسافات فقط للاسم.
  - `400 INVALID_MEDIA_ASSET`: معرّف الصورة غير موجود.
  - `400 DISTRICT_GOVERNORATE_MISMATCH` / `400 GOVERNORATE_REQUIRED_FOR_DISTRICT`: عدم تطابق المديرية مع المحافظة.
  - `403 MEDIA_ASSET_FORBIDDEN`: محاولة استخدام صورة مملوكة لمستخدم آخر.

---

## 4. واجهات البيانات المرجعية (Reference Data — Public)

### 4.1 جلب تصنيفات الأنشطة المفعلة
- **Endpoint:** `GET /api/v1/reference/categories`
- **المصادقة:** عام (Public)
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "c1111111-1111-4111-8111-111111111111",
      "nameAr": "مطاعم وكافيهات",
      "isActive": true,
      "createdAt": "2026-12-13T12:00:00.000Z",
      "updatedAt": "2026-12-13T12:00:00.000Z"
    }
  ]
}
```

### 4.2 جلب المحافظات المفعلة
- **Endpoint:** `GET /api/v1/reference/governorates`
- **المصادقة:** عام (Public)
- **Success Response (`200 OK`):** قائمة المحافظات (`id`, `nameAr`, `isActive`).

### 4.3 جلب المديريات التابعة لمحافظة محددة
- **Endpoint:** `GET /api/v1/reference/governorates/:governorateId/districts`
- **المصادقة:** عام (Public)
- **Path Params:** `governorateId` (UUID v4)
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "d1111111-1111-4111-8111-111111111111",
      "governorateId": "g1111111-1111-4111-8111-111111111111",
      "nameAr": "السبعين",
      "isActive": true
    }
  ]
}
```
- **الأخطاء المحتملة:** `400 VALIDATION_ERROR` (UUID غير صالح), `404 GOVERNORATE_NOT_FOUND`.

---

## 5. واجهات الوسائط والصور (Media)

### 5.1 رفع صورة (صورة شخصية أو صورة النشاط التجاري)
- **Endpoint:** `POST /api/v1/media/upload`
- **المصادقة:** `Bearer Token`
- **Headers:** `Content-Type: multipart/form-data`
- **Form Data:** حقل `file` (الصيغ المقبولة: `image/jpeg`, `image/png`, `image/webp` — الحد الأقصى الافتراضي: `5MB`).
- **Success Response (`201 Created`):**
```json
{
  "success": true,
  "message": "تم رفع الصورة بنجاح",
  "data": {
    "id": "m1111111-1111-4111-8111-111111111111",
    "mimeType": "image/jpeg",
    "sizeBytes": 184320,
    "url": "/api/v1/media/m1111111-1111-4111-8111-111111111111/file",
    "createdAt": "2026-12-13T14:25:00.000Z"
  }
}
```
- **الأخطاء المحتملة:**
  - `400 FILE_REQUIRED`: لم يتم إرفاق ملف.
  - `400 UNSUPPORTED_IMAGE_TYPE`: صيغة غير مدعومة أو ملف مزيف (يتم فحص Magic Bytes).
  - `413 FILE_TOO_LARGE`: تجاوز الحجم الأقصى المسموح.

### 5.2 عرض/تحميل الصورة المخزنة
- **Endpoint:** `GET /api/v1/media/:id/file`
- **المصادقة:** عام (Public)
- **Success Response (`200 OK`):** Binary image stream مع `Content-Type` مطابق.
- **الأخطاء المحتملة:** `404 MEDIA_NOT_FOUND`, `404 MEDIA_FILE_MISSING`.

---

## 6. واجهات الملف التجاري والتاجر (Merchant Profile & Submissions)

### 6.1 التسجيل كتاجر من حساب مستهلك (أو تهيئة الملف التجاري)
- **Endpoint:** `POST /api/v1/merchant/register`
- **المصادقة:** `Bearer Token` (`CONSUMER` أو `MERCHANT`)
- **الوصف:** يضيف دور `MERCHANT` لنفس الحساب دون إنشاء حساب ثانٍ، وينشئ ملفاً تجارياً واحداً بحالة `DRAFT` (آمن ضد التكرار والطلبات المتزامنة `AC-15`). إذا وجد ملف سابق يعيد بياناته وحالته الحالية.
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "تم تفعيل مسار التسجيل كتاجر بنجاح، يمكنك الآن إكمال ملفك التجاري",
  "data": {
    "created": true,
    "exists": true,
    "status": "DRAFT",
    "merchantProfile": {
      "id": "9a8b7c6d-1111-4222-8333-444444444444",
      "status": "DRAFT",
      "businessName": null
    },
    "latestSubmission": null,
    "latestReview": null,
    "hasPendingSubmission": false,
    "canCreateOffers": false
  }
}
```

### 6.2 جلب الملف التجاري الخاص وحالة المراجعة وسبب الرفض
- **Endpoint:** `GET /api/v1/merchant/profile`
- **المصادقة:** `Bearer Token`
- **Success Response (`200 OK`):** يعيد `merchantProfile` (النسخة المعتمدة)، و`latestSubmission` (آخر مسودة/طلب مراجعة)، و`latestReview` (آخر قرار إداري مع `reason` عند الرفض أو التعليق)، و`canCreateOffers`.

### 6.3 حفظ مسودة للملف التجاري (Draft)
- **Endpoint:** `PUT /api/v1/merchant/submission/draft`
- **المصادقة:** `Bearer Token` (للمستخدم الذي لديه دور `MERCHANT`)
- **Request Body:** جميع الحقول اختيارية:
```json
{
  "businessName": "مطعم الأصالة اليمنية",
  "businessCategoryId": "c1111111-1111-4111-8111-111111111111",
  "governorateId": "g1111111-1111-4111-8111-111111111111",
  "districtId": "d1111111-1111-4111-8111-111111111111",
  "detailedAddress": "شارع حدة - جولة المصباحي",
  "contactPhone": "+967777123456",
  "whatsappPhone": "+967777123456",
  "businessImageAssetId": null,
  "websiteUrl": "https://alasalah.ye"
}
```
- **Success Response (`200 OK`):** يعيد `submissionId`, `versionNo`, `status: "DRAFT"`, `merchantProfileStatus`.
- **الأخطاء المحتملة:** `400 DISTRICT_GOVERNORATE_MISMATCH`, `403 MERCHANT_ROLE_REQUIRED`, `403 MERCHANT_PROFILE_SUSPENDED`, `409 SUBMISSION_ALREADY_PENDING`.

### 6.4 إرسال الملف التجاري (أو التعديل / إعادة التقديم بعد الرفض) للمراجعة الإدارية
- **Endpoint:** `POST /api/v1/merchant/submission/submit`
- **المصادقة:** `Bearer Token` (دور `MERCHANT`)
- **Request Body:**
```json
{
  "businessName": "مطعم الأصالة اليمنية",
  "businessCategoryId": "c1111111-1111-4111-8111-111111111111",
  "governorateId": "g1111111-1111-4111-8111-111111111111",
  "districtId": "d1111111-1111-4111-8111-111111111111",
  "detailedAddress": "شارع حدة - جولة المصباحي",
  "contactPhone": "+967777123456",
  "whatsappPhone": "+967777123456",
  "businessImageAssetId": "m1111111-1111-4111-8111-111111111111",
  "websiteUrl": "https://alasalah.ye"
}
```
  - **الحقول الإجبارية:** `businessName`, `businessCategoryId`, `governorateId`, `districtId`, `detailedAddress`, `contactPhone`.
  - **الحقول الاختيارية:** `whatsappPhone`, `businessImageAssetId`, `websiteUrl`.
- **السلوك التفصيلي:**
  - إذا كان الملف `DRAFT` أو `REJECTED`: يتحول إلى `PENDING` وتبقى صلاحيات المستهلك متاحة (`AC-08`, `AC-13`).
  - إذا كان الملف `APPROVED`: تبقى البيانات المعتمدة كما هي دون تغيير، ويُنشأ `MerchantSubmission` جديد بحالة `PENDING` بانتظار موافقة الإدارة (`FR-PRF-07`, `AC-11`).
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "تم إرسال الملف التجاري للمراجعة الإدارية بنجاح",
  "data": {
    "submissionId": "s1111111-1111-4111-8111-111111111111",
    "versionNo": 1,
    "submissionStatus": "PENDING",
    "merchantProfileStatus": "PENDING",
    "submittedAt": "2026-12-13T14:30:00.000Z",
    "isEditRequestOnApprovedProfile": false
  }
}
```
- **الأخطاء المحتملة:**
  - `400 VALIDATION_ERROR`: نقص حقل إجباري أو صيغة هاتف/رابط غير صالحة.
  - `400 INVALID_BUSINESS_CATEGORY` / `400 INVALID_GOVERNORATE` / `400 INVALID_DISTRICT`
  - `400 DISTRICT_GOVERNORATE_MISMATCH`: المديرية لا تتبع المحافظة المختارة (`AC-12`).
  - `403 MEDIA_ASSET_FORBIDDEN`: الصورة مملوكة لمستخدم آخر.
  - `403 MERCHANT_PROFILE_SUSPENDED`: الملف التجاري معلق.
  - `409 SUBMISSION_ALREADY_PENDING`: يوجد طلب قيد المراجعة بالفعل.

### 6.5 التحقق من الصلاحية التجارية (`UC-11` / `FR-ROLE-06`)
- **Endpoint:** `GET /api/v1/merchant/commercial-access`
- **المصادقة:** `Bearer Token` + يتطلب حساب `ACTIVE` وملف تجاري `APPROVED`.
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "eligible": true,
    "merchantProfileId": "9a8b7c6d-1111-4222-8333-444444444444",
    "merchantProfileStatus": "APPROVED"
  }
}
```
- **الأخطاء المحتملة:** `403 MERCHANT_NOT_APPROVED` (إذا كان الملف `DRAFT`/`PENDING`/`REJECTED`/`SUSPENDED` أو غير موجود — `AC-09`).

---

## 7. واجهات لوحة الإدارة والمراجعة وسجل التدقيق (Admin Dashboard)

> **جميع الواجهات التالية تتطلب `Bearer Token` لحساب يحمل دور `ADMIN`. أي مستخدم غير مخول يحصل على `403 FORBIDDEN_ROLE` (`AC-14`).**

### 7.0 إحصائيات طابور مراجعة التجار (KPIs Dashboard)
- **Endpoint:** `GET /api/v1/admin/merchants/stats`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "pending": 4,
    "pendingEdits": 2,
    "approved": 15,
    "rejected": 3,
    "suspended": 1,
    "total": 25
  }
}
```

### 7.1 عرض قائمة ملفات التجار (مع التصفية والبحث)
- **Endpoint:** `GET /api/v1/admin/merchants`
- **Query Params:**
  - `page` (default `1`), `limit` (default `20`, max `100`)
  - `status` (اختياري): `DRAFT | PENDING | APPROVED | REJECTED | SUSPENDED`
  - `hasPendingSubmission` (اختياري): `true | false` (مفيد لعرض طلبات التعديل للمتاجر المعتمدة)
  - `governorateId` (اختياري): UUID المحافظة
  - `businessCategoryId` (اختياري): UUID تصنيف النشاط
  - `search` (اختياري): بحث باسم النشاط أو اسم المالك أو البريد الإلكتروني أو رقم الهاتف.
- **Success Response (`200 OK`):** استجابة Paginated تحتوي على تفاصيل كل ملف وآخر submission وبيانات المالك.

### 7.2 عرض تفاصيل ملف تجاري (بما في ذلك جميع الإصدارات وسجل القرارات)
- **Endpoint:** `GET /api/v1/admin/merchants/:merchantProfileId`
- **Success Response (`200 OK`):** يعيد `approvedSnapshot`, `owner`, `submissions[]`, `reviews[]`.
- **الأخطاء المحتملة:** `404 MERCHANT_PROFILE_NOT_FOUND`.

### 7.3 اعتماد الملف التجاري (أو اعتماد تعديل قيد المراجعة)
- **Endpoint:** `POST /api/v1/admin/merchants/:merchantProfileId/approve`
- **Request Body:**
```json
{
  "reason": "تم التحقق من كافة البيانات"
}
```
  - `reason` اختياري.
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "message": "تم اعتماد الملف التجاري بنجاح",
  "data": {
    "merchantProfileId": "9a8b7c6d-1111-4222-8333-444444444444",
    "submissionId": "s1111111-1111-4111-8111-111111111111",
    "previousStatus": "PENDING",
    "newStatus": "APPROVED",
    "reviewId": "r1111111-1111-4111-8111-111111111111",
    "decidedAt": "2026-12-13T15:00:00.000Z"
  }
}
```
- **الأخطاء المحتملة:** `404 MERCHANT_PROFILE_NOT_FOUND`, `409 NO_PENDING_SUBMISSION`, `409 INVALID_STATUS_TRANSITION`.

### 7.4 رفض الملف التجاري (مع سبب إلزامي دون تعليق الحساب الشخصي)
- **Endpoint:** `POST /api/v1/admin/merchants/:merchantProfileId/reject`
- **Request Body:**
```json
{
  "reason": "رقم التواصل غير مكتمل والعنوان غير واضح"
}
```
  - `reason` إجباري (3 إلى 500 حرف).
- **Success Response (`200 OK`):** يعيد `previousStatus`, `newStatus` (`REJECTED` للطلب الأولي، أو يبقى `APPROVED` إذا كان رفضاً لطلب تعديل!), `reason`, `reviewId`.
- **الأخطاء المحتملة:** `400 VALIDATION_ERROR` / `400 REJECTION_REASON_REQUIRED`, `409 NO_PENDING_SUBMISSION`.

### 7.5 تعليق الصلاحيات التجارية لملف معتمد
- **Endpoint:** `POST /api/v1/admin/merchants/:merchantProfileId/suspend`
- **Request Body:**
```json
{
  "reason": "تكرار نشر معلومات غير مطابقة للشروط"
}
```
  - `reason` إجباري. يحوّل `MerchantProfile` من `APPROVED` إلى `SUSPENDED` مع إبقاء الحساب الشخصي `ACTIVE`.
- **الأخطاء المحتملة:** `400 VALIDATION_ERROR`, `409 INVALID_STATUS_TRANSITION` (إذا لم يكن `APPROVED`).

### 7.6 إعادة تفعيل ملف تجاري معلق
- **Endpoint:** `POST /api/v1/admin/merchants/:merchantProfileId/reactivate`
- **Request Body:**
```json
{
  "reason": "تم استيفاء الملاحظات المطلوبة"
}
```
  - يحوّل `MerchantProfile` من `SUSPENDED` إلى `APPROVED`.
- **الأخطاء المحتملة:** `409 INVALID_STATUS_TRANSITION` (إذا لم يكن `SUSPENDED`).

### 7.7 عرض سجل القرارات الإدارية (Audit Log)
- **Endpoint:** `GET /api/v1/admin/reviews`
- **Query Params:** `page`, `limit`, `merchantProfileId`, `reviewerUserId`, `decision` (`APPROVE | REJECT | APPROVE_EDIT | REJECT_EDIT | SUSPEND | REACTIVATE`).
- **Success Response (`200 OK`):** استجابة Paginated بسجل القرارات المحمي (هوية المسؤول، الملف، القرار، الحالة السابقة والجديدة، الوقت، السبب).

### 7.7.1 عرض قائمة حسابات الإدارة المخوّلة (`FR-ADM-04`)
- **Endpoint:** `GET /api/v1/admin/users`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "userId": "00000000-0000-4000-8000-000000000001",
      "email": "admin@discounts.ye",
      "status": "ACTIVE",
      "fullName": "مدير النظام",
      "roles": ["ADMIN"],
      "permissions": ["profile.read", "admin.merchants.review", "admin.users.manage"],
      "createdAt": "2026-12-13T12:00:00.000Z"
    }
  ]
}
```

### 7.8 تعيين/إنشاء مسؤول نظام جديد (مسار داخلي مخول — `FR-ADM-04`)
- **Endpoint:** `POST /api/v1/admin/users`
- **Request Body:**
```json
{
  "email": "moderator@discounts.ye",
  "fullName": "مشرف المراجعة"
}
```
- **Success Response (`201 Created`):** يعيد بيانات الحساب والأدوار الممنوحة.

### 7.9 تعليق أو تفعيل حساب شخصي لمستخدم
- **Endpoint:** `PATCH /api/v1/admin/users/:userId/status`
- **Request Body:**
```json
{
  "status": "SUSPENDED"
}
```
  - عند التعليق (`SUSPENDED`) يتم فوراً إبطال جميع جلسات المستخدم النشطة ورموز التحديث الخاصة به (`NFR-05`).
- **الأخطاء المحتملة:** `400 CANNOT_SUSPEND_SELF`, `404 USER_NOT_FOUND`.

---

## 8. واجهات إدارة البيانات المرجعية (Admin Reference Data CRUD)

> جميع الواجهات التالية تتطلب `Authorization: Bearer <adminAccessToken>` ودور `ADMIN` وصلاحية `admin.reference.manage`.  
> الأخطاء المشتركة لجميع واجهات هذا القسم: `401 MISSING_ACCESS_TOKEN`، `403 FORBIDDEN_ROLE`، `403 FORBIDDEN_PERMISSION`.

### 8.1 عرض جميع التصنيفات (المفعلة والمعطلة)
- **Endpoint:** `GET /api/v1/admin/reference/categories`
- **Success Response (`200 OK`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "11111111-1111-4111-8111-111111111111",
      "nameAr": "مطاعم وكافيهات",
      "isActive": true,
      "createdAt": "2026-12-13T12:00:00.000Z",
      "updatedAt": "2026-12-13T12:00:00.000Z"
    }
  ]
}
```

### 8.2 إضافة تصنيف جديد
- **Endpoint:** `POST /api/v1/admin/reference/categories`
- **Request Body:** `{ "nameAr": "مكتبات وقرطاسية" }` (`nameAr`: نص إجباري بحد أقصى 120 حرفاً)
- **Success Response (`201 Created`):**
```json
{
  "success": true,
  "message": "تم إضافة التصنيف بنجاح",
  "data": {
    "id": "c2222222-2222-4222-8222-222222222222",
    "nameAr": "مكتبات وقرطاسية",
    "isActive": true
  }
}
```
- **الأخطاء المحتملة:** `400 VALIDATION_ERROR`، `409 RESOURCE_CONFLICT` (اسم التصنيف موجود مسبقاً).

### 8.3 تعديل أو تعطيل تصنيف
- **Endpoint:** `PATCH /api/v1/admin/reference/categories/:id`
- **Request Body:** `{ "nameAr": "مطاعم وكافيهات وحلويات", "isActive": true }` (كلا الحقلين اختياري)
- **Success Response (`200 OK`):** يعيد كائن التصنيف المحدّث مع رسالة `"تم تحديث التصنيف بنجاح"`.
- **الأخطاء المحتملة:** `400 VALIDATION_ERROR`، `404 CATEGORY_NOT_FOUND`، `409 RESOURCE_CONFLICT`.

### 8.4 عرض جميع المحافظات (المفعلة والمعطلة)
- **Endpoint:** `GET /api/v1/admin/reference/governorates`
- **Success Response (`200 OK`):** مصفوفة بجميع المحافظات (`id`, `nameAr`, `isActive`).

### 8.5 إضافة محافظة جديدة
- **Endpoint:** `POST /api/v1/admin/reference/governorates`
- **Request Body:** `{ "nameAr": "ذمار" }`
- **Success Response (`201 Created`):** يعيد المحافظة الجديدة مع `"تم إضافة المحافظة بنجاح"`.
- **الأخطاء المحتملة:** `400 VALIDATION_ERROR`، `409 RESOURCE_CONFLICT`.

### 8.6 تعديل أو تعطيل محافظة
- **Endpoint:** `PATCH /api/v1/admin/reference/governorates/:id`
- **Request Body:** `{ "nameAr": "أمانة العاصمة", "isActive": true }`
- **Success Response (`200 OK`):** يعيد المحافظة المحدّثة مع `"تم تحديث المحافظة بنجاح"`.
- **الأخطاء المحتملة:** `400 VALIDATION_ERROR`، `404 GOVERNORATE_NOT_FOUND`، `409 RESOURCE_CONFLICT`.

### 8.7 عرض جميع المديريات التابعة لمحافظة (بما فيها المعطلة)
- **Endpoint:** `GET /api/v1/admin/reference/governorates/:governorateId/districts`
- **Success Response (`200 OK`):** مصفوفة بجميع مديريات المحافظة (`id`, `governorateId`, `nameAr`, `isActive`).
- **الأخطاء المحتملة:** `400 VALIDATION_ERROR`، `404 GOVERNORATE_NOT_FOUND`.

### 8.8 إضافة مديرية جديدة تابعة لمحافظة
- **Endpoint:** `POST /api/v1/admin/reference/districts`
- **Request Body:** `{ "governorateId": "22222222-2222-4222-8222-222222222222", "nameAr": "بني مطر" }`
- **Success Response (`201 Created`):** يعيد المديرية الجديدة مع `"تم إضافة المديرية بنجاح"`.
- **الأخطاء المحتملة:** `400 VALIDATION_ERROR`، `404 GOVERNORATE_NOT_FOUND`، `409 RESOURCE_CONFLICT`.

### 8.9 تعديل أو تعطيل مديرية
- **Endpoint:** `PATCH /api/v1/admin/reference/districts/:id`
- **Request Body:** `{ "nameAr": "السبعين", "isActive": true }`
- **Success Response (`200 OK`):** يعيد المديرية المحدّثة مع `"تم تحديث المديرية بنجاح"`.
- **الأخطاء المحتملة:** `400 VALIDATION_ERROR`، `404 DISTRICT_NOT_FOUND`، `409 RESOURCE_CONFLICT`.

---

## 9. مصفوفة رموز الأخطاء الشائعة للفرونت إند

| Error Code | HTTP Status | المعنى والإجراء المقترح في الواجهة |
| :--- | :---: | :--- |
| `VALIDATION_ERROR` | `400` | خطأ في حقول الإدخال — اعرض تفاصيل `error.details`. |
| `INVALID_EMAIL` | `400` | صيغة البريد الإلكتروني غير صحيحة. |
| `INVALID_OR_EXPIRED_TOKEN` | `400` | رابط التحقق منتهي أو مستخدم — اطلب إعادة إرسال رابط جديد. |
| `DISTRICT_GOVERNORATE_MISMATCH` | `400` | المديرية لا تتبع المحافظة — امسح اختيار المديرية وأعد التحميل. |
| `MISSING_ACCESS_TOKEN` / `INVALID_ACCESS_TOKEN` | `401` | جرب `POST /auth/refresh` أو أعد التوجيه لصفحة المصادقة. |
| `SESSION_REVOKED_OR_EXPIRED` / `REFRESH_TOKEN_REUSED` | `401` | امسح التوكنات المحلية وأعد التوجيه لصفحة المصادقة. |
| `ROLE_MISMATCH` | `403` | اعرض رسالة للمستخدم باختيار الدور المسجل به سابقاً. |
| `ACCOUNT_SUSPENDED` | `403` | اعرض شاشة تعليق الحساب. |
| `MERCHANT_NOT_APPROVED` | `403` | اعرض حالة الملف التجاري (قيد المراجعة/مرفوض/معلق) مع إبقاء وظائف المستهلك متاحة. |
| `FORBIDDEN_ROLE` / `FORBIDDEN_PERMISSION` | `403` | وصول غير مصرح به. |
| `ACCOUNT_LINK_REQUIRED` | `409` | البريد مسجل مسبقاً — وجّه المستخدم للدخول بالبريد ثم ربط Google. |
| `SUBMISSION_ALREADY_PENDING` | `409` | يوجد طلب مراجعة قيد الانتظار بالفعل. |
| `RATE_LIMIT_EXCEEDED` | `429` | اطلب من المستخدم الانتظار دقيقة قبل إعادة المحاولة. |
