/* eslint-disable @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access */
import { rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { GlobalExceptionFilter } from '../src/common/errors/global-exception.filter';
import { GoogleTokenVerifierService } from '../src/modules/auth/google-token-verifier.service';
import { PrismaService } from '../src/prisma/prisma.service';

// Minimal valid 1x1 PNG binary buffer (passes PNG magic byte validation)
const VALID_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d49444154789c6360000000020001e221bc330000000049454e44ae426082',
  'hex',
);

interface ApiBody<T = any> {
  success: boolean;
  data: T;
  message?: string;
  error?: { code: string; message: string; details: unknown };
}

describe('FEAT-002 Full Live E2E Suite (Offers, Revisions, Moderation & Expiry)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const runSuffix = Date.now().toString(36);
  const merchant1Email = `e2e.f2.m1.${runSuffix}@example.com`;
  const merchant2Email = `e2e.f2.m2.${runSuffix}@example.com`;
  const consumerEmail = `e2e.f2.c1.${runSuffix}@example.com`;
  const seedAdminEmail =
    process.env['SEED_ADMIN_EMAIL'] ?? 'admin@discounts.ye';

  let adminToken = '';
  let consumerToken = '';
  let merchant1Token = '';
  let merchant2Token = '';

  let consumerUserId = '';
  let merchant1UserId = '';
  let merchant2UserId = '';
  let merchant1ProfileId = '';
  let merchant2ProfileId = '';

  let categoryId = '';
  let governorateId = '';
  let districtId = '';

  let merchant1AssetIds: string[] = [];
  let merchant2AssetId = '';

  let offer1Id = '';
  let offer2Id = '';
  let expiredOfferId = '';

  const uploadedStorageKeys: string[] = [];

  async function loginViaEmailChallenge(
    email: string,
    role?: 'CONSUMER' | 'MERCHANT',
    isAdmin = false,
  ): Promise<{ accessToken: string; userId: string }> {
    const reqEndpoint = isAdmin
      ? '/api/v1/auth/admin/email/request'
      : '/api/v1/auth/email/request';

    const reqRes = await request(app.getHttpServer())
      .post(reqEndpoint)
      .send(isAdmin ? { email } : { email, role })
      .expect(200);

    const token = (reqRes.body as ApiBody).data.devVerification.token as string;

    const verifyRes = await request(app.getHttpServer())
      .post('/api/v1/auth/email/verify')
      .send({ token })
      .expect(200);

    const data = (verifyRes.body as ApiBody).data;
    return {
      accessToken: data.accessToken as string,
      userId: data.user.id as string,
    };
  }

  async function onboardAndApproveMerchant(
    token: string,
    businessName: string,
  ): Promise<{ merchantProfileId: string; businessImageId: string }> {
    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/media/upload')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', VALID_PNG_BUFFER, {
        filename: 'store.png',
        contentType: 'image/png',
      })
      .expect(201);

    const businessImageId = (uploadRes.body as ApiBody).data.id as string;

    await request(app.getHttpServer())
      .post('/api/v1/merchant/submission/submit')
      .set('Authorization', `Bearer ${token}`)
      .send({
        businessName,
        businessCategoryId: categoryId,
        governorateId,
        districtId,
        detailedAddress: 'شارع حدة - جولة المصباحي',
        contactPhone: '777111222',
        whatsappPhone: '777111222',
        businessImageAssetId: businessImageId,
      })
      .expect(200);

    const profileRes = await request(app.getHttpServer())
      .get('/api/v1/merchant/profile')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    const merchantProfileId = (profileRes.body as ApiBody).data.profile
      .id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/admin/merchants/${merchantProfileId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ note: 'معتمد لاختبار FEAT-002' })
      .expect(200);

    return { merchantProfileId, businessImageId };
  }

  beforeAll(async () => {
    process.env['EXPOSE_DEV_AUTH_TOKEN'] = 'true';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .overrideProvider(GoogleTokenVerifierService)
      .useValue({ verifyIdToken: jest.fn() })
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['/'] });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();

    prisma = app.get(PrismaService);

    // Fetch seeded reference data
    const cat = await prisma.businessCategory.findFirstOrThrow({
      where: { isActive: true },
    });
    const gov = await prisma.governorate.findFirstOrThrow({
      where: { isActive: true },
      include: { districts: { where: { isActive: true }, take: 1 } },
    });
    categoryId = cat.id;
    governorateId = gov.id;
    districtId = gov.districts[0].id;

    // 1. Login seeded admin
    const adminAuth = await loginViaEmailChallenge(
      seedAdminEmail,
      undefined,
      true,
    );
    adminToken = adminAuth.accessToken;

    // 2. Register consumer
    const consumerAuth = await loginViaEmailChallenge(
      consumerEmail,
      'CONSUMER',
    );
    consumerToken = consumerAuth.accessToken;
    consumerUserId = consumerAuth.userId;

    // 3. Register & approve Merchant 1 and Merchant 2
    const m1Auth = await loginViaEmailChallenge(merchant1Email, 'MERCHANT');
    merchant1Token = m1Auth.accessToken;
    merchant1UserId = m1Auth.userId;
    const m1 = await onboardAndApproveMerchant(
      merchant1Token,
      `متجر الميزة الثانية 1 ${runSuffix}`,
    );
    merchant1ProfileId = m1.merchantProfileId;

    const m2Auth = await loginViaEmailChallenge(merchant2Email, 'MERCHANT');
    merchant2Token = m2Auth.accessToken;
    merchant2UserId = m2Auth.userId;
    const m2 = await onboardAndApproveMerchant(
      merchant2Token,
      `متجر الميزة الثانية 2 ${runSuffix}`,
    );
    merchant2ProfileId = m2.merchantProfileId;
  });

  afterAll(async () => {
    const userIds = [consumerUserId, merchant1UserId, merchant2UserId].filter(
      Boolean,
    );
    const merchantProfileIds = [merchant1ProfileId, merchant2ProfileId].filter(
      Boolean,
    );

    if (merchantProfileIds.length > 0) {
      const offers = await prisma.offer.findMany({
        where: { merchantProfileId: { in: merchantProfileIds } },
        select: { id: true },
      });
      const offerIds = offers.map((o) => o.id);

      if (offerIds.length > 0) {
        await prisma.offerReview.deleteMany({
          where: { offerId: { in: offerIds } },
        });
        await prisma.offerRevisionImage.deleteMany({
          where: { revision: { offerId: { in: offerIds } } },
        });
        await prisma.offerRevision.deleteMany({
          where: { offerId: { in: offerIds } },
        });
        await prisma.offerImage.deleteMany({
          where: { offerId: { in: offerIds } },
        });
        await prisma.offer.deleteMany({
          where: { id: { in: offerIds } },
        });
      }

      await prisma.merchantReview.deleteMany({
        where: { merchantProfileId: { in: merchantProfileIds } },
      });
      await prisma.merchantSubmission.deleteMany({
        where: { merchantProfileId: { in: merchantProfileIds } },
      });
      await prisma.merchantProfile.deleteMany({
        where: { id: { in: merchantProfileIds } },
      });
    }

    if (userIds.length > 0) {
      const assets = await prisma.mediaAsset.findMany({
        where: { ownerUserId: { in: userIds } },
        select: { storageKey: true },
      });
      uploadedStorageKeys.push(...assets.map((a) => a.storageKey));

      await prisma.refreshToken.deleteMany({
        where: { session: { userId: { in: userIds } } },
      });
      await prisma.userSession.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.authChallenge.deleteMany({
        where: {
          OR: [
            { userId: { in: userIds } },
            {
              emailNormalized: {
                in: [merchant1Email, merchant2Email, consumerEmail],
              },
            },
          ],
        },
      });
      await prisma.authIdentity.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.userProfile.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.mediaAsset.deleteMany({
        where: { ownerUserId: { in: userIds } },
      });
      await prisma.userRole.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: userIds } },
      });
    }

    const uploadDir = resolve(
      process.cwd(),
      process.env['UPLOAD_DIR'] ?? 'uploads',
    );
    for (const key of uploadedStorageKeys) {
      await rm(join(uploadDir, key), { force: true }).catch(() => undefined);
    }

    await app.close();
  });

  // ==========================================
  // 1. ELIGIBILITY & MULTI-IMAGE UPLOAD
  // ==========================================

  it('AC-02: blocks consumer (non-approved merchant) from accessing merchant offers endpoints', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/merchant/offers')
      .set('Authorization', `Bearer ${consumerToken}`)
      .expect(403);

    expect((res.body as ApiBody).error?.code).toBe('MERCHANT_NOT_APPROVED');
  });

  it('AC-03 / OPEN-08: uploads multiple images (2 images) via POST /api/v1/media/upload-multiple', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/media/upload-multiple')
      .set('Authorization', `Bearer ${merchant1Token}`)
      .attach('files', VALID_PNG_BUFFER, {
        filename: 'offer-1.png',
        contentType: 'image/png',
      })
      .attach('files', VALID_PNG_BUFFER, {
        filename: 'offer-2.png',
        contentType: 'image/png',
      })
      .expect(201);

    const body = res.body as ApiBody<Array<{ id: string }>>;
    expect(body.success).toBe(true);
    expect(body.data).toHaveLength(2);
    merchant1AssetIds = body.data.map((a) => a.id);

    // Also upload 1 image for merchant 2
    const m2Upload = await request(app.getHttpServer())
      .post('/api/v1/media/upload')
      .set('Authorization', `Bearer ${merchant2Token}`)
      .attach('file', VALID_PNG_BUFFER, {
        filename: 'm2.png',
        contentType: 'image/png',
      })
      .expect(201);
    merchant2AssetId = (m2Upload.body as ApiBody).data.id as string;
  });

  it('FR-OFF-05 / AMB-05: fetches creation defaults prefilled from MerchantProfile', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/merchant/offers/defaults')
      .set('Authorization', `Bearer ${merchant1Token}`)
      .expect(200);

    const data = (res.body as ApiBody).data;
    expect(data.location.governorate.id).toBe(governorateId);
    expect(data.location.district.id).toBe(districtId);
    expect(data.limits.maxImages).toBe(5);
  });

  // ==========================================
  // 2. OFFER CREATION, PRICE & DISCOUNT VALIDATION
  // ==========================================

  it('AC-05: rejects discountedPrice >= originalPrice and manual discountPercentage injection', async () => {
    const startsAt = new Date(Date.now() - 60_000).toISOString();
    const endsAt = new Date(Date.now() + 7 * 86400_000).toISOString();

    const equalPriceRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/offers')
      .set('Authorization', `Bearer ${merchant1Token}`)
      .send({
        title: 'عرض سعر متساوي مرفوض',
        description: 'وصف اختبار لرفض السعر المساوي للسعر السابق',
        originalPrice: 10000,
        discountedPrice: 10000,
        startsAt,
        endsAt,
        images: [{ mediaAssetId: merchant1AssetIds[0] }],
      })
      .expect(400);

    expect((equalPriceRes.body as ApiBody).error?.code).toBe(
      'DISCOUNTED_PRICE_MUST_BE_LOWER',
    );

    // Manual discountPercentage must be rejected by forbidNonWhitelisted
    await request(app.getHttpServer())
      .post('/api/v1/merchant/offers')
      .set('Authorization', `Bearer ${merchant1Token}`)
      .send({
        title: 'عرض يحاول حقن نسبة الخصم',
        description: 'وصف اختبار لمنع إدخال نسبة الخصم يدوياً',
        originalPrice: 10000,
        discountedPrice: 7500,
        discountPercentage: 90,
        startsAt,
        endsAt,
        images: [{ mediaAssetId: merchant1AssetIds[0] }],
      })
      .expect(400);
  });

  it('AC-01, AC-03, AC-04, AC-12: creates offer in PENDING status with auto-filled location & 25% discount', async () => {
    const startsAt = new Date(Date.now() - 60_000).toISOString();
    const endsAt = new Date(Date.now() + 7 * 86400_000).toISOString();

    const res = await request(app.getHttpServer())
      .post('/api/v1/merchant/offers')
      .set('Authorization', `Bearer ${merchant1Token}`)
      .send({
        title: 'خصم 25% على الوجبات العائلية',
        description:
          'استمتع بخصم حقيقي بنسبة 25% على جميع الوجبات العائلية طوال الأسبوع',
        originalPrice: 10000,
        discountedPrice: 7500,
        terms: 'العرض ساري للطلبات داخل المطعم فقط',
        startsAt,
        endsAt,
        images: [
          { mediaAssetId: merchant1AssetIds[0], isPrimary: true, sortOrder: 0 },
          {
            mediaAssetId: merchant1AssetIds[1],
            isPrimary: false,
            sortOrder: 1,
          },
        ],
      })
      .expect(201);

    const offer = (res.body as ApiBody).data;
    offer1Id = offer.id as string;

    expect(offer.status).toBe('PENDING');
    expect(offer.isPublished).toBe(false);
    expect(offer.discountPercentage).toBe(25);
    expect(offer.currency).toBe('YER');
    expect(offer.images).toHaveLength(2);
    expect(offer.location.governorate.id).toBe(governorateId);
    expect(offer.location.district.id).toBe(districtId);
  });

  it('AC-02: prevents Merchant 2 from viewing, editing, or stopping Merchant 1 offer (403)', async () => {
    const getRes = await request(app.getHttpServer())
      .get(`/api/v1/merchant/offers/${offer1Id}`)
      .set('Authorization', `Bearer ${merchant2Token}`)
      .expect(403);
    expect((getRes.body as ApiBody).error?.code).toBe(
      'OFFER_OWNERSHIP_FORBIDDEN',
    );

    await request(app.getHttpServer())
      .patch(`/api/v1/merchant/offers/${offer1Id}`)
      .set('Authorization', `Bearer ${merchant2Token}`)
      .send({ title: 'محاولة تعديل غير مصرح بها' })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/merchant/offers/${offer1Id}/stop`)
      .set('Authorization', `Bearer ${merchant2Token}`)
      .send({})
      .expect(403);
  });

  // ==========================================
  // 3. ADMIN MODERATION (REQUEST CHANGES, APPROVE, REJECT, EDIT REVISIONS)
  // ==========================================

  it('AC-14: blocks non-admin from calling admin offer moderation endpoints', async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/admin/offers/${offer1Id}/approve`)
      .set('Authorization', `Bearer ${merchant1Token}`)
      .send({})
      .expect(403);
  });

  it('AC-09 / OPEN-05: admin requests changes -> status CHANGES_REQUESTED -> merchant edits & resubmits -> PENDING', async () => {
    const reqChangesRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/offers/${offer1Id}/request-changes`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notes: 'يرجى توضيح ساعات سريان العرض في الشروط' })
      .expect(200);

    expect((reqChangesRes.body as ApiBody).data.status).toBe(
      'CHANGES_REQUESTED',
    );
    expect((reqChangesRes.body as ApiBody).data.changeRequestNotes).toContain(
      'ساعات سريان العرض',
    );

    const resubmitRes = await request(app.getHttpServer())
      .patch(`/api/v1/merchant/offers/${offer1Id}`)
      .set('Authorization', `Bearer ${merchant1Token}`)
      .send({
        terms: 'العرض ساري من الساعة 12 ظهراً حتى 10 مساءً داخل المطعم فقط',
      })
      .expect(200);

    expect((resubmitRes.body as ApiBody).data.status).toBe('PENDING');
    expect((resubmitRes.body as ApiBody).data.changeRequestNotes).toBeNull();
  });

  it('AC-07: admin approves offer -> status APPROVED & isPublished = true', async () => {
    const approveRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/offers/${offer1Id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ note: 'تمت المراجعة والاعتماد' })
      .expect(200);

    const offer = (approveRes.body as ApiBody).data;
    expect(offer.status).toBe('APPROVED');
    expect(offer.isPublished).toBe(true);
    expect(offer.visibilityStatus).toBe('LIVE');
  });

  it('AC-10 / OPEN-03: editing APPROVED offer keeps original live while revision awaits Admin review, then admin approves edit', async () => {
    const editRes = await request(app.getHttpServer())
      .patch(`/api/v1/merchant/offers/${offer1Id}`)
      .set('Authorization', `Bearer ${merchant1Token}`)
      .send({
        discountedPrice: 6000,
        terms: 'العرض ساري طوال اليوم لجميع الفروع',
      })
      .expect(200);

    const offerDuringReview = (editRes.body as ApiBody).data;
    // Live offer stays APPROVED with old price 7500 (25%)
    expect(offerDuringReview.status).toBe('APPROVED');
    expect(offerDuringReview.isPublished).toBe(true);
    expect(offerDuringReview.discountedPrice).toBe(7500);
    expect(offerDuringReview.discountPercentage).toBe(25);
    expect(offerDuringReview.hasPendingEdit).toBe(true);
    // Pending revision carries new price 6000 (40%)
    expect(offerDuringReview.pendingRevision.status).toBe('PENDING');
    expect(offerDuringReview.pendingRevision.discountedPrice).toBe(6000);
    expect(offerDuringReview.pendingRevision.discountPercentage).toBe(40);

    // Admin approves the pending edit
    const approveEditRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/offers/${offer1Id}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ note: 'اعتماد تعديل السعر' })
      .expect(200);

    const offerAfterEditApproval = (approveEditRes.body as ApiBody).data;
    expect(offerAfterEditApproval.status).toBe('APPROVED');
    expect(offerAfterEditApproval.discountedPrice).toBe(6000);
    expect(offerAfterEditApproval.discountPercentage).toBe(40);
    expect(offerAfterEditApproval.hasPendingEdit).toBe(false);
  });

  it('AC-08: admin rejects a second offer with mandatory reason and merchant sees it in details', async () => {
    const startsAt = new Date(Date.now() - 60_000).toISOString();
    const endsAt = new Date(Date.now() + 5 * 86400_000).toISOString();

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/offers')
      .set('Authorization', `Bearer ${merchant2Token}`)
      .send({
        title: 'عرض ترويجي تجريبي للرفض',
        description:
          'هذا العرض مخصص للتحقق من مسار الرفض الإداري وإظهار السبب للتاجر',
        originalPrice: 5000,
        discountedPrice: 4000,
        startsAt,
        endsAt,
        images: [{ mediaAssetId: merchant2AssetId }],
      })
      .expect(201);

    offer2Id = (createRes.body as ApiBody).data.id as string;

    // Missing reason must fail 400
    await request(app.getHttpServer())
      .post(`/api/v1/admin/offers/${offer2Id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(400);

    await request(app.getHttpServer())
      .post(`/api/v1/admin/offers/${offer2Id}/reject`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'الصورة المرفقة غير واضحة وتخالف سياسة الجودة' })
      .expect(200);

    const merchantDetailRes = await request(app.getHttpServer())
      .get(`/api/v1/merchant/offers/${offer2Id}`)
      .set('Authorization', `Bearer ${merchant2Token}`)
      .expect(200);

    expect((merchantDetailRes.body as ApiBody).data.status).toBe('REJECTED');
    expect((merchantDetailRes.body as ApiBody).data.rejectionReason).toContain(
      'الصورة المرفقة غير واضحة',
    );
  });

  // ==========================================
  // 4. STOP, ADMIN STOP, REACTIVATE, AUTO-EXPIRY & AUDIT LOG
  // ==========================================

  it('AC-11 / OPEN-06: merchant stop is permanent (cannot edit stopped offer); admin can stop and reactivate', async () => {
    // Merchant stops offer1 permanently
    const stopRes = await request(app.getHttpServer())
      .post(`/api/v1/merchant/offers/${offer1Id}/stop`)
      .set('Authorization', `Bearer ${merchant1Token}`)
      .send({ reason: 'نفاد الكمية نهائياً' })
      .expect(200);
    expect((stopRes.body as ApiBody).data.status).toBe('STOPPED');
    expect((stopRes.body as ApiBody).data.isPublished).toBe(false);

    // Merchant cannot edit a stopped offer
    const editStoppedRes = await request(app.getHttpServer())
      .patch(`/api/v1/merchant/offers/${offer1Id}`)
      .set('Authorization', `Bearer ${merchant1Token}`)
      .send({ title: 'محاولة تعديل عرض متوقف' })
      .expect(400);
    expect((editStoppedRes.body as ApiBody).error?.code).toBe(
      'OFFER_NOT_EDITABLE',
    );

    // Admin reactivates it, then admin force-stops and reactivates
    const adminReactivateRes1 = await request(app.getHttpServer())
      .post(`/api/v1/admin/offers/${offer1Id}/reactivate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'إعادة تفعيل إدارية' })
      .expect(200);
    expect((adminReactivateRes1.body as ApiBody).data.status).toBe('APPROVED');

    const adminStopRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/offers/${offer1Id}/stop`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'مراجعة إدارية للأسعار' })
      .expect(200);
    expect((adminStopRes.body as ApiBody).data.status).toBe('STOPPED');
    expect((adminStopRes.body as ApiBody).data.stoppedByRole).toBe('ADMIN');

    const adminReactivateRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/offers/${offer1Id}/reactivate`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'انتهت المراجعة والأسعار سليمة' })
      .expect(200);
    expect((adminReactivateRes.body as ApiBody).data.status).toBe('APPROVED');
  });

  it('AC-13 / FR-PUB-03: auto-expires offers once endsAt has passed', async () => {
    const startsAt = new Date(Date.now() - 60_000).toISOString();
    const endsAt = new Date(Date.now() + 2 * 86400_000).toISOString();

    const createRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/offers')
      .set('Authorization', `Bearer ${merchant1Token}`)
      .send({
        title: 'عرض سينتهي تلقائياً للاختبار',
        description:
          'عرض مخصص لاختبار الانتهاء التلقائي فور بلوغ تاريخ النهاية',
        originalPrice: 8000,
        discountedPrice: 6000,
        startsAt,
        endsAt,
        images: [{ mediaAssetId: merchant1AssetIds[0] }],
      })
      .expect(201);

    expiredOfferId = (createRes.body as ApiBody).data.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/admin/offers/${expiredOfferId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({})
      .expect(200);

    // Move endsAt into the past directly in DB to simulate passage of time
    await prisma.offer.update({
      where: { id: expiredOfferId },
      data: {
        startsAt: new Date(Date.now() - 3600_000),
        endsAt: new Date(Date.now() - 1000),
      },
    });

    const detailRes = await request(app.getHttpServer())
      .get(`/api/v1/merchant/offers/${expiredOfferId}`)
      .set('Authorization', `Bearer ${merchant1Token}`)
      .expect(200);

    expect((detailRes.body as ApiBody).data.status).toBe('EXPIRED');
    expect((detailRes.body as ApiBody).data.isPublished).toBe(false);
    expect((detailRes.body as ApiBody).data.expiredAt).not.toBeNull();
  });

  it('AC-06 / OPEN-14 / OPEN-15: verifies merchant list stats, admin KPIs, and immutable offer-reviews audit log', async () => {
    const merchantListRes = await request(app.getHttpServer())
      .get('/api/v1/merchant/offers')
      .set('Authorization', `Bearer ${merchant1Token}`)
      .expect(200);

    const mData = (merchantListRes.body as ApiBody).data;
    expect(mData.items.length).toBeGreaterThanOrEqual(2);
    expect(mData.stats.approved).toBeGreaterThanOrEqual(1);
    expect(mData.stats.expired).toBeGreaterThanOrEqual(1);

    const statsRes = await request(app.getHttpServer())
      .get('/api/v1/admin/offers/stats')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect((statsRes.body as ApiBody).data.total).toBeGreaterThanOrEqual(3);

    const adminListRes = await request(app.getHttpServer())
      .get('/api/v1/admin/offers?page=1&limit=10')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (adminListRes.body as ApiBody).data.items.length,
    ).toBeGreaterThanOrEqual(3);

    const reviewsRes = await request(app.getHttpServer())
      .get(`/api/v1/admin/offer-reviews?offerId=${offer1Id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const decisions = (
      (reviewsRes.body as ApiBody).data.items as Array<{ decision: string }>
    ).map((r) => r.decision);
    expect(decisions).toEqual(
      expect.arrayContaining([
        'REQUEST_CHANGES',
        'APPROVE',
        'APPROVE_EDIT',
        'ADMIN_STOP',
        'ADMIN_REACTIVATE',
      ]),
    );
  });
});
