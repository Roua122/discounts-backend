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

describe('FEAT-001 Full Live E2E Suite (All 37 Endpoints)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;

  const runSuffix = Date.now().toString(36);
  const consumerEmail = `e2e.consumer.${runSuffix}@example.com`;
  const googleEmail = `e2e.google.${runSuffix}@example.com`;
  const newAdminEmail = `e2e.mod.${runSuffix}@example.com`;
  const seedAdminEmail = process.env['SEED_ADMIN_EMAIL'] ?? 'admin@discounts.ye';

  const mockGoogleVerify = jest.fn();

  // State shared across sequential E2E flow
  let adminAccessToken = '';
  let consumerAccessToken = '';
  let consumerRefreshToken = '';
  let consumerUserId = '';
  let merchantProfileId = '';
  let mediaAssetId = '';

  let createdCategoryId = '';
  let createdGov1Id = '';
  let createdGov2Id = '';
  let createdDist1Id = '';
  let createdDist2Id = '';

  const uploadedStorageKeys: string[] = [];

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .overrideProvider(GoogleTokenVerifierService)
      .useValue({ verifyIdToken: mockGoogleVerify })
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
  });

  afterAll(async () => {
    // Clean up all test data created during E2E run in reverse FK order
    const testEmails = [consumerEmail, googleEmail, newAdminEmail];
    const testUsers = await prisma.user.findMany({
      where: { emailNormalized: { in: testEmails } },
      select: { id: true },
    });
    const testUserIds = testUsers.map((u) => u.id);

    if (testUserIds.length > 0) {
      const profiles = await prisma.merchantProfile.findMany({
        where: { userId: { in: testUserIds } },
        select: { id: true },
      });
      const profileIds = profiles.map((p) => p.id);

      if (profileIds.length > 0) {
        await prisma.merchantReview.deleteMany({
          where: { merchantProfileId: { in: profileIds } },
        });
        await prisma.merchantSubmission.deleteMany({
          where: { merchantProfileId: { in: profileIds } },
        });
        await prisma.merchantProfile.deleteMany({
          where: { id: { in: profileIds } },
        });
      }

      const sessions = await prisma.userSession.findMany({
        where: { userId: { in: testUserIds } },
        select: { id: true },
      });
      const sessionIds = sessions.map((s) => s.id);
      if (sessionIds.length > 0) {
        await prisma.refreshToken.updateMany({
          where: { sessionId: { in: sessionIds } },
          data: { replacedById: null, replacedBySessionId: null },
        });
        await prisma.refreshToken.deleteMany({
          where: { sessionId: { in: sessionIds } },
        });
        await prisma.userSession.deleteMany({
          where: { id: { in: sessionIds } },
        });
      }

      await prisma.authChallenge.deleteMany({
        where: { emailNormalized: { in: testEmails } },
      });
      await prisma.authIdentity.deleteMany({
        where: { userId: { in: testUserIds } },
      });
      await prisma.userProfile.deleteMany({
        where: { userId: { in: testUserIds } },
      });
      await prisma.mediaAsset.deleteMany({
        where: { ownerUserId: { in: testUserIds } },
      });
      await prisma.userRole.deleteMany({
        where: { userId: { in: testUserIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: testUserIds } },
      });
    }

    if (createdDist1Id || createdDist2Id) {
      await prisma.district.deleteMany({
        where: { id: { in: [createdDist1Id, createdDist2Id].filter(Boolean) } },
      });
    }
    if (createdGov1Id || createdGov2Id) {
      await prisma.governorate.deleteMany({
        where: { id: { in: [createdGov1Id, createdGov2Id].filter(Boolean) } },
      });
    }
    if (createdCategoryId) {
      await prisma.businessCategory.deleteMany({
        where: { id: createdCategoryId },
      });
    }

    // Clean up test admin challenges/sessions for seedAdmin created in this test
    const uploadDir = resolve(process.cwd(), process.env['UPLOAD_DIR'] ?? 'uploads');
    for (const key of uploadedStorageKeys) {
      await rm(join(uploadDir, key), { force: true }).catch(() => undefined);
    }

    await app.close();
  });

  // ==========================================================
  // 1. ADMIN LOGIN & ADMIN REFERENCE DATA CRUD
  // ==========================================================
  it('1. Admin login via /auth/admin/email/request + /auth/email/verify', async () => {
    const reqRes = await request(app.getHttpServer())
      .post('/api/v1/auth/admin/email/request')
      .send({ email: seedAdminEmail })
      .expect(200);

    const reqBody = reqRes.body as ApiBody<{
      devVerification: { token: string };
    }>;
    expect(reqBody.success).toBe(true);
    expect(reqBody.data.devVerification.token).toBeTruthy();

    const verRes = await request(app.getHttpServer())
      .post('/api/v1/auth/email/verify')
      .send({ token: reqBody.data.devVerification.token })
      .expect(200);

    const verBody = verRes.body as ApiBody<{
      nextStep: string;
      tokens: { accessToken: string };
      user: { selectedRole: string };
    }>;
    expect(verBody.data.nextStep).toBe('ADMIN_DASHBOARD');
    expect(verBody.data.user.selectedRole).toBe('ADMIN');
    adminAccessToken = verBody.data.tokens.accessToken;
  });

  it('2. Admin Reference Data CRUD (9 admin routes) + Public Reference Data (3 routes)', async () => {
    // Create category
    const catRes = await request(app.getHttpServer())
      .post('/api/v1/admin/reference/categories')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ nameAr: `تصنيف اختبار ${runSuffix}` })
      .expect(201);
    createdCategoryId = (catRes.body as ApiBody<{ id: string }>).data.id;

    // Update category
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/reference/categories/${createdCategoryId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ isActive: true })
      .expect(200);

    // List all categories (admin) & active categories (public)
    await request(app.getHttpServer())
      .get('/api/v1/admin/reference/categories')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/reference/categories')
      .expect(200);

    // Create 2 governorates (for mismatch testing AC-12)
    const gov1Res = await request(app.getHttpServer())
      .post('/api/v1/admin/reference/governorates')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ nameAr: `محافظة اختبار 1 ${runSuffix}` })
      .expect(201);
    createdGov1Id = (gov1Res.body as ApiBody<{ id: string }>).data.id;

    const gov2Res = await request(app.getHttpServer())
      .post('/api/v1/admin/reference/governorates')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ nameAr: `محافظة اختبار 2 ${runSuffix}` })
      .expect(201);
    createdGov2Id = (gov2Res.body as ApiBody<{ id: string }>).data.id;

    // Update governorate
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/reference/governorates/${createdGov1Id}`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ isActive: true })
      .expect(200);

    // List governorates (admin & public)
    await request(app.getHttpServer())
      .get('/api/v1/admin/reference/governorates')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/reference/governorates')
      .expect(200);

    // Create districts in gov1 & gov2
    const dist1Res = await request(app.getHttpServer())
      .post('/api/v1/admin/reference/districts')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ governorateId: createdGov1Id, nameAr: `مديرية 1 ${runSuffix}` })
      .expect(201);
    createdDist1Id = (dist1Res.body as ApiBody<{ id: string }>).data.id;

    const dist2Res = await request(app.getHttpServer())
      .post('/api/v1/admin/reference/districts')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ governorateId: createdGov2Id, nameAr: `مديرية 2 ${runSuffix}` })
      .expect(201);
    createdDist2Id = (dist2Res.body as ApiBody<{ id: string }>).data.id;

    // Update district
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/reference/districts/${createdDist1Id}`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ isActive: true })
      .expect(200);

    // List districts (admin & public)
    await request(app.getHttpServer())
      .get(`/api/v1/admin/reference/governorates/${createdGov1Id}/districts`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    const pubDistRes = await request(app.getHttpServer())
      .get(`/api/v1/reference/governorates/${createdGov1Id}/districts`)
      .expect(200);
    expect((pubDistRes.body as ApiBody<unknown[]>).data).toHaveLength(1);
  });

  // ==========================================================
  // 2. AUTH FLOWS (EMAIL, ROLE MISMATCH, GOOGLE, LINK, REFRESH, LOGOUT)
  // ==========================================================
  it('3. Email signup as CONSUMER (AC-01), single-use token check (AC-06), role mismatch check (AC-05)', async () => {
    // Reject ADMIN role on public signup
    await request(app.getHttpServer())
      .post('/api/v1/auth/email/request')
      .send({ email: consumerEmail, role: 'ADMIN' })
      .expect(400);

    // Request verification for CONSUMER
    const reqRes = await request(app.getHttpServer())
      .post('/api/v1/auth/email/request')
      .send({ email: consumerEmail, role: 'CONSUMER' })
      .expect(200);
    const token = (reqRes.body as ApiBody<{ devVerification: { token: string } }>)
      .data.devVerification.token;

    // Verify -> creates account
    const verRes = await request(app.getHttpServer())
      .post('/api/v1/auth/email/verify')
      .send({ token })
      .expect(200);
    const verData = (
      verRes.body as ApiBody<{
        isNewUser: boolean;
        nextStep: string;
        tokens: { accessToken: string; refreshToken: string };
        user: { id: string };
      }>
    ).data;
    expect(verData.isNewUser).toBe(true);
    expect(verData.nextStep).toBe('COMPLETE_PERSONAL_PROFILE');
    consumerAccessToken = verData.tokens.accessToken;
    consumerRefreshToken = verData.tokens.refreshToken;
    consumerUserId = verData.user.id;

    // Reusing the same token must fail (AC-06)
    const reuseRes = await request(app.getHttpServer())
      .post('/api/v1/auth/email/verify')
      .send({ token })
      .expect(400);
    expect((reuseRes.body as ApiBody).error?.code).toBe('INVALID_OR_EXPIRED_TOKEN');

    // Existing CONSUMER trying to login as MERCHANT before upgrading -> 403 ROLE_MISMATCH (AC-05)
    const wrongRoleReq = await request(app.getHttpServer())
      .post('/api/v1/auth/email/request')
      .send({ email: consumerEmail, role: 'MERCHANT' })
      .expect(200);
    const wrongRoleToken = (
      wrongRoleReq.body as ApiBody<{ devVerification: { token: string } }>
    ).data.devVerification.token;

    const wrongRoleVer = await request(app.getHttpServer())
      .post('/api/v1/auth/email/verify')
      .send({ token: wrongRoleToken })
      .expect(403);
    expect((wrongRoleVer.body as ApiBody).error?.code).toBe('ROLE_MISMATCH');
  });

  it('4. Google Auth signup (AC-02), conflict refusal (FR-AUTH-09), and authenticated Google link', async () => {
    // New Google user signup
    mockGoogleVerify.mockResolvedValueOnce({
      subject: `g-sub-${runSuffix}`,
      email: googleEmail,
      emailVerified: true,
      fullName: 'مستخدم جوجل',
    });

    const gRes = await request(app.getHttpServer())
      .post('/api/v1/auth/google')
      .send({ idToken: 'mock-valid-google-token', role: 'CONSUMER' })
      .expect(200);
    const gData = (
      gRes.body as ApiBody<{
        isNewUser: boolean;
        tokens: { accessToken: string };
      }>
    ).data;
    expect(gData.isNewUser).toBe(true);

    // Logout Google user and verify revoked session returns 401 (NFR-05 / UC-13)
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Authorization', `Bearer ${gData.tokens.accessToken}`)
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${gData.tokens.accessToken}`)
      .expect(401);

    // Attempting Google login with consumerEmail must refuse auto-link (409 ACCOUNT_LINK_REQUIRED)
    mockGoogleVerify.mockResolvedValueOnce({
      subject: `g-link-sub-${runSuffix}`,
      email: consumerEmail,
      emailVerified: true,
    });
    const conflictRes = await request(app.getHttpServer())
      .post('/api/v1/auth/google')
      .send({ idToken: 'mock-conflict-token', role: 'CONSUMER' })
      .expect(409);
    expect((conflictRes.body as ApiBody).error?.code).toBe('ACCOUNT_LINK_REQUIRED');

    // Authenticated consumer links Google after proving ownership
    mockGoogleVerify.mockResolvedValueOnce({
      subject: `g-link-sub-${runSuffix}`,
      email: consumerEmail,
      emailVerified: true,
    });
    await request(app.getHttpServer())
      .post('/api/v1/auth/google/link')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .send({ idToken: 'mock-link-token' })
      .expect(200);
  });

  it('5. Refresh token rotation & /auth/me', async () => {
    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: consumerRefreshToken })
      .expect(200);
    const rotated = (
      refreshRes.body as ApiBody<{ accessToken: string; refreshToken: string }>
    ).data;
    expect(rotated.accessToken).toBeTruthy();
    expect(rotated.refreshToken).not.toBe(consumerRefreshToken);
    consumerAccessToken = rotated.accessToken;
    consumerRefreshToken = rotated.refreshToken;

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(200);
    const meData = (
      meRes.body as ApiBody<{
        capabilities: { canUseConsumerFeatures: boolean; canRegisterAsMerchant: boolean; canCreateOffers: boolean };
      }>
    ).data;
    expect(meData.capabilities.canUseConsumerFeatures).toBe(true);
    expect(meData.capabilities.canRegisterAsMerchant).toBe(true);
    expect(meData.capabilities.canCreateOffers).toBe(false);
  });

  // ==========================================================
  // 3. MEDIA UPLOAD + PERSONAL PROFILE
  // ==========================================================
  it('6. Media upload & serve (2 routes) + Personal profile GET/PATCH (2 routes, AC-10)', async () => {
    // Reject spoofed file
    await request(app.getHttpServer())
      .post('/api/v1/media/upload')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .attach('file', Buffer.from('not-a-real-image-content'), {
        filename: 'fake.png',
        contentType: 'image/png',
      })
      .expect(400);

    // Upload valid PNG
    const uploadRes = await request(app.getHttpServer())
      .post('/api/v1/media/upload')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .attach('file', VALID_PNG_BUFFER, {
        filename: 'logo.png',
        contentType: 'image/png',
      })
      .expect(201);
    mediaAssetId = (uploadRes.body as ApiBody<{ id: string }>).data.id;

    const storedAsset = await prisma.mediaAsset.findUnique({
      where: { id: mediaAssetId },
      select: { storageKey: true },
    });
    if (storedAsset) uploadedStorageKeys.push(storedAsset.storageKey);

    // Serve uploaded media file
    const fileRes = await request(app.getHttpServer())
      .get(`/api/v1/media/${mediaAssetId}/file`)
      .expect(200);
    expect(fileRes.headers['content-type']).toContain('image/png');

    // Update personal profile directly with name + avatar + optional location (gov1/dist1)
    const patchRes = await request(app.getHttpServer())
      .patch('/api/v1/profile')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .send({
        fullName: 'أحمد المستهلك التاجر',
        avatarAssetId: mediaAssetId,
        governorateId: createdGov1Id,
        districtId: createdDist1Id,
      })
      .expect(200);
    expect((patchRes.body as ApiBody<{ fullName: string }>).data.fullName).toBe(
      'أحمد المستهلك التاجر',
    );
    expect(
      (patchRes.body as ApiBody<{ governorateId: string; districtId: string }>)
        .data.districtId,
    ).toBe(createdDist1Id);

    // Mismatched district on personal profile must fail (AC-12)
    await request(app.getHttpServer())
      .patch('/api/v1/profile')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .send({ governorateId: createdGov1Id, districtId: createdDist2Id })
      .expect(400);

    // Changing governorate without passing district resets district to null (FR-MD-02)
    const resetDistRes = await request(app.getHttpServer())
      .patch('/api/v1/profile')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .send({ governorateId: createdGov2Id })
      .expect(200);
    expect(
      (resetDistRes.body as ApiBody<{ districtId: string | null }>).data
        .districtId,
    ).toBeNull();

    // Restore gov1/dist1 and verify via GET /profile
    await request(app.getHttpServer())
      .patch('/api/v1/profile')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .send({ governorateId: createdGov1Id, districtId: createdDist1Id })
      .expect(200);

    const getRes = await request(app.getHttpServer())
      .get('/api/v1/profile')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(200);
    expect(
      (
        getRes.body as ApiBody<{
          avatarAssetId: string;
          governorate: { id: string } | null;
          district: { id: string } | null;
        }>
      ).data.avatarAssetId,
    ).toBe(mediaAssetId);
    expect(
      (getRes.body as ApiBody<{ district: { id: string } | null }>).data
        .district?.id,
    ).toBe(createdDist1Id);
  });

  // ==========================================================
  // 4. MERCHANT LIFECYCLE + ADMIN REVIEW + AUDIT LOG
  // ==========================================================
  it('7. Merchant register (UC-10), draft, mismatch rejection (AC-12), submit (AC-08), commercial check blocked (AC-09)', async () => {
    // Non-admin blocked from admin endpoints (AC-14)
    await request(app.getHttpServer())
      .get('/api/v1/admin/merchants')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(403);

    // Register as merchant (consumer upgrade on same account)
    const regRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/register')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(200);
    const regData = (
      regRes.body as ApiBody<{ created: boolean; merchantProfile: { id: string } }>
    ).data;
    expect(regData.created).toBe(true);
    merchantProfileId = regData.merchantProfile.id;

    // Idempotent second call must NOT create duplicate (AC-15)
    const regAgainRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/register')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(200);
    expect((regAgainRes.body as ApiBody<{ created: boolean }>).data.created).toBe(false);

    // Save draft
    await request(app.getHttpServer())
      .put('/api/v1/merchant/submission/draft')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .send({ businessName: 'متجر الأصالة مسودة' })
      .expect(200);

    // Mismatched district/governorate rejected (AC-12)
    const mismatchRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/submission/submit')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .send({
        businessName: 'متجر الأصالة',
        businessCategoryId: createdCategoryId,
        governorateId: createdGov1Id,
        districtId: createdDist2Id, // belongs to gov2!
        detailedAddress: 'شارع حدة',
        contactPhone: '+967777123456',
      })
      .expect(400);
    expect((mismatchRes.body as ApiBody).error?.code).toBe(
      'DISTRICT_GOVERNORATE_MISMATCH',
    );

    // Valid submit -> PENDING (AC-08)
    const submitRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/submission/submit')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .send({
        businessName: 'متجر الأصالة',
        businessCategoryId: createdCategoryId,
        governorateId: createdGov1Id,
        districtId: createdDist1Id,
        detailedAddress: 'شارع حدة - صنعاء',
        contactPhone: '+967777123456',
        whatsappPhone: '+967777123456',
        businessImageAssetId: mediaAssetId,
        websiteUrl: 'https://alasalah.ye',
      })
      .expect(200);
    expect(
      (submitRes.body as ApiBody<{ merchantProfileStatus: string }>).data
        .merchantProfileStatus,
    ).toBe('PENDING');

    // Commercial access blocked while PENDING (AC-09), consumer profile still works
    await request(app.getHttpServer())
      .get('/api/v1/merchant/commercial-access')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/profile')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(200);
  });

  it('8. Admin list, details, reject -> resubmit (AC-13) -> approve -> post-approval edit (AC-11) -> suspend -> reactivate -> audit log', async () => {
    // Admin stats KPIs + filtered list (governorateId + businessCategoryId + phone search) & details
    const statsRes = await request(app.getHttpServer())
      .get('/api/v1/admin/merchants/stats')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    expect(
      (statsRes.body as ApiBody<{ pending: number }>).data.pending,
    ).toBeGreaterThanOrEqual(1);

    const listRes = await request(app.getHttpServer())
      .get(
        `/api/v1/admin/merchants?status=PENDING&governorateId=${createdGov1Id}&businessCategoryId=${createdCategoryId}&search=%2B967777123456`,
      )
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    expect((listRes.body as ApiBody<{ items: unknown[] }>).data.items.length).toBeGreaterThan(0);

    await request(app.getHttpServer())
      .get(`/api/v1/admin/merchants/${merchantProfileId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);

    // Reject without reason -> 400
    await request(app.getHttpServer())
      .post(`/api/v1/admin/merchants/${merchantProfileId}/reject`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ reason: '' })
      .expect(400);

    // Reject with reason -> REJECTED while personal account remains ACTIVE
    await request(app.getHttpServer())
      .post(`/api/v1/admin/merchants/${merchantProfileId}/reject`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ reason: 'يرجى توضيح رقم المبنى في العنوان' })
      .expect(200);

    // Merchant views rejection reason on GET /merchant/profile
    const mpRes = await request(app.getHttpServer())
      .get('/api/v1/merchant/profile')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(200);
    const mpData = (
      mpRes.body as ApiBody<{ status: string; latestReview: { reason: string } }>
    ).data;
    expect(mpData.status).toBe('REJECTED');
    expect(mpData.latestReview.reason).toContain('رقم المبنى');

    // Resubmit after rejection -> PENDING (AC-13)
    await request(app.getHttpServer())
      .post('/api/v1/merchant/submission/submit')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .send({
        businessName: 'متجر الأصالة',
        businessCategoryId: createdCategoryId,
        governorateId: createdGov1Id,
        districtId: createdDist1Id,
        detailedAddress: 'شارع حدة - مبنى 14',
        contactPhone: '+967777123456',
      })
      .expect(200);

    // Admin approves -> APPROVED
    await request(app.getHttpServer())
      .post(`/api/v1/admin/merchants/${merchantProfileId}/approve`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ reason: 'البيانات صحيحة' })
      .expect(200);

    // Commercial access NOW allowed (UC-11)!
    await request(app.getHttpServer())
      .get('/api/v1/merchant/commercial-access')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(200);

    // Post-approval edit submission keeps live APPROVED businessName intact until admin approves (AC-11 / FR-PRF-07)
    const editRes = await request(app.getHttpServer())
      .post('/api/v1/merchant/submission/submit')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .send({
        businessName: 'متجر الأصالة المطور',
        businessCategoryId: createdCategoryId,
        governorateId: createdGov1Id,
        districtId: createdDist1Id,
        detailedAddress: 'شارع حدة - مبنى 14 - الدور الثاني',
        contactPhone: '+967777123456',
      })
      .expect(200);
    expect(
      (editRes.body as ApiBody<{ isEditRequestOnApprovedProfile: boolean }>).data
        .isEditRequestOnApprovedProfile,
    ).toBe(true);

    const liveBeforeApprove = await request(app.getHttpServer())
      .get('/api/v1/merchant/profile')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(200);
    expect(
      (
        liveBeforeApprove.body as ApiBody<{
          merchantProfile: { businessName: string; status: string };
        }>
      ).data.merchantProfile.businessName,
    ).toBe('متجر الأصالة');

    // Approve the edit -> promotes new businessName & logs APPROVE_EDIT
    const approveEditRes = await request(app.getHttpServer())
      .post(`/api/v1/admin/merchants/${merchantProfileId}/approve`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({})
      .expect(200);
    expect(
      (approveEditRes.body as ApiBody<{ decision: string }>).data.decision,
    ).toBe('APPROVE_EDIT');

    // Verify APPROVE_EDIT filter in audit log (Screen #16)
    const editAuditRes = await request(app.getHttpServer())
      .get(
        `/api/v1/admin/reviews?merchantProfileId=${merchantProfileId}&decision=APPROVE_EDIT`,
      )
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    expect(
      (editAuditRes.body as ApiBody<{ items: unknown[] }>).data.items.length,
    ).toBe(1);

    const liveAfterApprove = await request(app.getHttpServer())
      .get('/api/v1/merchant/profile')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(200);
    expect(
      (
        liveAfterApprove.body as ApiBody<{
          merchantProfile: { businessName: string };
        }>
      ).data.merchantProfile.businessName,
    ).toBe('متجر الأصالة المطور');

    // Suspend merchant profile -> commercial access blocked, personal profile still works (UC-12)
    await request(app.getHttpServer())
      .post(`/api/v1/admin/merchants/${merchantProfileId}/suspend`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ reason: 'مخالفة مؤقتة' })
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/merchant/commercial-access')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get('/api/v1/profile')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(200);

    // Reactivate merchant profile -> commercial access restored
    await request(app.getHttpServer())
      .post(`/api/v1/admin/merchants/${merchantProfileId}/reactivate`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ reason: 'تمت التسوية' })
      .expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/merchant/commercial-access')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(200);

    // Verify audit log recorded all 5 decisions (REJECT, APPROVE, APPROVE, SUSPEND, REACTIVATE)
    const reviewsRes = await request(app.getHttpServer())
      .get(`/api/v1/admin/reviews?merchantProfileId=${merchantProfileId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    expect(
      (reviewsRes.body as ApiBody<{ items: unknown[] }>).data.items.length,
    ).toBe(5);
  });

  it('9. Admin user provisioning (FR-ADM-04) & user account suspension revoking active sessions (NFR-05)', async () => {
    // Provision new admin via internal endpoint & verify GET /admin/users list (Screen #20)
    const newAdminRes = await request(app.getHttpServer())
      .post('/api/v1/admin/users')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ email: newAdminEmail, fullName: 'مشرف اختبار' })
      .expect(201);
    expect(
      (newAdminRes.body as ApiBody<{ roles: string[] }>).data.roles,
    ).toContain('ADMIN');

    const adminsListRes = await request(app.getHttpServer())
      .get('/api/v1/admin/users')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    expect(
      (adminsListRes.body as ApiBody<Array<{ email: string }>>).data.some(
        (u) => u.email === newAdminEmail,
      ),
    ).toBe(true);

    // Suspend consumer/merchant personal account -> active session revoked immediately!
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${consumerUserId}/status`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ status: 'SUSPENDED' })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${consumerAccessToken}`)
      .expect(401);

    // Reactivate user account
    await request(app.getHttpServer())
      .patch(`/api/v1/admin/users/${consumerUserId}/status`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ status: 'ACTIVE' })
      .expect(200);
  });
});
