# توثيق واجهات برمجة التطبيقات — FEAT-002 (إنشاء وإدارة العروض والمراجعة الإدارية)
## DISCOUNTS Platform — Backend API Documentation (v1.1 — Aligned with Official 6 Decisions)

**الميزة:** `FEAT-002` — Discount Creation, Management & Admin Moderation (`Sprint 2 / MVP`)  
**المرجع:** `FEAT-002 / SRS v1.0` + وثيقة حسم القرارات المفتوحة الستة (`OPEN-03, 06, 09, 10, 11, 16`) + اعتماد البنود العشرة المتبقية (`OPEN-01..15`)  
**الرابط الأساسي الحي (Live Base URL — Render):** `https://discounts-backend.onrender.com/api/v1`  
**الرابط المحلي (Local Base URL):** `http://localhost:3000/api/v1`  
**فرع الكود على GitHub:** `https://github.com/Roua122/discounts-backend/tree/backend/feat-002`  
**تنسيق البيانات:** `application/json` (ما عدا رفع الصور `multipart/form-data`)

---

## 1. القواعد العامة وقرارات العمل المعتمدة نهائياً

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
  "timestamp": "2026-12-23T12:00:00.000Z",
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
  - التحقق الصارم من ملكية العرض (`403 OFFER_OWNERSHIP_FORBIDDEN`).

### 1.3 القيم المرجعية للحالات والقرارات الستة المعتمدة
- **حالة العرض (`OfferStatus`):**
  - `PENDING`: قيد المراجعة الإدارية (الحالة الأولية للعرض الجديد، وكذلك عند تعديل عرض معتمد وفق `OPEN-03`).
  - `APPROVED`: معتمد من الإدارة (`isPublished = true` تلقائياً عند حلول البداية وقبل النهاية بشرط أن يكون التاجر معتمداً ونشطاً).
  - `CHANGES_REQUESTED`: مطلوب تعديل مع `changeRequestNotes` من الإدارة (يمكن للتاجر التعديل وإعادة الإرسال على نفس العرض).
  - `REJECTED`: مرفوض مع `rejectionReason` إلزامي (يظهر للتاجر ويمكنه التعديل وإعادة الإرسال).
  - `STOPPED`: متوقف — يُميَّز بحقل `stoppedBy` (`MERCHANT` أو `ADMIN` — قرار `OPEN-06`):
    - إذا كان `stoppedBy = MERCHANT`: يحق للتاجر إعادة تفعيله قبل انتهاء مدته (`canMerchantReactivate = true`).
    - إذا كان `stoppedBy = ADMIN`: الإيقاف **نهائي** ولا يمكن إعادة تفعيله (`403 OFFER_STOPPED_BY_ADMIN`).
  - `EXPIRED`: منتهي تلقائياً فور بلوغ `endsAt`.
- **تعديل العرض المعتمد (`OPEN-03`):**
  - عند تعديل التاجر لعرض في حالة `APPROVED`، **يتحول العرض نفسه إلى `PENDING` ويُخفى مؤقتاً عن الجمهور** (`isPublished = false`) حتى تعتمده الإدارة مجدداً (يُوصى بعرض تنبيه واضح للتاجر قبل الحفظ في الواجهة).
- **الأسعار والعملة والتقريب (`OPEN-09`):**
  - العملات المدعومة (`OfferCurrency`): `YER` (افتراضي) | `SAR` | `USD`.
  - السعر الصفري ممنوع (`originalPrice > 0` و`discountedPrice > 0` و`discountedPrice < originalPrice`).
  - `discountPercentage`: **عدد صحيح** (`1..99` مثل `25`) يُحسب تلقائياً على الخادم فقط ويُرفض تمريره يدوياً (`400`).
- **التصنيف والموقع (`OPEN-10` / `FR-OFF-05`):**
  - التصنيف (`category`) يُورَث **تلقائياً وإلزامياً من تصنيف الملف التجاري للتاجر** (لا يُرسل في جسم الطلب).
  - الموقع (`governorateId`, `districtId`, `detailedAddress`) يُعبّأ تلقائياً من الملف التجاري مع إمكانية تعديله في الطلب لفرع آخر.
- **التواريخ والمنطقة الزمنية (`OPEN-11`):**
  - يُرسل الفرونت إند التاريخ فقط بصيغة `YYYY-MM-DD` (مثل `"2026-12-23"` — كما يقبل الخادم ISO-8601 مستقبلاً)، ويخزّنه السيرفر كـ `TIMESTAMPTZ` بتوقيت اليمن (`Asia/Aden`, `UTC+3`):
    - البداية: `00:00:00.000+03:00`
    - النهاية: `23:59:59.999+03:00`
  - يعيد الخادم كلاً من `startDate` / `endDate` (`YYYY-MM-DD`) و`startsAt` / `endsAt` (`Timestamp`).
- **السقف الوقائي للعروض النشطة (`OPEN-16`):**
  - الحد الأقصى الافتراضي للعروض النشطة وقيد المراجعة لكل تاجر (`PENDING` + `APPROVED` + `CHANGES_REQUESTED`) هو **`10` عروض** (قابل للتعديل من متغير البيئة `MAX_ACTIVE_OFFERS_PER_MERCHANT` على السيرفر)، وعند بلوغه يُرجع `400 MAX_ACTIVE_OFFERS_REACHED`.
- **قرارات سجل المراجعة (`OfferReviewDecision`):**
  `APPROVE` | `REJECT` | `REQUEST_CHANGES` | `ADMIN_STOP`
- **حدود الصور والنصوص (`OPEN-08`, `OPEN-13`):**
  - الصور: من `1` إلى `5` صور لكل عرض (`image/jpeg`, `image/png`, `image/webp`، حد أقصى `5MB` للصورة، صورة رئيسية واحدة `isPrimary`).
  - النصوص: العنوان `3–120` حرفاً، الوصف `10–1500` حرفاً، الشروط اختيارية حتى `1000` حرف، العنوان التفصيلي `3–250` حرفاً.

---

## 2. رفع صور العروض (Media Upload)

### 2.1 رفع عدة صور دفعة واحدة (`FR-OFF-02` / `OPEN-08`)
- **Endpoint:** `POST /api/v1/media/upload-multiple`
- **Auth:** `Bearer <accessToken>`
- **Body (`multipart/form-data`):** حقل `files` (من `1` إلى `5` صور؛ `JPEG/PNG/WebP` بحد أقصى `5MB` لكل صورة)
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
      "createdAt": "2026-12-23T10:00:00.000Z"
    }
  ],
  "message": "تم رفع الصور بنجاح"
}
```
- **رموز الأخطاء:** `400 FILE_REQUIRED`, `400 TOO_MANY_IMAGES`, `400 UNSUPPORTED_IMAGE_TYPE`, `413 FILE_TOO_LARGE`.

### 2.2 رفع صورة واحدة
- **Endpoint:** `POST /api/v1/media/upload`
- **Auth:** `Bearer <accessToken>`
- **Body (`multipart/form-data`):** حقل `file` (صورة `JPEG/PNG/WebP` بحد أقصى `5MB`)

---

## 3. واجهات التاجر لإدارة العروض (`/api/v1/merchant/offers`)

> جميع هذه الواجهات تتطلب `Authorization: Bearer <merchantAccessToken>` وحساباً نشطاً وملفاً تجارياً بحالة `APPROVED`.

### 3.1 جلب القيم الافتراضية وحصة العروض لنموذج الإنشاء (`FR-OFF-05`, `OPEN-10`, `OPEN-16`)
- **Endpoint:** `GET /api/v1/merchant/offers/defaults`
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
      "supportedCurrencies": ["YER", "SAR", "USD"],
      "timezone": "Asia/Aden",
      "dateFormat": "YYYY-MM-DD"
    },
    "quota": {
      "maxActiveOffersPerMerchant": 10,
      "currentActiveOffersCount": 2,
      "remainingSlots": 8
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
  "startsAt": "2026-12-23",
  "endsAt": "2026-12-30",
  "governorateId": "33333333-3333-4333-8333-333333333333",
  "districtId": "44444444-4444-4444-8444-444444444444",
  "detailedAddress": "شارع الزبيري - الفرع الرئيسي",
  "images": [
    { "mediaAssetId": "550e8400-e29b-41d4-a716-446655440001", "isPrimary": true, "sortOrder": 0 },
    { "mediaAssetId": "550e8400-e29b-41d4-a716-446655440002", "isPrimary": false, "sortOrder": 1 }
  ]
}
```
> **ملاحظة:** لا ترسل `businessCategoryId` (يُورَث تلقائياً من الملف التجاري وفق `OPEN-10`) ولا `discountPercentage` (تُحسب كعدد صحيح تلقائياً على الخادم وفق `OPEN-09`). حقول الموقع (`governorateId`, `districtId`, `detailedAddress`) و`currency` و`terms` اختيارية وتُعبّأ تلقائياً من الملف التجاري عند عدم تمريرها.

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
    "startDate": "2026-12-23",
    "endDate": "2026-12-30",
    "startsAt": "2026-12-22T21:00:00.000Z",
    "endsAt": "2026-12-30T20:59:59.999Z",
    "publishedAt": null,
    "rejectionReason": null,
    "changeRequestNotes": null,
    "stoppedAt": null,
    "stoppedBy": null,
    "stopReason": null,
    "canMerchantReactivate": false,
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
    "reviews": [],
    "createdAt": "2026-12-23T08:00:00.000Z",
    "updatedAt": "2026-12-23T08:00:00.000Z"
  },
  "message": "تم إنشاء العرض وإرساله للمراجعة الإدارية بنجاح"
}
```
- **رموز الأخطاء:**
  - `400 VALIDATION_ERROR`: نقص حقول، أو تمرير `discountPercentage` أو `businessCategoryId` يدوياً.
  - `400 MAX_ACTIVE_OFFERS_REACHED`: تجاوز السقف الوقائي للعروض النشطة (`OPEN-16`).
  - `400 DISCOUNTED_PRICE_MUST_BE_LOWER` / `400 INVALID_ORIGINAL_PRICE` / `400 INVALID_DISCOUNTED_PRICE`.
  - `400 END_DATE_BEFORE_START_DATE` / `400 END_DATE_IN_PAST` / `400 INVALID_START_DATE` / `400 INVALID_END_DATE`.
  - `400 INVALID_OFFER_IMAGES_COUNT` / `400 DUPLICATE_OFFER_IMAGE` / `400 MULTIPLE_PRIMARY_IMAGES`.
  - `400 INVALID_MEDIA_ASSET` / `403 MEDIA_ASSET_FORBIDDEN` / `400 DISTRICT_GOVERNORATE_MISMATCH`.
  - `403 MERCHANT_NOT_APPROVED`.

---

### 3.3 عرض قائمة عروضي (`FR-TRK-01` / `OPEN-14`)
- **Endpoint:** `GET /api/v1/merchant/offers`
- **Query Params (اختيارية):** `status`, `search`, `page` (افتراضي `1`), `limit` (افتراضي `20`، حد أقصى `50`)
- **Success (`200 OK`):** يُرجع `items`، و`stats` (`pending`, `approved`, `changesRequested`, `rejected`, `stopped`, `expired`, `total`, `maxActiveOffersPerMerchant`, `remainingSlots`)، و`meta`.

---

### 3.4 تفاصيل عرض محدد للتاجر (`FR-TRK-01`, `FR-TRK-02`, `AMB-03`)
- **Endpoint:** `GET /api/v1/merchant/offers/:offerId`
- **Success (`200 OK`):** `{ "success": true, "data": { "...OfferObject..." } }`
- **رموز الأخطاء:** `404 OFFER_NOT_FOUND`, `403 OFFER_OWNERSHIP_FORBIDDEN`.

---

### 3.5 تعديل عرض (`FR-OFF-06`, `OPEN-03`, `OPEN-04`, `OPEN-05`)
- **Endpoint:** `PATCH /api/v1/merchant/offers/:offerId`
- **السلوك المعتمد (`OPEN-03`):**
  - التعديل متاح في حالات `PENDING`, `APPROVED`, `CHANGES_REQUESTED`, `REJECTED`.
  - أي تعديل (بما في ذلك تعديل عرض `APPROVED`) يُحدّث العرض مباشرة ويُحوّله إلى حالة `PENDING` (`isPublished = false` — يُخفى مؤقتاً حتى توافق الإدارة)، مع إعادة حساب `discountPercentage` وتصفير `rejectionReason` و`changeRequestNotes`.
- **Request Body (أي حقل أو أكثر من حقول العرض):**
```json
{
  "discountedPrice": 6000,
  "terms": "يسري العرض في جميع الفروع حتى نهاية الشهر"
}
```
- **Success (`200 OK`):** يُرجع العرض المحدّث بحالة `PENDING` و`isPublished: false`.
- **رموز الأخطاء:** `400 NO_UPDATE_FIELDS`, `400 OFFER_NOT_EDITABLE`, `400 MAX_ACTIVE_OFFERS_REACHED` (عند إعادة تقديم عرض مرفوض فوق السقف), `400 DISCOUNTED_PRICE_MUST_BE_LOWER`, `403 OFFER_OWNERSHIP_FORBIDDEN`, `404 OFFER_NOT_FOUND`.

---

### 3.6 إيقاف عرض مؤقتاً بواسطة التاجر (`FR-OFF-07`, `OPEN-06`)
- **Endpoint:** `POST /api/v1/merchant/offers/:offerId/stop`
- **Request Body (اختياري):**
```json
{
  "reason": "نفاد الكمية مؤقتاً"
}
```
- **Success (`200 OK`):** تتحول الحالة إلى `STOPPED` مع `stoppedBy: "MERCHANT"` و`canMerchantReactivate: true` و`isPublished: false`.
- **رموز الأخطاء:** `400 OFFER_ALREADY_STOPPED`, `400 OFFER_EXPIRED`, `400 OFFER_NOT_STOPPABLE`, `403 OFFER_OWNERSHIP_FORBIDDEN`, `404 OFFER_NOT_FOUND`.

---

### 3.7 إعادة تفعيل عرض أوقفه التاجر (`OPEN-06`)
- **Endpoint:** `POST /api/v1/merchant/offers/:offerId/reactivate`
- **الوصف:** مسموح **فقط** إذا كان `stoppedBy === "MERCHANT"` ولم ينتهِ `endsAt` وكان التاجر ضمن سقف العروض النشطة (`OPEN-16`).
- **Success (`200 OK`):** يعود العرض إلى `APPROVED` (إن كان قد اعتُمد مسبقاً) أو `PENDING`.
- **رموز الأخطاء:**
  - `403 OFFER_STOPPED_BY_ADMIN`: تم إيقاف العرض نهائياً بقرار إداري ولا يمكن إعادة تفعيله.
  - `400 OFFER_EXPIRED` / `400 OFFER_NOT_STOPPED` / `400 MAX_ACTIVE_OFFERS_REACHED`.
  - `403 OFFER_OWNERSHIP_FORBIDDEN` / `404 OFFER_NOT_FOUND`.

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

### 4.2 قائمة العروض وقائمة المراجعة الإدارية (`FR-ADM-01`)
- **Endpoint:** `GET /api/v1/admin/offers`
- **Permission:** `admin.offers.review`
- **Query Params (اختيارية):** `status`, `merchantProfileId`, `governorateId`, `businessCategoryId`, `search`, `page`, `limit`
- **Success (`200 OK`):** استجابة `Paginated` تحوي `items` و`meta`.

### 4.3 تفاصيل عرض للمراجعة الإدارية (`FR-ADM-02`)
- **Endpoint:** `GET /api/v1/admin/offers/:offerId`
- **Permission:** `admin.offers.review`
- **Success (`200 OK`):** تفاصيل العرض الكاملة + بيانات التاجر + الصور + سجل المراجعات `reviews`.
- **رموز الأخطاء:** `404 OFFER_NOT_FOUND`, `403 FORBIDDEN_ROLE`.

### 4.4 اعتماد عرض (`FR-ADM-03`, `AC-07`, `OPEN-15`)
- **Endpoint:** `POST /api/v1/admin/offers/:offerId/approve`
- **Permission:** `admin.offers.review`
- **Request Body (اختياري):** `{ "note": "تمت المراجعة والاعتماد", "expectedVersion": 1 }`
- **رموز الأخطاء:** `400 OFFER_NOT_PENDING_REVIEW`, `400 OFFER_EXPIRED`, `409 OFFER_STATE_CONFLICT`, `404 OFFER_NOT_FOUND`.

### 4.5 رفض عرض مع سبب إلزامي (`FR-ADM-04`, `BR-07`, `AC-08`)
- **Endpoint:** `POST /api/v1/admin/offers/:offerId/reject`
- **Permission:** `admin.offers.review`
- **Request Body (`reason` إلزامي):** `{ "reason": "الصورة غير واضحة", "expectedVersion": 1 }`
- **رموز الأخطاء:** `400 VALIDATION_ERROR`, `400 OFFER_NOT_PENDING_REVIEW`, `409 OFFER_STATE_CONFLICT`, `404 OFFER_NOT_FOUND`.

### 4.6 طلب تعديل من التاجر مع ملاحظات إلزامية (`FR-ADM-05`, `OPEN-05`, `AC-09`)
- **Endpoint:** `POST /api/v1/admin/offers/:offerId/request-changes`
- **Permission:** `admin.offers.review`
- **Request Body (`notes` إلزامي):** `{ "notes": "يرجى توضيح الشروط", "expectedVersion": 1 }`
- **رموز الأخطاء:** `400 VALIDATION_ERROR`, `400 OFFER_NOT_PENDING_REVIEW`, `409 OFFER_STATE_CONFLICT`, `404 OFFER_NOT_FOUND`.

### 4.7 الإيقاف الإداري النهائي لعرض (`OPEN-06`)
- **Endpoint:** `POST /api/v1/admin/offers/:offerId/stop`
- **Permission:** `admin.offers.moderate`
- **Request Body (`reason` إلزامي):** `{ "reason": "مخالفة سياسة المحتوى التجاري" }`
- **السلوك:** يحوّل العرض نهائياً إلى `STOPPED` مع `stoppedBy: "ADMIN"` و`canMerchantReactivate: false` ويسجل قرار `ADMIN_STOP`.
- **رموز الأخطاء:** `400 VALIDATION_ERROR`, `400 OFFER_ALREADY_STOPPED`, `400 OFFER_EXPIRED`, `404 OFFER_NOT_FOUND`.

### 4.8 سجل التدقيق والمراجعات الإدارية للعروض (`OPEN-15`, `NFR-05`)
- **Endpoint:** `GET /api/v1/admin/offer-reviews`
- **Permission:** `admin.reviews.read`
- **Query Params (اختيارية):** `offerId`, `reviewerUserId`, `decision`, `page`, `limit`
- **Success (`200 OK`):** قائمة `Paginated` غير قابلة للتعديل بجميع قرارات الإدارة.

---

## 5. ملخص رموز الأخطاء الخاصة بـ FEAT-002

| HTTP | Error Code | المعنى |
|---|---|---|
| `400` | `DISCOUNTED_PRICE_MUST_BE_LOWER` | السعر الجديد مساوٍ للسعر السابق أو أعلى منه |
| `400` | `INVALID_ORIGINAL_PRICE` / `INVALID_DISCOUNTED_PRICE` | السعر صفر أو سالب أو غير رقمي |
| `400` | `END_DATE_BEFORE_START_DATE` / `END_DATE_IN_PAST` | تاريخ النهاية قبل البداية أو في الماضي |
| `400` | `MAX_ACTIVE_OFFERS_REACHED` | تجاوز السقف الوقائي للعروض النشطة (`OPEN-16`) |
| `400` | `INVALID_OFFER_IMAGES_COUNT` / `TOO_MANY_IMAGES` | عدد الصور خارج النطاق (1–5) |
| `400` | `DUPLICATE_OFFER_IMAGE` / `MULTIPLE_PRIMARY_IMAGES` | صورة مكررة أو أكثر من صورة رئيسية |
| `400` | `OFFER_NOT_EDITABLE` / `NO_UPDATE_FIELDS` | العرض متوقف/منتهي أو لم تُرسل حقول للتعديل |
| `400` | `OFFER_NOT_PENDING_REVIEW` | العرض ليس في حالة انتظار المراجعة |
| `400` | `OFFER_ALREADY_STOPPED` / `OFFER_NOT_STOPPED` / `OFFER_NOT_STOPPABLE` | انتقال حالة غير صالح للإيقاف أو إعادة التفعيل |
| `400` | `OFFER_EXPIRED` | انتهت مدة العرض ولا يمكن اعتماده أو إعادة تفعيله |
| `403` | `MERCHANT_NOT_APPROVED` | الحساب ليس لتاجر نشط ومعتمد |
| `403` | `OFFER_OWNERSHIP_FORBIDDEN` | محاولة الوصول أو تعديل أو إيقاف عرض تاجر آخر |
| `403` | `OFFER_STOPPED_BY_ADMIN` | العرض أوقفته الإدارة نهائياً ولا يمكن للتاجر إعادة تفعيله |
| `403` | `MEDIA_ASSET_FORBIDDEN` | محاولة ربط صورة مملوكة لمستخدم آخر |
| `404` | `OFFER_NOT_FOUND` | العرض غير موجود |
| `409` | `OFFER_STATE_CONFLICT` | تضارب قرار متزامن على نفس العرض |
