# توثيق واجهات برمجة التطبيقات — FEAT-002 (إنشاء وإدارة العروض والمراجعة الإدارية)
## DISCOUNTS Platform — Backend API Documentation (v1.0)

**الميزة:** `FEAT-002` — Discount Creation, Management & Admin Moderation (`Sprint 2 / MVP`)  
**المرجع:** `FEAT-002 / SRS v1.0` + `Requirements Review v1.0` + اعتماد الفريق للقرارات المفتوحة (`OPEN-01`..`OPEN-16`)  
**الرابط الأساسي الحي (Live Base URL — Render):** `https://discounts-backend.onrender.com/api/v1`  
**الرابط المحلي (Local Base URL):** `http://localhost:3000/api/v1`  
**فرع الكود على GitHub:** `https://github.com/Roua122/discounts-backend/tree/backend/feat-002`  
**تنسيق البيانات:** `application/json` (ما عدا رفع الصور `multipart/form-data`)

---

## 1. القواعد العامة وقرارات العمل المعتمدة

### 1.1 شكل الاستجابة الموحد (Success & Error Envelopes)
- **نجاح:**
```json
{
  "success": true,
  "data": {},
  "message": "رسالة توضيحية باللغة العربية"
}
```
- **قائمة مقسّمة لصفحات (`Paginated`):**
```json
{
  "success": true,
  "data": {
    "items": [],
    "meta": {
      "total": 12,
      "page": 1,
      "limit": 20,
      "totalPages": 1
    }
  }
}
```
- **خطأ:**
```json
{
  "success": false,
  "error": {
    "code": "DISCOUNTED_PRICE_MUST_BE_LOWER",
    "message": "يجب أن يكون السعر الجديد أقل من السعر السابق",
    "details": null
  },
  "timestamp": "2026-12-20T12:00:00.000Z",
  "path": "/api/v1/merchant/offers"
}
```

### 1.2 المصادقة والترويسات (Headers)
- جميع واجهات التاجر والأدمن تتطلب:
```http
Authorization: Bearer <accessToken>
Content-Type: application/json
```
- واجهات التاجر (`/merchant/offers/*`) محمية على الخادم بـ:
  - حساب نشط (`UserStatus = ACTIVE`)
  - ملف تجاري معتمد (`MerchantProfileStatus = APPROVED`)
  - صلاحية `merchant.offers.manage`
  - التحقق الصارم من ملكية العرض (`403 OFFER_OWNERSHIP_FORBIDDEN` عند محاولة الوصول أو التعديل أو الإيقاف لعرض تاجر آخر).

### 1.3 القيم المرجعية للحالات والقرارات (Enums)
- **حالة العرض (`OfferStatus`):**
  - `PENDING`: قيد المراجعة الإدارية (الحالة الأولية لأي عرض جديد، لا يُنشر قبل الاعتماد).
  - `APPROVED`: معتمد من الإدارة (يُصبح `isPublished = true` تلقائياً عند حلول `startsAt` وقبل `endsAt` بشرط أن يكون التاجر معتمداً ونشطاً).
  - `CHANGES_REQUESTED`: مطلوب تعديل (مع `changeRequestNotes` من الإدارة — يمكن للتاجر التعديل وإعادة الإرسال على نفس العرض).
  - `REJECTED`: مرفوض (مع `rejectionReason` إلزامي — يظهر للتاجر ويمكنه التعديل وإعادة الإرسال).
  - `STOPPED`: متوقف (بواسطة التاجر أو الإدارة عبر `stoppedByRole`: `MERCHANT` أو `ADMIN`).
  - `EXPIRED`: منتهي تلقائياً فور بلوغ `endsAt`.
- **حالة نسخة التعديل على عرض معتمد (`OfferRevisionStatus` — قرار `OPEN-03`):**
  - عند تعديل التاجر لعرض في حالة `APPROVED`، **تبقى النسخة المعتمدة الأصلية سارية وظاهرة للجمهور**، وتُحفظ التعديلات في سجل `pendingRevision` بحالة: `PENDING` | `APPROVED` | `REJECTED` | `CHANGES_REQUESTED` | `CANCELLED`.
- **حالة الظهور المحسوبة (`visibilityStatus`):**
  - `LIVE`: معتمد وسارٍ حالياً (`isPublished = true`).
  - `SCHEDULED`: معتمد ولكن `startsAt` في المستقبل (`isPublished = false`).
  - `HIDDEN_MERCHANT_INACTIVE`: معتمد ولكن حساب التاجر أو ملفه التجاري معلّق (`isPublished = false` — قرار `OPEN-07`).
  - `NOT_PUBLISHED`: غير معتمد أو متوقف أو منتهي (`isPublished = false`).
- **قرارات سجل المراجعة (`OfferReviewDecision`):**
  `APPROVE` | `REJECT` | `REQUEST_CHANGES` | `APPROVE_EDIT` | `REJECT_EDIT` | `REQUEST_EDIT_CHANGES` | `ADMIN_STOP` | `ADMIN_REACTIVATE`
- **العملات المدعومة (`OfferCurrency`):** `YER` (افتراضي) | `SAR` | `USD`
- **حدود الصور والنصوص (`OPEN-08`, `OPEN-13`):**
  - الصور: من `1` إلى `5` صور لكل عرض، الصيغ `image/jpeg` / `image/png` / `image/webp`، الحد الأقصى `5MB` للصورة، صورة رئيسية واحدة (`isPrimary`).
  - النصوص: العنوان `3–120` حرفاً، الوصف `10–1500` حرفاً، الشروط اختيارية حتى `1000` حرف، العنوان التفصيلي `3–250` حرفاً.
  - الأسعار والخصم (`FR-OFF-03`, `FR-OFF-04`): السعر السابق > 0، السعر الجديد > 0 وأقل من السابق، ونسبة الخصم `discountPercentage` تُحسب تلقائياً على الخادم فقط بالمعادلة `((originalPrice - discountedPrice) / originalPrice) * 100` (مقرّبة لرقمين عشريين) ويُرفض إرسالها يدوياً (`400`).

---

## 2. رفع صور العروض (Media Upload)

### 2.1 رفع صورة واحدة
- **Endpoint:** `POST /api/v1/media/upload`
- **Auth:** `Bearer <accessToken>`
- **Body (`multipart/form-data`):** `file` (ملف صورة `JPEG/PNG/WebP` بحد أقصى `5MB`)
- **Success (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "id": "550e8400-e29b-41d4-a716-446655440001",
    "mimeType": "image/png",
    "sizeBytes": 142800,
    "url": "/api/v1/media/550e8400-e29b-41d4-a716-446655440001/file",
    "createdAt": "2026-12-20T10:00:00.000Z"
  },
  "message": "تم رفع الصورة بنجاح"
}
```

### 2.2 رفع عدة صور دفعة واحدة (جديد في FEAT-002 — `FR-OFF-02` / `OPEN-08`)
- **Endpoint:** `POST /api/v1/media/upload-multiple`
- **Auth:** `Bearer <accessToken>`
- **Body (`multipart/form-data`):** حقل `files` (من `1` إلى `5` صور؛ كل صورة `JPEG/PNG/WebP` بحد أقصى `5MB`)
- **Success (`201 Created`):**
```json
{
  "success": true,
  "data": [
    {
      "id": "550e8400-e29b-41d4-a716-446655440001",
      "mimeType": "image/jpeg",
      "sizeBytes": 124500,
      "url": "/api/v1/media/550e8400-e29b-41d4-a716-446655440001/file",
      "createdAt": "2026-12-20T10:00:00.000Z"
    },
    {
      "id": "550e8400-e29b-41d4-a716-446655440002",
      "mimeType": "image/webp",
      "sizeBytes": 98200,
      "url": "/api/v1/media/550e8400-e29b-41d4-a716-446655440002/file",
      "createdAt": "2026-12-20T10:00:01.000Z"
    }
  ],
  "message": "تم رفع الصور بنجاح"
}
```
- **رموز الأخطاء المحتملة:**
  - `400 FILE_REQUIRED`: لم تُرفق أي صورة.
  - `400 TOO_MANY_IMAGES`: عدد الصور أكبر من 5.
  - `400 UNSUPPORTED_IMAGE_TYPE`: صيغة ملف غير مدعومة أو Magic Bytes غير صالحة.
  - `413 FILE_TOO_LARGE`: تجاوز حجم الصورة 5 ميجابايت.

---

## 3. واجهات التاجر لإدارة العروض (`/api/v1/merchant/offers`)

> جميع هذه الواجهات تتطلب `Authorization: Bearer <merchantAccessToken>` وحساباً نشطاً وملفاً تجارياً بحالة `APPROVED`.

### 3.1 جلب القيم الافتراضية والحدود لنموذج إنشاء العرض (`FR-OFF-05` / `AMB-05`)
- **Endpoint:** `GET /api/v1/merchant/offers/defaults`
- **الوصف:** يُرجع موقع التاجر (المحافظة، المديرية، العنوان التفصيلي) وتصنيفه لتعبئة نموذج إنشاء العرض تلقائياً، مع الحدود الفنية للصور والنصوص.
- **Success (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "merchantProfileId": "11111111-1111-4111-8111-111111111111",
    "businessName": "متجر النور للأزياء",
    "businessCategory": {
      "id": "22222222-2222-4222-8222-222222222222",
      "nameAr": "ملابس وأزياء"
    },
    "location": {
      "governorate": { "id": "33333333-3333-4333-8333-333333333333", "nameAr": "أمانة العاصمة (صنعاء)" },
      "district": { "id": "44444444-4444-4444-8444-444444444444", "nameAr": "السبعين" },
      "detailedAddress": "شارع الزبيري - جوار المستشفى الجمهوري"
    },
    "defaults": {
      "currency": "YER",
      "timezone": "Asia/Aden"
    },
    "limits": {
      "minImages": 1,
      "maxImages": 5,
      "maxImageSizeBytes": 5242880,
      "allowedImageMimeTypes": ["image/jpeg", "image/png", "image/webp"],
      "titleMinLength": 3,
      "titleMaxLength": 120,
      "descriptionMinLength": 10,
      "descriptionMaxLength": 1500,
      "termsMaxLength": 1000
    }
  }
}
```
- **رموز الأخطاء:** `401 UNAUTHORIZED`, `403 MERCHANT_NOT_APPROVED`.

---

### 3.2 إنشاء عرض جديد وإرساله للمراجعة (`FR-OFF-01..05`)
- **Endpoint:** `POST /api/v1/merchant/offers`
- **Request Body:**
```json
{
  "title": "خصم 25% على التشكيلة الشتوية",
  "description": "استمتع بخصم حقيقي بنسبة 25% على جميع المعاطف والجاكيتات الشتوية لفترة محدودة",
  "originalPrice": 10000,
  "discountedPrice": 7500,
  "currency": "YER",
  "terms": "يسري العرض داخل المعرض فقط ولا يشمل التوصيل",
  "startsAt": "2026-12-20T09:00:00+03:00",
  "endsAt": "2026-12-30T23:59:59+03:00",
  "businessCategoryId": "22222222-2222-4222-8222-222222222222",
  "governorateId": "33333333-3333-4333-8333-333333333333",
  "districtId": "44444444-4444-4444-8444-444444444444",
  "detailedAddress": "شارع الزبيري - الفرع الرئيسي",
  "images": [
    { "mediaAssetId": "550e8400-e29b-41d4-a716-446655440001", "isPrimary": true, "sortOrder": 0 },
    { "mediaAssetId": "550e8400-e29b-41d4-a716-446655440002", "isPrimary": false, "sortOrder": 1 }
  ]
}
```
> **ملاحظة:** حقول `businessCategoryId`, `governorateId`, `districtId`, `detailedAddress`, `currency`, `terms` اختيارية — إذا لم تُرسل تُعبّأ تلقائياً من الملف التجاري المعتمد، وتُعتمد العملة `YER` افتراضياً. لا ترسل `discountPercentage` (تُحسب تلقائياً).

- **Success (`201 Created`):**
```json
{
  "success": true,
  "data": {
    "id": "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    "status": "PENDING",
    "isPublished": false,
    "visibilityStatus": "NOT_PUBLISHED",
    "version": 1,
    "title": "خصم 25% على التشكيلة الشتوية",
    "description": "استمتع بخصم حقيقي بنسبة 25% على جميع المعاطف والجاكيتات الشتوية لفترة محدودة",
    "originalPrice": 10000,
    "discountedPrice": 7500,
    "discountPercentage": 25,
    "currency": "YER",
    "terms": "يسري العرض داخل المعرض فقط ولا يشمل التوصيل",
    "startsAt": "2026-12-20T06:00:00.000Z",
    "endsAt": "2026-12-30T20:59:59.000Z",
    "publishedAt": null,
    "rejectionReason": null,
    "changeRequestNotes": null,
    "stoppedAt": null,
    "stoppedByRole": null,
    "stopReason": null,
    "expiredAt": null,
    "category": { "id": "22222222-2222-4222-8222-222222222222", "nameAr": "ملابس وأزياء" },
    "location": {
      "governorate": { "id": "33333333-3333-4333-8333-333333333333", "nameAr": "أمانة العاصمة (صنعاء)" },
      "district": { "id": "44444444-4444-4444-8444-444444444444", "nameAr": "السبعين" },
      "detailedAddress": "شارع الزبيري - الفرع الرئيسي"
    },
    "images": [
      {
        "id": "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        "mediaAssetId": "550e8400-e29b-41d4-a716-446655440001",
        "url": "/api/v1/media/550e8400-e29b-41d4-a716-446655440001/file",
        "mimeType": "image/jpeg",
        "sizeBytes": 124500,
        "isPrimary": true,
        "sortOrder": 0
      }
    ],
    "merchant": {
      "id": "11111111-1111-4111-8111-111111111111",
      "userId": "99999999-9999-4999-8999-999999999999",
      "businessName": "متجر النور للأزياء",
      "status": "APPROVED",
      "contactPhone": "777123456",
      "whatsappPhone": "777123456",
      "ownerEmail": "merchant@example.com",
      "ownerFullName": "أحمد التاجر"
    },
    "hasPendingEdit": false,
    "pendingRevision": null,
    "reviews": [],
    "createdAt": "2026-12-20T08:00:00.000Z",
    "updatedAt": "2026-12-20T08:00:00.000Z"
  },
  "message": "تم إنشاء العرض وإرساله للمراجعة الإدارية بنجاح"
}
```
- **رموز الأخطاء المحتملة:**
  - `400 VALIDATION_ERROR`: نقص حقول مطلوبة أو تجاوز حدود النص أو محاولة تمرير `discountPercentage` يدوياً.
  - `400 DISCOUNTED_PRICE_MUST_BE_LOWER`: السعر الجديد >= السعر السابق.
  - `400 INVALID_ORIGINAL_PRICE` / `400 INVALID_DISCOUNTED_PRICE`: سعر <= 0.
  - `400 END_DATE_BEFORE_START_DATE` / `400 END_DATE_IN_PAST`: تواريخ غير متسقة.
  - `400 INVALID_OFFER_IMAGES_COUNT` / `400 DUPLICATE_OFFER_IMAGE` / `400 MULTIPLE_PRIMARY_IMAGES`.
  - `400 INVALID_MEDIA_ASSET` / `403 MEDIA_ASSET_FORBIDDEN`: صورة غير موجودة أو مملوكة لمستخدم آخر.
  - `400 DISTRICT_GOVERNORATE_MISMATCH` / `400 INVALID_BUSINESS_CATEGORY`.
  - `403 MERCHANT_NOT_APPROVED`: الحساب ليس لتاجر معتمد ونشط.

---

### 3.3 عرض قائمة عروضي (`FR-TRK-01` / `OPEN-14`)
- **Endpoint:** `GET /api/v1/merchant/offers`
- **Query Params (اختيارية):**
  - `status`: `PENDING` | `APPROVED` | `CHANGES_REQUESTED` | `REJECTED` | `STOPPED` | `EXPIRED`
  - `hasPendingEdit`: `true` | `false`
  - `search`: نص بحث في العنوان أو الوصف
  - `page` (افتراضي `1`)، `limit` (افتراضي `20`، حد أقصى `50`)
- **Success (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "items": [ { "...OfferObject..." } ],
    "stats": {
      "pending": 1,
      "approved": 2,
      "changesRequested": 0,
      "rejected": 1,
      "stopped": 0,
      "expired": 1,
      "pendingEdits": 1,
      "total": 5
    },
    "meta": { "total": 5, "page": 1, "limit": 20, "totalPages": 1 }
  }
}
```

---

### 3.4 تفاصيل عرض محدد للتاجر (`FR-TRK-01`, `FR-TRK-02`, `AMB-03`)
- **Endpoint:** `GET /api/v1/merchant/offers/:offerId`
- **الوصف:** يعرض تفاصيل العرض الكاملة، نسبة الخصم المحسوبة، الحالة، `rejectionReason`، `changeRequestNotes`، `pendingRevision` (إن وجد تعديل معلّق على عرض معتمد)، وسجل المراجعات `reviews`.
- **Success (`200 OK`):** `{ "success": true, "data": { "...OfferObject..." } }`
- **رموز الأخطاء:**
  - `404 OFFER_NOT_FOUND`
  - `403 OFFER_OWNERSHIP_FORBIDDEN`: العرض مملوك لتاجر آخر.

---

### 3.5 تعديل عرض (`FR-OFF-06`, `OPEN-03`, `OPEN-04`, `OPEN-05`)
- **Endpoint:** `PATCH /api/v1/merchant/offers/:offerId`
- **السلوك المعتمد:**
  - إذا كان العرض في حالة `PENDING` أو `CHANGES_REQUESTED` أو `REJECTED`: يتم تعديله مباشرة ويعود لحالة `PENDING` مع تصفير `rejectionReason` و`changeRequestNotes` وإعادة حساب `discountPercentage`.
  - إذا كان العرض في حالة `APPROVED`: **تبقى النسخة المعتمدة الحالية سارية وظاهرة للجمهور دون تغيير**، وتُحفظ التعديلات في `pendingRevision` بحالة `PENDING` للمراجعة الإدارية.
- **Request Body (أي حقل أو أكثر من حقول العرض):**
```json
{
  "discountedPrice": 6000,
  "terms": "يسري العرض في جميع الفروع حتى نهاية الشهر"
}
```
- **Success (`200 OK`):** يُرجع كائن العرض (وفي حال `APPROVED` يكون `hasPendingEdit: true` وتفاصيل التعديل داخل `pendingRevision`).
- **رموز الأخطاء:**
  - `400 NO_UPDATE_FIELDS`: جسم الطلب فارغ.
  - `400 OFFER_NOT_EDITABLE`: العرض متوقف (`STOPPED`) أو منتهي (`EXPIRED`).
  - `400 DISCOUNTED_PRICE_MUST_BE_LOWER` / `400 END_DATE_BEFORE_START_DATE`.
  - `403 OFFER_OWNERSHIP_FORBIDDEN`.
  - `404 OFFER_NOT_FOUND`.

---

### 3.6 إلغاء تعديل معلّق على عرض معتمد
- **Endpoint:** `POST /api/v1/merchant/offers/:offerId/cancel-edit`
- **Success (`200 OK`):** يُلغي الـ `OfferRevision` المعلّق ويبقي العرض المعتمد الأصلي سارياً كما هو.
- **رموز الأخطاء:** `400 NO_PENDING_EDIT`, `403 OFFER_OWNERSHIP_FORBIDDEN`, `404 OFFER_NOT_FOUND`.

---

### 3.7 إيقاف عرض بواسطة التاجر (`FR-OFF-07`, `AC-11`)
- **Endpoint:** `POST /api/v1/merchant/offers/:offerId/stop`
- **Request Body (اختياري):**
```json
{
  "reason": "نفاد الكمية المتوفرة"
}
```
- **Success (`200 OK`):** تتحول الحالة إلى `STOPPED` (`stoppedByRole = MERCHANT`, `isPublished = false`) ويُلغى أي تعديل معلّق.
- **رموز الأخطاء:** `400 OFFER_ALREADY_STOPPED`, `400 OFFER_EXPIRED`, `400 OFFER_NOT_STOPPABLE`, `403 OFFER_OWNERSHIP_FORBIDDEN`, `404 OFFER_NOT_FOUND`.

---

### 3.8 إعادة تفعيل عرض أوقفه التاجر (`OPEN-06`)
- **Endpoint:** `POST /api/v1/merchant/offers/:offerId/reactivate`
- **الوصف:** يسمح للتاجر بإعادة تفعيل عرضه المتوقف فقط إذا كان التاجر هو من أوقفه (`stoppedByRole = MERCHANT`) ولم ينتهِ `endsAt`.
- **Success (`200 OK`):** يعود العرض إلى `APPROVED` (إن كان قد اعتُمد مسبقاً) أو `PENDING`.
- **رموز الأخطاء:**
  - `403 OFFER_STOPPED_BY_ADMIN`: العرض أوقفته الإدارة ولا يحق للتاجر إعادة تفعيله.
  - `400 OFFER_EXPIRED`: انتهت مدة العرض.
  - `400 OFFER_NOT_STOPPED`: العرض غير متوقف.
  - `403 OFFER_OWNERSHIP_FORBIDDEN`.

---

## 4. واجهات الإدارة لمراجعة العروض والتحكم بها (`/api/v1/admin`)

> جميع هذه الواجهات تتطلب `Authorization: Bearer <adminAccessToken>` ودور `ADMIN`.

### 4.1 إحصائيات العروض للوحة التحكم (`KPIs`)
- **Endpoint:** `GET /api/v1/admin/offers/stats`
- **Permission:** `admin.offers.review`
- **Success (`200 OK`):**
```json
{
  "success": true,
  "data": {
    "pending": 4,
    "pendingEdits": 2,
    "changesRequested": 1,
    "approved": 15,
    "liveNow": 12,
    "rejected": 3,
    "stopped": 2,
    "expired": 5,
    "total": 30
  }
}
```

---

### 4.2 قائمة العروض وقائمة المراجعة الإدارية (`FR-ADM-01`)
- **Endpoint:** `GET /api/v1/admin/offers`
- **Permission:** `admin.offers.review`
- **Query Params (اختيارية):**
  - `status`: `PENDING` | `APPROVED` | `CHANGES_REQUESTED` | `REJECTED` | `STOPPED` | `EXPIRED`
  - `hasPendingEdit`: `true` | `false` *(ممتاز لتبويب "تعديلات بانتظار المراجعة")*
  - `merchantProfileId`, `governorateId`, `businessCategoryId`, `search`, `page`, `limit`
- **Success (`200 OK`):** استجابة `Paginated` تحوي `items` (كائنات العرض مع `merchant` و`pendingRevision`) و`meta`.

---

### 4.3 تفاصيل عرض للمراجعة الإدارية (`FR-ADM-02`)
- **Endpoint:** `GET /api/v1/admin/offers/:offerId`
- **Permission:** `admin.offers.review`
- **Success (`200 OK`):** تفاصيل العرض الكاملة + بيانات التاجر + الصور + `pendingRevision` للمقارنة + `reviews`.
- **رموز الأخطاء:** `404 OFFER_NOT_FOUND`, `403 FORBIDDEN_ROLE`.

---

### 4.4 اعتماد عرض أو اعتماد تعديل معلّق (`FR-ADM-03`, `AC-07`, `OPEN-03`, `OPEN-15`)
- **Endpoint:** `POST /api/v1/admin/offers/:offerId/approve`
- **Permission:** `admin.offers.review`
- **Request Body (اختياري):**
```json
{
  "note": "تمت مراجعة الصور والأسعار والشروط والاعتماد",
  "expectedVersion": 1
}
```
- **السلوك:**
  - إذا كان العرض `PENDING`: يعتمده (`APPROVED`) ويحدد `publishedAt` ويسجل قرار `APPROVE`.
  - إذا كان العرض `APPROVED` ولديه `pendingRevision` بحالة `PENDING`: ينسخ بيانات وصور التعديل إلى العرض الحي، ويحول النسخة إلى `APPROVED`، ويسجل قرار `APPROVE_EDIT`.
- **رموز الأخطاء:**
  - `400 OFFER_NOT_PENDING_REVIEW`: العرض ليس بانتظار مراجعة ولا يوجد تعديل معلّق.
  - `400 OFFER_EXPIRED`: انتهت مدة العرض أثناء الانتظار (يُحوَّل تلقائياً إلى `EXPIRED`).
  - `409 OFFER_STATE_CONFLICT`: تضارب تزامن (اتخذ أدمن آخر قراراً في نفس اللحظة).
  - `403 FORBIDDEN_ROLE` / `404 OFFER_NOT_FOUND`.

---

### 4.5 رفض عرض أو رفض تعديل معلّق (`FR-ADM-04`, `BR-07`, `AC-08`)
- **Endpoint:** `POST /api/v1/admin/offers/:offerId/reject`
- **Permission:** `admin.offers.review`
- **Request Body (`reason` إلزامي):**
```json
{
  "reason": "السعر السابق غير واقعي والصورة غير واضحة",
  "expectedVersion": 1
}
```
- **السلوك:**
  - للعرض الجديد (`PENDING`): يتحول إلى `REJECTED` مع حفظ `rejectionReason` وتسجيل قرار `REJECT`.
  - لتعديل على عرض معتمد: تتحول نسخة التعديل إلى `REJECTED` مع `rejectionReason` وتبقى النسخة المعتمدة الأصلية سارية، ويسجل قرار `REJECT_EDIT`.
- **رموز الأخطاء:** `400 VALIDATION_ERROR` (عند غياب السبب)، `400 OFFER_NOT_PENDING_REVIEW`, `409 OFFER_STATE_CONFLICT`, `404 OFFER_NOT_FOUND`.

---

### 4.6 طلب تعديل من التاجر مع ملاحظات (`FR-ADM-05`, `OPEN-05`, `AC-09`)
- **Endpoint:** `POST /api/v1/admin/offers/:offerId/request-changes`
- **Permission:** `admin.offers.review`
- **Request Body (`notes` إلزامي):**
```json
{
  "notes": "يرجى إضافة صورة واضحة للمنتج وتحديد ساعات سريان العرض",
  "expectedVersion": 1
}
```
- **السلوك:**
  - للعرض الجديد (`PENDING`): يتحول إلى `CHANGES_REQUESTED` مع `changeRequestNotes` وتسجيل قرار `REQUEST_CHANGES`.
  - لتعديل على عرض معتمد: تتحول نسخة التعديل إلى `CHANGES_REQUESTED` وتبقى النسخة المعتمدة الأصلية سارية، ويسجل قرار `REQUEST_EDIT_CHANGES`.
- **رموز الأخطاء:** `400 VALIDATION_ERROR`, `400 OFFER_NOT_PENDING_REVIEW`, `409 OFFER_STATE_CONFLICT`, `404 OFFER_NOT_FOUND`.

---

### 4.7 الإيقاف الإداري لعرض (`OPEN-06`)
- **Endpoint:** `POST /api/v1/admin/offers/:offerId/stop`
- **Permission:** `admin.offers.moderate`
- **Request Body (`reason` إلزامي):**
```json
{
  "reason": "مخالفة سياسة المحتوى التجاري بناءً على شكوى عملاء"
}
```
- **السلوك:** يحوّل العرض إلى `STOPPED` مع `stoppedByRole = ADMIN` (يمنع التاجر من إعادة تفعيله بنفسه)، ويلغي أي تعديل معلّق، ويسجل قرار `ADMIN_STOP`.
- **رموز الأخطاء:** `400 VALIDATION_ERROR`, `400 OFFER_ALREADY_STOPPED`, `400 OFFER_EXPIRED`, `404 OFFER_NOT_FOUND`.

---

### 4.8 إعادة التفعيل الإداري لعرض متوقف (`OPEN-06`)
- **Endpoint:** `POST /api/v1/admin/offers/:offerId/reactivate`
- **Permission:** `admin.offers.moderate`
- **Request Body (اختياري):**
```json
{
  "reason": "تم التحقق من سلامة العرض وإعادة تفعيله"
}
```
- **السلوك:** يعيد العرض المتوقف (ما دام لم تنتهِ مدته) إلى `APPROVED` أو `PENDING` ويسجل قرار `ADMIN_REACTIVATE`.
- **رموز الأخطاء:** `400 OFFER_NOT_STOPPED`, `400 OFFER_EXPIRED`, `404 OFFER_NOT_FOUND`.

---

### 4.9 سجل التدقيق والمراجعات الإدارية للعروض (`OPEN-15`, `NFR-05`)
- **Endpoint:** `GET /api/v1/admin/offer-reviews`
- **Permission:** `admin.reviews.read`
- **Query Params (اختيارية):** `offerId`, `reviewerUserId`, `decision`, `page`, `limit`
- **Success (`200 OK`):** قائمة مقسّمة لصفحات غير قابلة للتعديل تحوي كل قرار (`decision`, `previousStatus`, `newStatus`, `reason`, `decidedAt`, `reviewer`, `offerTitle`, `merchant`).

---

## 5. ملخص رموز الأخطاء الخاصة بـ FEAT-002

| HTTP | Error Code | المعنى |
|---|---|---|
| `400` | `DISCOUNTED_PRICE_MUST_BE_LOWER` | السعر الجديد مساوٍ للسعر السابق أو أعلى منه |
| `400` | `INVALID_ORIGINAL_PRICE` / `INVALID_DISCOUNTED_PRICE` | السعر صفر أو سالب أو غير رقمي |
| `400` | `END_DATE_BEFORE_START_DATE` / `END_DATE_IN_PAST` | تاريخ النهاية قبل البداية أو في الماضي |
| `400` | `INVALID_OFFER_IMAGES_COUNT` / `TOO_MANY_IMAGES` | عدد الصور خارج النطاق (1–5) |
| `400` | `DUPLICATE_OFFER_IMAGE` / `MULTIPLE_PRIMARY_IMAGES` | صورة مكررة أو أكثر من صورة رئيسية |
| `400` | `OFFER_NOT_EDITABLE` / `NO_UPDATE_FIELDS` | العرض متوقف/منتهي أو لم تُرسل حقول للتعديل |
| `400` | `OFFER_NOT_PENDING_REVIEW` | لا يوجد عرض أو تعديل بانتظار المراجعة |
| `400` | `OFFER_ALREADY_STOPPED` / `OFFER_NOT_STOPPED` / `OFFER_NOT_STOPPABLE` | انتقال حالة غير صالح للإيقاف أو إعادة التفعيل |
| `400` | `OFFER_EXPIRED` | انتهت مدة العرض ولا يمكن اعتماده أو إعادة تفعيله |
| `400` | `NO_PENDING_EDIT` | لا يوجد تعديل معلّق لإلغائه |
| `403` | `MERCHANT_NOT_APPROVED` | الحساب ليس لتاجر نشط ومعتمد |
| `403` | `OFFER_OWNERSHIP_FORBIDDEN` | محاولة الوصول أو تعديل أو إيقاف عرض تاجر آخر |
| `403` | `OFFER_STOPPED_BY_ADMIN` | محاولة التاجر إعادة تفعيل عرض أوقفته الإدارة |
| `403` | `MEDIA_ASSET_FORBIDDEN` | محاولة ربط صورة مملوكة لمستخدم آخر |
| `404` | `OFFER_NOT_FOUND` | العرض غير موجود |
| `409` | `OFFER_STATE_CONFLICT` | تضارب قرار متزامن على نفس العرض |
