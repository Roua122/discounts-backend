/* eslint-disable @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access */
import {
  MerchantProfileStatus,
  OfferCurrency,
  OfferStatus,
  OfferStopActor,
  Prisma,
  UserStatus,
} from '../../generated/prisma/client';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { OffersService } from './offers.service';

describe('OffersService (Unit)', () => {
  const merchantUser: AuthenticatedUser = {
    userId: 'user-merchant-1',
    sessionId: 'sess-1',
    email: 'merchant1@example.com',
    status: UserStatus.ACTIVE,
    selectedRole: 'MERCHANT',
    roles: ['CONSUMER', 'MERCHANT'],
    permissions: ['merchant.offers.manage'],
    merchantProfileId: 'mp-1',
    merchantProfileStatus: MerchantProfileStatus.APPROVED,
  };

  const otherMerchantUser: AuthenticatedUser = {
    ...merchantUser,
    userId: 'user-merchant-2',
    email: 'merchant2@example.com',
    merchantProfileId: 'mp-2',
  };

  const adminUser: AuthenticatedUser = {
    userId: 'user-admin-1',
    sessionId: 'sess-admin',
    email: 'admin@discounts.ye',
    status: UserStatus.ACTIVE,
    selectedRole: 'ADMIN',
    roles: ['ADMIN'],
    permissions: [
      'admin.offers.review',
      'admin.offers.moderate',
      'admin.reviews.read',
    ],
    merchantProfileId: null,
    merchantProfileStatus: null,
  };

  const approvedMerchantProfile = {
    id: 'mp-1',
    userId: 'user-merchant-1',
    status: MerchantProfileStatus.APPROVED,
    businessName: 'متجر النور',
    businessCategoryId: 'cat-1',
    governorateId: 'gov-1',
    districtId: 'dist-1',
    detailedAddress: 'شارع الزبيري - صنعاء',
    businessCategory: { id: 'cat-1', nameAr: 'ملابس وأزياء' },
    governorate: { id: 'gov-1', nameAr: 'أمانة العاصمة (صنعاء)' },
    district: { id: 'dist-1', nameAr: 'السبعين' },
  };

  function buildSerializedDbOffer(overrides: Record<string, unknown> = {}) {
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    return {
      id: 'offer-1',
      merchantProfileId: 'mp-1',
      status: OfferStatus.PENDING,
      title: 'خصم 25% على الملابس الشتوية',
      description: 'عرض خاص لفترة محدودة على جميع المعاطف والملابس الشتوية',
      originalPrice: new Prisma.Decimal(10000),
      discountedPrice: new Prisma.Decimal(7500),
      discountPercentage: 25,
      currency: OfferCurrency.YER,
      terms: 'يسري العرض حتى نفاد الكمية',
      businessCategoryId: 'cat-1',
      governorateId: 'gov-1',
      districtId: 'dist-1',
      detailedAddress: 'شارع الزبيري - صنعاء',
      startsAt: now,
      endsAt: tomorrow,
      publishedAt: null,
      rejectionReason: null,
      changeRequestNotes: null,
      stoppedAt: null,
      stoppedBy: null,
      stoppedByUserId: null,
      stopReason: null,
      expiredAt: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
      merchantProfile: {
        ...approvedMerchantProfile,
        contactPhone: '777123456',
        whatsappPhone: '777123456',
        user: {
          id: 'user-merchant-1',
          email: 'merchant1@example.com',
          status: UserStatus.ACTIVE,
          profile: { fullName: 'أحمد التاجر' },
        },
      },
      businessCategory: { id: 'cat-1', nameAr: 'ملابس وأزياء' },
      governorate: { id: 'gov-1', nameAr: 'أمانة العاصمة (صنعاء)' },
      district: { id: 'dist-1', nameAr: 'السبعين' },
      images: [
        {
          id: 'oi-1',
          offerId: 'offer-1',
          mediaAssetId: 'asset-1',
          isPrimary: true,
          sortOrder: 0,
          createdAt: now,
          mediaAsset: {
            id: 'asset-1',
            mimeType: 'image/png',
            sizeBytes: BigInt(1024),
          },
        },
      ],
      reviews: [],
      ...overrides,
    };
  }

  let prismaMock: any;
  let mediaServiceMock: any;
  let referenceDataServiceMock: any;
  let configServiceMock: any;
  let service: OffersService;

  beforeEach(() => {
    prismaMock = {
      merchantProfile: {
        findUnique: jest.fn(),
      },
      offer: {
        create: jest.fn(),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      offerImage: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      offerReview: {
        create: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
      },
      $transaction: jest.fn((cb: (tx: any) => Promise<any>) => cb(prismaMock)),
    };

    mediaServiceMock = {
      assertAllOwnedByUser: jest.fn().mockResolvedValue(undefined),
    };

    referenceDataServiceMock = {
      validateReferenceSelection: jest.fn().mockResolvedValue(undefined),
    };

    configServiceMock = {
      get: jest.fn((_key: string, defaultVal: string) => defaultVal),
    };

    service = new OffersService(
      prismaMock,
      mediaServiceMock,
      referenceDataServiceMock,
      configServiceMock,
    );
  });

  afterEach(() => {
    service.onModuleDestroy();
  });

  it('creates an offer in PENDING status inheriting merchant category & location with integer 25% discount (AC-01, AC-04, OPEN-10)', async () => {
    prismaMock.merchantProfile.findUnique.mockResolvedValue(
      approvedMerchantProfile,
    );
    prismaMock.offer.count.mockResolvedValue(2);
    prismaMock.offer.create.mockResolvedValue(buildSerializedDbOffer());

    const result = await service.createOffer(merchantUser, {
      title: 'خصم 25% على الملابس الشتوية',
      description: 'عرض خاص لفترة محدودة على جميع المعاطف والملابس الشتوية',
      originalPrice: 10000,
      discountedPrice: 7500,
      startsAt: '2026-12-23',
      endsAt: '2026-12-30',
      images: [{ mediaAssetId: 'asset-1' }],
    });

    expect(result.status).toBe(OfferStatus.PENDING);
    expect(result.isPublished).toBe(false);
    expect(result.discountPercentage).toBe(25);
    expect(
      referenceDataServiceMock.validateReferenceSelection,
    ).toHaveBeenCalledWith({
      businessCategoryId: 'cat-1',
      governorateId: 'gov-1',
      districtId: 'dist-1',
    });
    expect(mediaServiceMock.assertAllOwnedByUser).toHaveBeenCalledWith(
      ['asset-1'],
      'user-merchant-1',
    );
  });

  it('enforces configurable MAX_ACTIVE_OFFERS_PER_MERCHANT cap on createOffer (OPEN-16)', async () => {
    prismaMock.merchantProfile.findUnique.mockResolvedValue(
      approvedMerchantProfile,
    );
    prismaMock.offer.count.mockResolvedValue(10);

    await expect(
      service.createOffer(merchantUser, {
        title: 'عرض يتجاوز الحد الأقصى',
        description: 'وصف تفصيلي للعرض الحادي عشر لتجربة السقف الوقائي',
        originalPrice: 10000,
        discountedPrice: 8000,
        startsAt: '2026-12-23',
        endsAt: '2026-12-30',
        images: [{ mediaAssetId: 'asset-1' }],
      }),
    ).rejects.toMatchObject({
      code: 'MAX_ACTIVE_OFFERS_REACHED',
    });
  });

  it('transitions APPROVED offer back to PENDING (temporarily hidden) when edited (OPEN-03)', async () => {
    prismaMock.merchantProfile.findUnique.mockResolvedValue(
      approvedMerchantProfile,
    );
    prismaMock.offer.findUnique.mockResolvedValue(
      buildSerializedDbOffer({
        status: OfferStatus.APPROVED,
        publishedAt: new Date(),
      }),
    );
    prismaMock.offer.update.mockResolvedValue(
      buildSerializedDbOffer({
        status: OfferStatus.PENDING,
        discountedPrice: new Prisma.Decimal(6000),
        discountPercentage: 40,
      }),
    );

    const res = await service.updateMerchantOffer(merchantUser, 'offer-1', {
      discountedPrice: 6000,
    });

    expect(res.wasApproved).toBe(true);
    expect(res.offer.status).toBe(OfferStatus.PENDING);
    expect(res.offer.isPublished).toBe(false);
    expect(res.offer.discountPercentage).toBe(40);
  });

  it('blocks accessing another merchant offer with 403 OFFER_OWNERSHIP_FORBIDDEN (AC-02)', async () => {
    prismaMock.merchantProfile.findUnique.mockResolvedValue({
      ...approvedMerchantProfile,
      id: 'mp-2',
      userId: 'user-merchant-2',
    });
    prismaMock.offer.findUnique.mockResolvedValue(buildSerializedDbOffer());

    await expect(
      service.getMerchantOffer(otherMerchantUser, 'offer-1'),
    ).rejects.toMatchObject({
      code: 'OFFER_OWNERSHIP_FORBIDDEN',
    });
  });

  it('forbids merchant from reactivating an ADMIN-stopped offer (OPEN-06)', async () => {
    prismaMock.merchantProfile.findUnique.mockResolvedValue(
      approvedMerchantProfile,
    );
    prismaMock.offer.findUnique.mockResolvedValue({
      id: 'offer-1',
      merchantProfileId: 'mp-1',
      status: OfferStatus.STOPPED,
      stoppedBy: OfferStopActor.ADMIN,
      endsAt: new Date(Date.now() + 86400_000),
      publishedAt: new Date(),
    });

    await expect(
      service.reactivateMerchantOffer(merchantUser, 'offer-1'),
    ).rejects.toMatchObject({
      code: 'OFFER_STOPPED_BY_ADMIN',
    });
  });

  it('allows merchant to reactivate a MERCHANT-stopped non-expired offer (OPEN-06)', async () => {
    prismaMock.merchantProfile.findUnique.mockResolvedValue(
      approvedMerchantProfile,
    );
    prismaMock.offer.findUnique.mockResolvedValue({
      id: 'offer-1',
      merchantProfileId: 'mp-1',
      status: OfferStatus.STOPPED,
      stoppedBy: OfferStopActor.MERCHANT,
      endsAt: new Date(Date.now() + 86400_000),
      publishedAt: new Date(),
    });
    prismaMock.offer.count.mockResolvedValue(1);
    prismaMock.offer.update.mockResolvedValue(
      buildSerializedDbOffer({
        status: OfferStatus.APPROVED,
        publishedAt: new Date(),
      }),
    );

    const res = await service.reactivateMerchantOffer(merchantUser, 'offer-1');
    expect(res.status).toBe(OfferStatus.APPROVED);
  });

  it('rejects admin approval when expectedVersion mismatches (OPEN-15 concurrency guard)', async () => {
    prismaMock.offer.findUnique.mockResolvedValue({
      id: 'offer-1',
      status: OfferStatus.PENDING,
      endsAt: new Date(Date.now() + 86400_000),
      publishedAt: null,
      version: 3,
    });

    await expect(
      service.approveOffer('offer-1', adminUser, { expectedVersion: 1 }),
    ).rejects.toMatchObject({
      code: 'OFFER_STATE_CONFLICT',
    });
  });

  it('rejects admin approval and marks EXPIRED if offer already passed endsAt (OPEN-11)', async () => {
    prismaMock.offer.findUnique.mockResolvedValue({
      id: 'offer-1',
      status: OfferStatus.PENDING,
      endsAt: new Date(Date.now() - 1000),
      publishedAt: null,
      version: 1,
    });

    await expect(
      service.approveOffer('offer-1', adminUser, {}),
    ).rejects.toMatchObject({
      code: 'OFFER_EXPIRED',
    });

    expect(prismaMock.offer.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'offer-1' },
        data: expect.objectContaining({ status: OfferStatus.EXPIRED }),
      }),
    );
  });
});
