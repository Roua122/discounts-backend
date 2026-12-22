import {
  HttpStatus,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  OfferCurrency,
  OfferReviewDecision,
  OfferStatus,
  OfferStopActor,
  Prisma,
} from '../../generated/prisma/client';
import { AppException } from '../../common/errors/app-exception';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';
import { MediaService } from '../media/media.service';
import { ReferenceDataService } from '../reference-data/reference-data.service';
import {
  AdminStopOfferDto,
  ApproveOfferDto,
  ListAdminOffersQueryDto,
  ListOfferReviewsQueryDto,
  RejectOfferDto,
  RequestOfferChangesDto,
} from './dto/admin-offers.dto';
import {
  CreateOfferDto,
  ListMerchantOffersQueryDto,
  OfferImageInputDto,
  StopOfferDto,
  UpdateOfferDto,
} from './dto/merchant-offers.dto';
import {
  computeOfferVisibility,
  formatYemenDate,
  OFFER_LIMITS,
  validateOfferDates,
  validatePricesAndCalculateDiscount,
} from './offers.constants';

const ACTIVE_OFFER_CAP_STATUSES: OfferStatus[] = [
  OfferStatus.PENDING,
  OfferStatus.APPROVED,
  OfferStatus.CHANGES_REQUESTED,
];

const OFFER_DETAIL_INCLUDE = {
  merchantProfile: {
    include: {
      user: {
        select: {
          id: true,
          email: true,
          status: true,
          profile: {
            select: {
              fullName: true,
            },
          },
        },
      },
      businessCategory: true,
      governorate: true,
      district: true,
    },
  },
  businessCategory: true,
  governorate: true,
  district: true,
  images: {
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    include: {
      mediaAsset: {
        select: {
          id: true,
          mimeType: true,
          sizeBytes: true,
        },
      },
    },
  },
  reviews: {
    orderBy: { decidedAt: 'desc' },
    take: 20,
    include: {
      reviewerUser: {
        select: {
          id: true,
          email: true,
          profile: {
            select: {
              fullName: true,
            },
          },
        },
      },
    },
  },
} satisfies Prisma.OfferInclude;

type OfferWithRelations = Prisma.OfferGetPayload<{
  include: typeof OFFER_DETAIL_INCLUDE;
}>;

interface NormalizedImageInput {
  mediaAssetId: string;
  isPrimary: boolean;
  sortOrder: number;
}

@Injectable()
export class OffersService implements OnModuleInit, OnModuleDestroy {
  private expiryTimer: NodeJS.Timeout | null = null;
  private readonly maxActiveOffersPerMerchant: number;

  constructor(
    private readonly prisma: PrismaService,
    private readonly mediaService: MediaService,
    private readonly referenceDataService: ReferenceDataService,
    private readonly configService: ConfigService,
  ) {
    const rawLimit = Number(
      this.configService.get<string>(
        'MAX_ACTIVE_OFFERS_PER_MERCHANT',
        String(OFFER_LIMITS.DEFAULT_MAX_ACTIVE_OFFERS_PER_MERCHANT),
      ),
    );
    this.maxActiveOffersPerMerchant =
      Number.isInteger(rawLimit) && rawLimit > 0
        ? rawLimit
        : OFFER_LIMITS.DEFAULT_MAX_ACTIVE_OFFERS_PER_MERCHANT;
  }

  onModuleInit(): void {
    // Periodic auto-expiration sweeper (unref'd so tests/CLI exit cleanly)
    this.expiryTimer = setInterval(() => {
      void this.expireDueOffers().catch(() => undefined);
    }, 60_000);
    this.expiryTimer.unref();
  }

  onModuleDestroy(): void {
    if (this.expiryTimer) {
      clearInterval(this.expiryTimer);
      this.expiryTimer = null;
    }
  }

  // ==========================================
  // AUTO-EXPIRATION (FR-PUB-03 / BR-08 / OPEN-11)
  // ==========================================

  async expireDueOffers(scope?: {
    offerId?: string;
    merchantProfileId?: string;
  }): Promise<number> {
    const now = new Date();
    const where: Prisma.OfferWhereInput = {
      status: {
        in: ACTIVE_OFFER_CAP_STATUSES,
      },
      endsAt: { lte: now },
      ...(scope?.offerId ? { id: scope.offerId } : {}),
      ...(scope?.merchantProfileId
        ? { merchantProfileId: scope.merchantProfileId }
        : {}),
    };

    const updated = await this.prisma.offer.updateMany({
      where,
      data: {
        status: OfferStatus.EXPIRED,
        expiredAt: now,
      },
    });

    return updated.count;
  }

  // ==========================================
  // MERCHANT ENDPOINTS
  // ==========================================

  async getOfferCreationDefaults(currentUser: AuthenticatedUser) {
    const merchantProfile = await this.requireApprovedMerchantProfile(
      currentUser.userId,
    );

    await this.expireDueOffers({ merchantProfileId: merchantProfile.id });

    const currentActiveOffersCount = await this.prisma.offer.count({
      where: {
        merchantProfileId: merchantProfile.id,
        status: { in: ACTIVE_OFFER_CAP_STATUSES },
      },
    });

    return {
      merchantProfileId: merchantProfile.id,
      businessName: merchantProfile.businessName,
      businessCategory: merchantProfile.businessCategory
        ? {
            id: merchantProfile.businessCategory.id,
            nameAr: merchantProfile.businessCategory.nameAr,
          }
        : null,
      location: {
        governorate: merchantProfile.governorate
          ? {
              id: merchantProfile.governorate.id,
              nameAr: merchantProfile.governorate.nameAr,
            }
          : null,
        district: merchantProfile.district
          ? {
              id: merchantProfile.district.id,
              nameAr: merchantProfile.district.nameAr,
            }
          : null,
        detailedAddress: merchantProfile.detailedAddress,
      },
      defaults: {
        currency: OFFER_LIMITS.DEFAULT_CURRENCY,
        supportedCurrencies: [...OFFER_LIMITS.SUPPORTED_CURRENCIES],
        timezone: OFFER_LIMITS.DEFAULT_TIMEZONE,
        dateFormat: 'YYYY-MM-DD',
      },
      quota: {
        maxActiveOffersPerMerchant: this.maxActiveOffersPerMerchant,
        currentActiveOffersCount,
        remainingSlots: Math.max(
          0,
          this.maxActiveOffersPerMerchant - currentActiveOffersCount,
        ),
      },
      limits: {
        minImages: OFFER_LIMITS.MIN_IMAGES,
        maxImages: OFFER_LIMITS.MAX_IMAGES,
        maxImageSizeBytes: OFFER_LIMITS.MAX_IMAGE_SIZE_BYTES,
        allowedImageMimeTypes: [...OFFER_LIMITS.ALLOWED_IMAGE_MIME_TYPES],
        titleMinLength: OFFER_LIMITS.TITLE_MIN_LENGTH,
        titleMaxLength: OFFER_LIMITS.TITLE_MAX_LENGTH,
        descriptionMinLength: OFFER_LIMITS.DESCRIPTION_MIN_LENGTH,
        descriptionMaxLength: OFFER_LIMITS.DESCRIPTION_MAX_LENGTH,
        termsMaxLength: OFFER_LIMITS.TERMS_MAX_LENGTH,
      },
    };
  }

  async createOffer(currentUser: AuthenticatedUser, dto: CreateOfferDto) {
    const merchantProfile = await this.requireApprovedMerchantProfile(
      currentUser.userId,
    );

    await this.expireDueOffers({ merchantProfileId: merchantProfile.id });
    await this.assertMerchantUnderActiveOfferLimit(merchantProfile.id);

    const { originalPrice, discountedPrice, discountPercentage } =
      validatePricesAndCalculateDiscount(
        dto.originalPrice,
        dto.discountedPrice,
      );

    const { startsAt, endsAt } = validateOfferDates(dto.startsAt, dto.endsAt);

    // OPEN-10: Always inherit businessCategoryId strictly from MerchantProfile
    const businessCategoryId = merchantProfile.businessCategoryId;
    // FR-OFF-05 / AMB-05: Auto-fill location from MerchantProfile, allowing override for another branch
    const governorateId = dto.governorateId ?? merchantProfile.governorateId;
    const districtId = dto.districtId ?? merchantProfile.districtId;
    const detailedAddress = (
      dto.detailedAddress ??
      merchantProfile.detailedAddress ??
      ''
    ).trim();

    if (
      !businessCategoryId ||
      !governorateId ||
      !districtId ||
      detailedAddress.length < OFFER_LIMITS.ADDRESS_MIN_LENGTH
    ) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'OFFER_LOCATION_OR_CATEGORY_INCOMPLETE',
        'بيانات الموقع أو التصنيف غير مكتملة؛ يرجى استكمال المحافظة والمديرية والعنوان',
      );
    }

    await this.referenceDataService.validateReferenceSelection({
      businessCategoryId,
      governorateId,
      districtId,
    });

    const normalizedImages = await this.validateAndNormalizeImages(
      dto.images,
      currentUser.userId,
    );

    const created = await this.prisma.offer.create({
      data: {
        merchantProfileId: merchantProfile.id,
        status: OfferStatus.PENDING,
        title: dto.title.trim(),
        description: dto.description.trim(),
        originalPrice: new Prisma.Decimal(originalPrice),
        discountedPrice: new Prisma.Decimal(discountedPrice),
        discountPercentage,
        currency: dto.currency ?? OfferCurrency.YER,
        terms: dto.terms?.trim() || null,
        businessCategoryId,
        governorateId,
        districtId,
        detailedAddress,
        startsAt,
        endsAt,
        images: {
          create: normalizedImages,
        },
      },
      include: OFFER_DETAIL_INCLUDE,
    });

    return this.serializeOffer(created);
  }

  async listMerchantOffers(
    currentUser: AuthenticatedUser,
    query: ListMerchantOffersQueryDto,
  ) {
    const merchantProfile = await this.requireApprovedMerchantProfile(
      currentUser.userId,
    );

    await this.expireDueOffers({ merchantProfileId: merchantProfile.id });

    const andFilters: Prisma.OfferWhereInput[] = [
      { merchantProfileId: merchantProfile.id },
    ];

    if (query.status) {
      andFilters.push({ status: query.status });
    }

    if (query.search?.trim()) {
      const term = query.search.trim();
      andFilters.push({
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
        ],
      });
    }

    const where: Prisma.OfferWhereInput = { AND: andFilters };
    const skip = (query.page - 1) * query.limit;

    const [
      offers,
      total,
      pendingCount,
      approvedCount,
      changesRequestedCount,
      rejectedCount,
      stoppedCount,
      expiredCount,
      allMerchantOffersCount,
    ] = await Promise.all([
      this.prisma.offer.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: OFFER_DETAIL_INCLUDE,
      }),
      this.prisma.offer.count({ where }),
      this.prisma.offer.count({
        where: {
          merchantProfileId: merchantProfile.id,
          status: OfferStatus.PENDING,
        },
      }),
      this.prisma.offer.count({
        where: {
          merchantProfileId: merchantProfile.id,
          status: OfferStatus.APPROVED,
        },
      }),
      this.prisma.offer.count({
        where: {
          merchantProfileId: merchantProfile.id,
          status: OfferStatus.CHANGES_REQUESTED,
        },
      }),
      this.prisma.offer.count({
        where: {
          merchantProfileId: merchantProfile.id,
          status: OfferStatus.REJECTED,
        },
      }),
      this.prisma.offer.count({
        where: {
          merchantProfileId: merchantProfile.id,
          status: OfferStatus.STOPPED,
        },
      }),
      this.prisma.offer.count({
        where: {
          merchantProfileId: merchantProfile.id,
          status: OfferStatus.EXPIRED,
        },
      }),
      this.prisma.offer.count({
        where: { merchantProfileId: merchantProfile.id },
      }),
    ]);

    const currentActiveOffersCount =
      pendingCount + approvedCount + changesRequestedCount;

    return {
      items: offers.map((offer) => this.serializeOffer(offer)),
      total,
      stats: {
        pending: pendingCount,
        approved: approvedCount,
        changesRequested: changesRequestedCount,
        rejected: rejectedCount,
        stopped: stoppedCount,
        expired: expiredCount,
        total: allMerchantOffersCount,
        maxActiveOffersPerMerchant: this.maxActiveOffersPerMerchant,
        remainingSlots: Math.max(
          0,
          this.maxActiveOffersPerMerchant - currentActiveOffersCount,
        ),
      },
    };
  }

  async getMerchantOffer(currentUser: AuthenticatedUser, offerId: string) {
    const merchantProfile = await this.requireApprovedMerchantProfile(
      currentUser.userId,
    );

    await this.expireDueOffers({ offerId });

    const offer = await this.prisma.offer.findUnique({
      where: { id: offerId },
      include: OFFER_DETAIL_INCLUDE,
    });

    if (!offer) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'OFFER_NOT_FOUND',
        'العرض المطلوب غير موجود',
      );
    }

    if (offer.merchantProfileId !== merchantProfile.id) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'OFFER_OWNERSHIP_FORBIDDEN',
        'لا يمكنك الوصول إلى عرض مملوك لتاجر آخر',
      );
    }

    return this.serializeOffer(offer);
  }

  async updateMerchantOffer(
    currentUser: AuthenticatedUser,
    offerId: string,
    dto: UpdateOfferDto,
  ) {
    const merchantProfile = await this.requireApprovedMerchantProfile(
      currentUser.userId,
    );

    await this.expireDueOffers({ offerId });

    const offer = await this.prisma.offer.findUnique({
      where: { id: offerId },
      include: OFFER_DETAIL_INCLUDE,
    });

    if (!offer) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'OFFER_NOT_FOUND',
        'العرض المطلوب غير موجود',
      );
    }

    if (offer.merchantProfileId !== merchantProfile.id) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'OFFER_OWNERSHIP_FORBIDDEN',
        'لا يمكنك تعديل عرض مملوك لتاجر آخر',
      );
    }

    if (
      offer.status === OfferStatus.STOPPED ||
      offer.status === OfferStatus.EXPIRED
    ) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'OFFER_NOT_EDITABLE',
        offer.status === OfferStatus.STOPPED
          ? 'لا يمكن تعديل عرض متوقف'
          : 'لا يمكن تعديل عرض منتهي الصلاحية',
      );
    }

    const hasChanges = Object.values(dto).some((v) => v !== undefined);
    if (!hasChanges) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'NO_UPDATE_FIELDS',
        'يرجى إرسال حقل واحد على الأقل للتعديل',
      );
    }

    // OPEN-16: If resubmitting a REJECTED offer back to PENDING, enforce active offers cap
    if (offer.status === OfferStatus.REJECTED) {
      await this.assertMerchantUnderActiveOfferLimit(merchantProfile.id);
    }

    const wasApproved = offer.status === OfferStatus.APPROVED;

    // OPEN-03 / OPEN-04: Editing any public field (including on an APPROVED offer)
    // updates the offer in-place and sets status = PENDING (temporarily hidden until approved).
    const mergedTitle = (dto.title ?? offer.title).trim();
    const mergedDescription = (dto.description ?? offer.description).trim();
    const mergedOriginalPrice =
      dto.originalPrice ?? Number(offer.originalPrice);
    const mergedDiscountedPrice =
      dto.discountedPrice ?? Number(offer.discountedPrice);
    const mergedCurrency = dto.currency ?? offer.currency;
    const mergedTerms =
      dto.terms !== undefined ? dto.terms?.trim() || null : offer.terms;
    // OPEN-10: Keep businessCategoryId strictly tied to MerchantProfile
    const businessCategoryId =
      merchantProfile.businessCategoryId ?? offer.businessCategoryId;
    const mergedGovernorateId = dto.governorateId ?? offer.governorateId;
    const mergedDistrictId = dto.districtId ?? offer.districtId;
    const mergedAddress = (dto.detailedAddress ?? offer.detailedAddress).trim();
    const mergedStartsAt = dto.startsAt ?? offer.startsAt;
    const mergedEndsAt = dto.endsAt ?? offer.endsAt;

    const { originalPrice, discountedPrice, discountPercentage } =
      validatePricesAndCalculateDiscount(
        mergedOriginalPrice,
        mergedDiscountedPrice,
      );

    const { startsAt, endsAt } = validateOfferDates(
      mergedStartsAt,
      mergedEndsAt,
    );

    await this.referenceDataService.validateReferenceSelection({
      businessCategoryId,
      governorateId: mergedGovernorateId,
      districtId: mergedDistrictId,
    });

    const normalizedImages = dto.images
      ? await this.validateAndNormalizeImages(dto.images, currentUser.userId)
      : null;

    const updated = await this.prisma.$transaction(async (tx) => {
      if (normalizedImages) {
        await tx.offerImage.deleteMany({ where: { offerId: offer.id } });
      }

      return tx.offer.update({
        where: { id: offer.id },
        data: {
          status: OfferStatus.PENDING,
          title: mergedTitle,
          description: mergedDescription,
          originalPrice: new Prisma.Decimal(originalPrice),
          discountedPrice: new Prisma.Decimal(discountedPrice),
          discountPercentage,
          currency: mergedCurrency,
          terms: mergedTerms,
          businessCategoryId,
          governorateId: mergedGovernorateId,
          districtId: mergedDistrictId,
          detailedAddress: mergedAddress,
          startsAt,
          endsAt,
          rejectionReason: null,
          changeRequestNotes: null,
          version: { increment: 1 },
          ...(normalizedImages
            ? {
                images: {
                  create: normalizedImages,
                },
              }
            : {}),
        },
        include: OFFER_DETAIL_INCLUDE,
      });
    });

    return {
      offer: this.serializeOffer(updated),
      wasApproved,
    };
  }

  async stopMerchantOffer(
    currentUser: AuthenticatedUser,
    offerId: string,
    dto: StopOfferDto,
  ) {
    const merchantProfile = await this.requireApprovedMerchantProfile(
      currentUser.userId,
    );

    await this.expireDueOffers({ offerId });

    const offer = await this.prisma.offer.findUnique({
      where: { id: offerId },
      select: {
        id: true,
        merchantProfileId: true,
        status: true,
      },
    });

    if (!offer) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'OFFER_NOT_FOUND',
        'العرض المطلوب غير موجود',
      );
    }

    if (offer.merchantProfileId !== merchantProfile.id) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'OFFER_OWNERSHIP_FORBIDDEN',
        'لا يمكنك إيقاف عرض مملوك لتاجر آخر',
      );
    }

    if (offer.status === OfferStatus.STOPPED) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'OFFER_ALREADY_STOPPED',
        'العرض متوقف بالفعل',
      );
    }

    if (offer.status === OfferStatus.EXPIRED) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'OFFER_EXPIRED',
        'العرض منتهي الصلاحية بالفعل ولا يمكن إيقافه',
      );
    }

    if (offer.status === OfferStatus.REJECTED) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'OFFER_NOT_STOPPABLE',
        'لا يمكن إيقاف عرض مرفوض',
      );
    }

    const updated = await this.prisma.offer.update({
      where: { id: offer.id },
      data: {
        status: OfferStatus.STOPPED,
        stoppedAt: new Date(),
        stoppedBy: OfferStopActor.MERCHANT,
        stoppedByUserId: currentUser.userId,
        stopReason: dto.reason?.trim() || null,
        version: { increment: 1 },
      },
      include: OFFER_DETAIL_INCLUDE,
    });

    return this.serializeOffer(updated);
  }

  /**
   * OPEN-06:
   * Merchant can reactivate a STOPPED offer ONLY if stoppedBy === MERCHANT and not expired.
   * Admin stops (stoppedBy === ADMIN) are permanent and cannot be overridden.
   */
  async reactivateMerchantOffer(
    currentUser: AuthenticatedUser,
    offerId: string,
  ) {
    const merchantProfile = await this.requireApprovedMerchantProfile(
      currentUser.userId,
    );

    const offer = await this.prisma.offer.findUnique({
      where: { id: offerId },
      select: {
        id: true,
        merchantProfileId: true,
        status: true,
        stoppedBy: true,
        endsAt: true,
        publishedAt: true,
      },
    });

    if (!offer) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'OFFER_NOT_FOUND',
        'العرض المطلوب غير موجود',
      );
    }

    if (offer.merchantProfileId !== merchantProfile.id) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'OFFER_OWNERSHIP_FORBIDDEN',
        'لا يمكنك إعادة تفعيل عرض مملوك لتاجر آخر',
      );
    }

    if (offer.status !== OfferStatus.STOPPED) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'OFFER_NOT_STOPPED',
        'لا يمكن إعادة تفعيل عرض غير متوقف',
      );
    }

    if (offer.stoppedBy === OfferStopActor.ADMIN) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'OFFER_STOPPED_BY_ADMIN',
        'تم إيقاف هذا العرض نهائياً بقرار إداري ولا يمكن إعادة تفعيله',
      );
    }

    const now = new Date();
    if (offer.endsAt.getTime() <= now.getTime()) {
      await this.prisma.offer.update({
        where: { id: offer.id },
        data: {
          status: OfferStatus.EXPIRED,
          expiredAt: now,
          version: { increment: 1 },
        },
      });
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'OFFER_EXPIRED',
        'انتهت مدة هذا العرض ولا يمكن إعادة تفعيله',
      );
    }

    // OPEN-16: Enforce active offers limit before reactivating
    await this.expireDueOffers({ merchantProfileId: merchantProfile.id });
    await this.assertMerchantUnderActiveOfferLimit(merchantProfile.id);

    const restoredStatus = offer.publishedAt
      ? OfferStatus.APPROVED
      : OfferStatus.PENDING;

    const updated = await this.prisma.offer.update({
      where: { id: offer.id },
      data: {
        status: restoredStatus,
        stoppedAt: null,
        stoppedBy: null,
        stoppedByUserId: null,
        stopReason: null,
        version: { increment: 1 },
      },
      include: OFFER_DETAIL_INCLUDE,
    });

    return this.serializeOffer(updated);
  }

  // ==========================================
  // ADMIN MODERATION ENDPOINTS
  // ==========================================

  async getAdminOfferStats() {
    await this.expireDueOffers();

    const now = new Date();
    const [
      pending,
      changesRequested,
      approved,
      liveNow,
      rejected,
      stopped,
      expired,
      total,
    ] = await Promise.all([
      this.prisma.offer.count({ where: { status: OfferStatus.PENDING } }),
      this.prisma.offer.count({
        where: { status: OfferStatus.CHANGES_REQUESTED },
      }),
      this.prisma.offer.count({ where: { status: OfferStatus.APPROVED } }),
      this.prisma.offer.count({
        where: {
          status: OfferStatus.APPROVED,
          startsAt: { lte: now },
          endsAt: { gt: now },
          merchantProfile: {
            status: 'APPROVED',
            user: { status: 'ACTIVE' },
          },
        },
      }),
      this.prisma.offer.count({ where: { status: OfferStatus.REJECTED } }),
      this.prisma.offer.count({ where: { status: OfferStatus.STOPPED } }),
      this.prisma.offer.count({ where: { status: OfferStatus.EXPIRED } }),
      this.prisma.offer.count(),
    ]);

    return {
      pending,
      changesRequested,
      approved,
      liveNow,
      rejected,
      stopped,
      expired,
      total,
    };
  }

  async listAdminOffers(query: ListAdminOffersQueryDto) {
    await this.expireDueOffers();

    const andFilters: Prisma.OfferWhereInput[] = [];

    if (query.status) {
      andFilters.push({ status: query.status });
    }

    if (query.merchantProfileId) {
      andFilters.push({ merchantProfileId: query.merchantProfileId });
    }

    if (query.governorateId) {
      andFilters.push({ governorateId: query.governorateId });
    }

    if (query.businessCategoryId) {
      andFilters.push({ businessCategoryId: query.businessCategoryId });
    }

    if (query.search?.trim()) {
      const term = query.search.trim();
      andFilters.push({
        OR: [
          { title: { contains: term, mode: 'insensitive' } },
          { description: { contains: term, mode: 'insensitive' } },
          {
            merchantProfile: {
              businessName: { contains: term, mode: 'insensitive' },
            },
          },
        ],
      });
    }

    const where: Prisma.OfferWhereInput = andFilters.length
      ? { AND: andFilters }
      : {};
    const skip = (query.page - 1) * query.limit;

    const [offers, total] = await Promise.all([
      this.prisma.offer.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { createdAt: 'desc' },
        include: OFFER_DETAIL_INCLUDE,
      }),
      this.prisma.offer.count({ where }),
    ]);

    return {
      items: offers.map((offer) => this.serializeOffer(offer)),
      total,
    };
  }

  async getAdminOfferDetails(offerId: string) {
    await this.expireDueOffers({ offerId });

    const offer = await this.prisma.offer.findUnique({
      where: { id: offerId },
      include: OFFER_DETAIL_INCLUDE,
    });

    if (!offer) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'OFFER_NOT_FOUND',
        'العرض المطلوب غير موجود',
      );
    }

    return this.serializeOffer(offer);
  }

  async approveOffer(
    offerId: string,
    admin: AuthenticatedUser,
    dto: ApproveOfferDto,
  ) {
    await this.expireDueOffers({ offerId });

    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const offer = await tx.offer.findUnique({
        where: { id: offerId },
        select: {
          id: true,
          status: true,
          endsAt: true,
          publishedAt: true,
          version: true,
        },
      });

      if (!offer) {
        throw new AppException(
          HttpStatus.NOT_FOUND,
          'OFFER_NOT_FOUND',
          'العرض المطلوب غير موجود',
        );
      }

      this.assertExpectedVersion(offer.version, dto.expectedVersion);

      if (offer.status !== OfferStatus.PENDING) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'OFFER_NOT_PENDING_REVIEW',
          'العرض ليس في حالة انتظار المراجعة',
        );
      }

      if (offer.endsAt.getTime() <= now.getTime()) {
        await tx.offer.update({
          where: { id: offer.id },
          data: {
            status: OfferStatus.EXPIRED,
            expiredAt: now,
            version: { increment: 1 },
          },
        });
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'OFFER_EXPIRED',
          'انتهت مدة العرض أثناء المراجعة ولا يمكن اعتماده',
        );
      }

      const locked = await tx.offer.updateMany({
        where: {
          id: offer.id,
          status: OfferStatus.PENDING,
          version: offer.version,
        },
        data: {
          status: OfferStatus.APPROVED,
          publishedAt: offer.publishedAt ?? now,
          rejectionReason: null,
          changeRequestNotes: null,
          version: { increment: 1 },
        },
      });

      if (locked.count !== 1) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'OFFER_STATE_CONFLICT',
          'تم تعديل حالة العرض بواسطة عملية أخرى متزامنة؛ يرجى التحديث والمحاولة مجدداً',
        );
      }

      await tx.offerReview.create({
        data: {
          offerId: offer.id,
          reviewerUserId: admin.userId,
          decision: OfferReviewDecision.APPROVE,
          previousStatus: OfferStatus.PENDING,
          newStatus: OfferStatus.APPROVED,
          reason: dto.note?.trim() || null,
        },
      });

      const updated = await tx.offer.findUniqueOrThrow({
        where: { id: offer.id },
        include: OFFER_DETAIL_INCLUDE,
      });

      return this.serializeOffer(updated);
    });
  }

  async rejectOffer(
    offerId: string,
    admin: AuthenticatedUser,
    dto: RejectOfferDto,
  ) {
    await this.expireDueOffers({ offerId });

    const reason = dto.reason.trim();

    return this.prisma.$transaction(async (tx) => {
      const offer = await tx.offer.findUnique({
        where: { id: offerId },
        select: { id: true, status: true, version: true },
      });

      if (!offer) {
        throw new AppException(
          HttpStatus.NOT_FOUND,
          'OFFER_NOT_FOUND',
          'العرض المطلوب غير موجود',
        );
      }

      this.assertExpectedVersion(offer.version, dto.expectedVersion);

      if (offer.status !== OfferStatus.PENDING) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'OFFER_NOT_PENDING_REVIEW',
          'العرض ليس في حالة انتظار المراجعة',
        );
      }

      const locked = await tx.offer.updateMany({
        where: {
          id: offer.id,
          status: OfferStatus.PENDING,
          version: offer.version,
        },
        data: {
          status: OfferStatus.REJECTED,
          rejectionReason: reason,
          changeRequestNotes: null,
          version: { increment: 1 },
        },
      });

      if (locked.count !== 1) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'OFFER_STATE_CONFLICT',
          'تم تعديل حالة العرض بواسطة عملية أخرى متزامنة؛ يرجى التحديث والمحاولة مجدداً',
        );
      }

      await tx.offerReview.create({
        data: {
          offerId: offer.id,
          reviewerUserId: admin.userId,
          decision: OfferReviewDecision.REJECT,
          previousStatus: OfferStatus.PENDING,
          newStatus: OfferStatus.REJECTED,
          reason,
        },
      });

      const updated = await tx.offer.findUniqueOrThrow({
        where: { id: offer.id },
        include: OFFER_DETAIL_INCLUDE,
      });

      return this.serializeOffer(updated);
    });
  }

  async requestOfferChanges(
    offerId: string,
    admin: AuthenticatedUser,
    dto: RequestOfferChangesDto,
  ) {
    await this.expireDueOffers({ offerId });

    const notes = dto.notes.trim();

    return this.prisma.$transaction(async (tx) => {
      const offer = await tx.offer.findUnique({
        where: { id: offerId },
        select: { id: true, status: true, version: true },
      });

      if (!offer) {
        throw new AppException(
          HttpStatus.NOT_FOUND,
          'OFFER_NOT_FOUND',
          'العرض المطلوب غير موجود',
        );
      }

      this.assertExpectedVersion(offer.version, dto.expectedVersion);

      if (offer.status !== OfferStatus.PENDING) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'OFFER_NOT_PENDING_REVIEW',
          'العرض ليس في حالة انتظار المراجعة',
        );
      }

      const locked = await tx.offer.updateMany({
        where: {
          id: offer.id,
          status: OfferStatus.PENDING,
          version: offer.version,
        },
        data: {
          status: OfferStatus.CHANGES_REQUESTED,
          changeRequestNotes: notes,
          rejectionReason: null,
          version: { increment: 1 },
        },
      });

      if (locked.count !== 1) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'OFFER_STATE_CONFLICT',
          'تم تعديل حالة العرض بواسطة عملية أخرى متزامنة؛ يرجى التحديث والمحاولة مجدداً',
        );
      }

      await tx.offerReview.create({
        data: {
          offerId: offer.id,
          reviewerUserId: admin.userId,
          decision: OfferReviewDecision.REQUEST_CHANGES,
          previousStatus: OfferStatus.PENDING,
          newStatus: OfferStatus.CHANGES_REQUESTED,
          reason: notes,
        },
      });

      const updated = await tx.offer.findUniqueOrThrow({
        where: { id: offer.id },
        include: OFFER_DETAIL_INCLUDE,
      });

      return this.serializeOffer(updated);
    });
  }

  /**
   * OPEN-06:
   * Admin stop is PERMANENT (stoppedBy = ADMIN) and requires a mandatory reason.
   */
  async adminStopOffer(
    offerId: string,
    admin: AuthenticatedUser,
    dto: AdminStopOfferDto,
  ) {
    await this.expireDueOffers({ offerId });

    const reason = dto.reason.trim();
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const offer = await tx.offer.findUnique({
        where: { id: offerId },
        select: { id: true, status: true, version: true },
      });

      if (!offer) {
        throw new AppException(
          HttpStatus.NOT_FOUND,
          'OFFER_NOT_FOUND',
          'العرض المطلوب غير موجود',
        );
      }

      if (offer.status === OfferStatus.STOPPED) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'OFFER_ALREADY_STOPPED',
          'العرض متوقف بالفعل',
        );
      }

      if (offer.status === OfferStatus.EXPIRED) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'OFFER_EXPIRED',
          'العرض منتهي الصلاحية بالفعل ولا يمكن إيقافه',
        );
      }

      const locked = await tx.offer.updateMany({
        where: { id: offer.id, version: offer.version },
        data: {
          status: OfferStatus.STOPPED,
          stoppedAt: now,
          stoppedBy: OfferStopActor.ADMIN,
          stoppedByUserId: admin.userId,
          stopReason: reason,
          version: { increment: 1 },
        },
      });

      if (locked.count !== 1) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'OFFER_STATE_CONFLICT',
          'تم تعديل حالة العرض بواسطة عملية أخرى متزامنة',
        );
      }

      await tx.offerReview.create({
        data: {
          offerId: offer.id,
          reviewerUserId: admin.userId,
          decision: OfferReviewDecision.ADMIN_STOP,
          previousStatus: offer.status,
          newStatus: OfferStatus.STOPPED,
          reason,
        },
      });

      const updated = await tx.offer.findUniqueOrThrow({
        where: { id: offer.id },
        include: OFFER_DETAIL_INCLUDE,
      });

      return this.serializeOffer(updated);
    });
  }

  async listOfferReviews(query: ListOfferReviewsQueryDto) {
    const where: Prisma.OfferReviewWhereInput = {
      ...(query.offerId ? { offerId: query.offerId } : {}),
      ...(query.reviewerUserId ? { reviewerUserId: query.reviewerUserId } : {}),
      ...(query.decision ? { decision: query.decision } : {}),
    };
    const skip = (query.page - 1) * query.limit;

    const [items, total] = await Promise.all([
      this.prisma.offerReview.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { decidedAt: 'desc' },
        include: {
          offer: {
            select: {
              id: true,
              title: true,
              status: true,
              merchantProfile: {
                select: {
                  id: true,
                  businessName: true,
                },
              },
            },
          },
          reviewerUser: {
            select: {
              id: true,
              email: true,
              profile: {
                select: {
                  fullName: true,
                },
              },
            },
          },
        },
      }),
      this.prisma.offerReview.count({ where }),
    ]);

    return {
      items: items.map((review) => ({
        id: review.id,
        offerId: review.offerId,
        offerTitle: review.offer.title,
        offerCurrentStatus: review.offer.status,
        merchant: {
          id: review.offer.merchantProfile.id,
          businessName: review.offer.merchantProfile.businessName,
        },
        decision: review.decision,
        previousStatus: review.previousStatus,
        newStatus: review.newStatus,
        reason: review.reason,
        decidedAt: review.decidedAt,
        reviewer: {
          id: review.reviewerUser.id,
          email: review.reviewerUser.email,
          fullName: review.reviewerUser.profile?.fullName ?? null,
        },
      })),
      total,
    };
  }

  // ==========================================
  // INTERNAL HELPERS
  // ==========================================

  private async requireApprovedMerchantProfile(userId: string) {
    const merchantProfile = await this.prisma.merchantProfile.findUnique({
      where: { userId },
      include: {
        businessCategory: true,
        governorate: true,
        district: true,
      },
    });

    if (!merchantProfile || merchantProfile.status !== 'APPROVED') {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'MERCHANT_NOT_APPROVED',
        'تتطلب هذه الوظيفة حساباً نشطاً وملفاً تجارياً معتمداً من الإدارة',
      );
    }

    return merchantProfile;
  }

  private async assertMerchantUnderActiveOfferLimit(
    merchantProfileId: string,
  ): Promise<void> {
    const activeCount = await this.prisma.offer.count({
      where: {
        merchantProfileId,
        status: { in: ACTIVE_OFFER_CAP_STATUSES },
      },
    });

    if (activeCount >= this.maxActiveOffersPerMerchant) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'MAX_ACTIVE_OFFERS_REACHED',
        `وصلت إلى الحد الأقصى المسموح به من العروض النشطة وقيد المراجعة (${this.maxActiveOffersPerMerchant} عروض)`,
      );
    }
  }

  private async validateAndNormalizeImages(
    images: OfferImageInputDto[],
    ownerUserId: string,
  ): Promise<NormalizedImageInput[]> {
    if (
      images.length < OFFER_LIMITS.MIN_IMAGES ||
      images.length > OFFER_LIMITS.MAX_IMAGES
    ) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_OFFER_IMAGES_COUNT',
        `يجب إرفاق ما بين ${OFFER_LIMITS.MIN_IMAGES} و ${OFFER_LIMITS.MAX_IMAGES} صور للعرض`,
      );
    }

    const assetIds = images.map((img) => img.mediaAssetId);
    const uniqueCount = new Set(assetIds).size;
    if (uniqueCount !== assetIds.length) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'DUPLICATE_OFFER_IMAGE',
        'لا يمكن تكرار نفس الصورة أكثر من مرة داخل العرض الواحد',
      );
    }

    await this.mediaService.assertAllOwnedByUser(assetIds, ownerUserId);

    const primaryCount = images.filter((img) => img.isPrimary === true).length;
    if (primaryCount > 1) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'MULTIPLE_PRIMARY_IMAGES',
        'يمكن تحديد صورة رئيسية واحدة فقط للعرض',
      );
    }

    const hasExplicitPrimary = primaryCount === 1;
    return images.map((img, idx) => ({
      mediaAssetId: img.mediaAssetId,
      isPrimary: hasExplicitPrimary ? Boolean(img.isPrimary) : idx === 0,
      sortOrder: img.sortOrder ?? idx,
    }));
  }

  private assertExpectedVersion(
    actualVersion: number,
    expectedVersion?: number,
  ): void {
    if (expectedVersion !== undefined && expectedVersion !== actualVersion) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'OFFER_STATE_CONFLICT',
        'تغيرت بيانات العرض منذ آخر تحميل؛ يرجى تحديث الصفحة والمحاولة مجدداً',
      );
    }
  }

  private serializeOffer(offer: OfferWithRelations) {
    const visibility = computeOfferVisibility({
      status: offer.status,
      startsAt: offer.startsAt,
      endsAt: offer.endsAt,
      merchantProfileStatus: offer.merchantProfile.status,
      merchantUserStatus: offer.merchantProfile.user.status,
    });

    const canMerchantReactivate =
      offer.status === OfferStatus.STOPPED &&
      offer.stoppedBy === OfferStopActor.MERCHANT &&
      offer.endsAt.getTime() > Date.now();

    return {
      id: offer.id,
      status: offer.status,
      isPublished: visibility.isPublished,
      visibilityStatus: visibility.visibilityStatus,
      version: offer.version,
      title: offer.title,
      description: offer.description,
      originalPrice: Number(offer.originalPrice),
      discountedPrice: Number(offer.discountedPrice),
      discountPercentage: offer.discountPercentage,
      currency: offer.currency,
      terms: offer.terms,
      startDate: formatYemenDate(offer.startsAt),
      endDate: formatYemenDate(offer.endsAt),
      startsAt: offer.startsAt,
      endsAt: offer.endsAt,
      publishedAt: offer.publishedAt,
      rejectionReason: offer.rejectionReason,
      changeRequestNotes: offer.changeRequestNotes,
      stoppedAt: offer.stoppedAt,
      stoppedBy: offer.stoppedBy,
      stopReason: offer.stopReason,
      canMerchantReactivate,
      expiredAt: offer.expiredAt,
      category: {
        id: offer.businessCategory.id,
        nameAr: offer.businessCategory.nameAr,
      },
      location: {
        governorate: {
          id: offer.governorate.id,
          nameAr: offer.governorate.nameAr,
        },
        district: {
          id: offer.district.id,
          nameAr: offer.district.nameAr,
        },
        detailedAddress: offer.detailedAddress,
      },
      images: offer.images.map((img) => ({
        id: img.id,
        mediaAssetId: img.mediaAssetId,
        url: `/api/v1/media/${img.mediaAssetId}/file`,
        mimeType: img.mediaAsset.mimeType,
        sizeBytes: Number(img.mediaAsset.sizeBytes),
        isPrimary: img.isPrimary,
        sortOrder: img.sortOrder,
      })),
      merchant: {
        id: offer.merchantProfile.id,
        userId: offer.merchantProfile.userId,
        businessName: offer.merchantProfile.businessName,
        status: offer.merchantProfile.status,
        contactPhone: offer.merchantProfile.contactPhone,
        whatsappPhone: offer.merchantProfile.whatsappPhone,
        ownerEmail: offer.merchantProfile.user.email,
        ownerFullName: offer.merchantProfile.user.profile?.fullName ?? null,
      },
      reviews: offer.reviews.map((review) => ({
        id: review.id,
        decision: review.decision,
        previousStatus: review.previousStatus,
        newStatus: review.newStatus,
        reason: review.reason,
        decidedAt: review.decidedAt,
        reviewer: {
          id: review.reviewerUser.id,
          email: review.reviewerUser.email,
          fullName: review.reviewerUser.profile?.fullName ?? null,
        },
      })),
      createdAt: offer.createdAt,
      updatedAt: offer.updatedAt,
    };
  }
}
