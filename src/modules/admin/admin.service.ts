import { HttpStatus, Injectable } from '@nestjs/common';
import {
  AuthProvider,
  MerchantProfileStatus,
  MerchantReviewDecision,
  MerchantSubmissionStatus,
  Prisma,
  UserStatus,
} from '../../generated/prisma/client';
import { RoleCode } from '../../common/constants/roles';
import { normalizeEmail } from '../../common/email/email-normalizer';
import { isValidEmail } from '../../common/email/email-validator';
import { AppException } from '../../common/errors/app-exception';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';
import {
  ApproveMerchantDto,
  CreateAdminUserDto,
  ListMerchantsQueryDto,
  ListReviewsQueryDto,
  ReactivateMerchantDto,
  RejectMerchantDto,
  SuspendMerchantDto,
  UpdateUserStatusDto,
} from './dto/admin-merchant.dto';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService) {}

  async getMerchantStats() {
    const [pending, pendingEdits, approved, rejected, suspended, total] =
      await Promise.all([
        this.prisma.merchantProfile.count({
          where: { status: MerchantProfileStatus.PENDING },
        }),
        this.prisma.merchantProfile.count({
          where: {
            status: MerchantProfileStatus.APPROVED,
            submissions: {
              some: { status: MerchantSubmissionStatus.PENDING },
            },
          },
        }),
        this.prisma.merchantProfile.count({
          where: { status: MerchantProfileStatus.APPROVED },
        }),
        this.prisma.merchantProfile.count({
          where: { status: MerchantProfileStatus.REJECTED },
        }),
        this.prisma.merchantProfile.count({
          where: { status: MerchantProfileStatus.SUSPENDED },
        }),
        this.prisma.merchantProfile.count(),
      ]);

    return {
      pending,
      pendingEdits,
      approved,
      rejected,
      suspended,
      total,
    };
  }

  async listMerchants(query: ListMerchantsQueryDto) {
    const andFilters: Prisma.MerchantProfileWhereInput[] = [];

    if (query.status) {
      andFilters.push({ status: query.status });
    }

    if (query.hasPendingSubmission === true) {
      andFilters.push({
        submissions: {
          some: { status: MerchantSubmissionStatus.PENDING },
        },
      });
    } else if (query.hasPendingSubmission === false) {
      andFilters.push({
        submissions: {
          none: { status: MerchantSubmissionStatus.PENDING },
        },
      });
    }

    if (query.governorateId) {
      andFilters.push({
        OR: [
          { governorateId: query.governorateId },
          {
            submissions: {
              some: {
                governorateId: query.governorateId,
                status: MerchantSubmissionStatus.PENDING,
              },
            },
          },
        ],
      });
    }

    if (query.businessCategoryId) {
      andFilters.push({
        OR: [
          { businessCategoryId: query.businessCategoryId },
          {
            submissions: {
              some: {
                businessCategoryId: query.businessCategoryId,
                status: MerchantSubmissionStatus.PENDING,
              },
            },
          },
        ],
      });
    }

    if (query.search?.trim()) {
      const term = query.search.trim();
      andFilters.push({
        OR: [
          { businessName: { contains: term, mode: 'insensitive' } },
          { contactPhone: { contains: term, mode: 'insensitive' } },
          { user: { emailNormalized: { contains: term.toLowerCase() } } },
          {
            user: {
              profile: { fullName: { contains: term, mode: 'insensitive' } },
            },
          },
          {
            submissions: {
              some: {
                OR: [
                  { businessName: { contains: term, mode: 'insensitive' } },
                  { contactPhone: { contains: term, mode: 'insensitive' } },
                ],
              },
            },
          },
        ],
      });
    }

    const where: Prisma.MerchantProfileWhereInput =
      andFilters.length > 0 ? { AND: andFilters } : {};

    const skip = (query.page - 1) * query.limit;

    const [items, total] = await Promise.all([
      this.prisma.merchantProfile.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { updatedAt: 'desc' },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              status: true,
              profile: { select: { fullName: true } },
            },
          },
          businessCategory: { select: { id: true, nameAr: true } },
          governorate: { select: { id: true, nameAr: true } },
          district: { select: { id: true, nameAr: true } },
          submissions: {
            orderBy: { versionNo: 'desc' },
            take: 1,
            select: {
              id: true,
              versionNo: true,
              status: true,
              businessName: true,
              submittedAt: true,
            },
          },
        },
      }),
      this.prisma.merchantProfile.count({ where }),
    ]);

    return {
      items: items.map((item) => ({
        id: item.id,
        status: item.status,
        businessName: item.businessName,
        businessCategory: item.businessCategory,
        governorate: item.governorate,
        district: item.district,
        contactPhone: item.contactPhone,
        owner: {
          userId: item.user.id,
          email: item.user.email,
          status: item.user.status,
          fullName: item.user.profile?.fullName ?? null,
        },
        latestSubmission: item.submissions[0] ?? null,
        updatedAt: item.updatedAt,
      })),
      total,
    };
  }

  async getMerchantDetails(merchantProfileId: string) {
    const profile = await this.prisma.merchantProfile.findUnique({
      where: { id: merchantProfileId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            status: true,
            createdAt: true,
            profile: { select: { fullName: true } },
          },
        },
        businessCategory: { select: { id: true, nameAr: true } },
        governorate: { select: { id: true, nameAr: true } },
        district: { select: { id: true, nameAr: true } },
        submissions: {
          orderBy: { versionNo: 'desc' },
          include: {
            businessCategory: { select: { id: true, nameAr: true } },
            governorate: { select: { id: true, nameAr: true } },
            district: { select: { id: true, nameAr: true } },
            review: {
              include: {
                reviewerUser: {
                  select: {
                    id: true,
                    email: true,
                    profile: { select: { fullName: true } },
                  },
                },
              },
            },
          },
        },
        reviews: {
          orderBy: { decidedAt: 'desc' },
          include: {
            reviewerUser: {
              select: {
                id: true,
                email: true,
                profile: { select: { fullName: true } },
              },
            },
          },
        },
      },
    });

    if (!profile) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'MERCHANT_PROFILE_NOT_FOUND',
        'الملف التجاري غير موجود',
      );
    }

    return {
      id: profile.id,
      status: profile.status,
      approvedSnapshot: {
        businessName: profile.businessName,
        businessCategory: profile.businessCategory,
        governorate: profile.governorate,
        district: profile.district,
        detailedAddress: profile.detailedAddress,
        contactPhone: profile.contactPhone,
        whatsappPhone: profile.whatsappPhone,
        businessImageAssetId: profile.businessImageAssetId,
        businessImageUrl: profile.businessImageAssetId
          ? `/api/v1/media/${profile.businessImageAssetId}/file`
          : null,
        websiteUrl: profile.websiteUrl,
      },
      owner: {
        userId: profile.user.id,
        email: profile.user.email,
        status: profile.user.status,
        fullName: profile.user.profile?.fullName ?? null,
        createdAt: profile.user.createdAt,
      },
      submissions: profile.submissions.map((sub) => ({
        id: sub.id,
        versionNo: sub.versionNo,
        status: sub.status,
        businessName: sub.businessName,
        businessCategory: sub.businessCategory,
        governorate: sub.governorate,
        district: sub.district,
        detailedAddress: sub.detailedAddress,
        contactPhone: sub.contactPhone,
        whatsappPhone: sub.whatsappPhone,
        businessImageAssetId: sub.businessImageAssetId,
        businessImageUrl: sub.businessImageAssetId
          ? `/api/v1/media/${sub.businessImageAssetId}/file`
          : null,
        websiteUrl: sub.websiteUrl,
        submittedAt: sub.submittedAt,
        createdAt: sub.createdAt,
      })),
      reviews: profile.reviews.map((rev) => ({
        id: rev.id,
        submissionId: rev.submissionId,
        decision: rev.decision,
        previousStatus: rev.previousStatus,
        newStatus: rev.newStatus,
        reason: rev.reason,
        decidedAt: rev.decidedAt,
        reviewer: {
          userId: rev.reviewerUser.id,
          email: rev.reviewerUser.email,
          fullName: rev.reviewerUser.profile?.fullName ?? null,
        },
      })),
    };
  }

  async approveMerchant(
    merchantProfileId: string,
    reviewer: AuthenticatedUser,
    dto: ApproveMerchantDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const profile = await tx.merchantProfile.findUnique({
        where: { id: merchantProfileId },
      });

      if (!profile) {
        throw new AppException(
          HttpStatus.NOT_FOUND,
          'MERCHANT_PROFILE_NOT_FOUND',
          'الملف التجاري غير موجود',
        );
      }

      if (profile.status === MerchantProfileStatus.SUSPENDED) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'INVALID_STATUS_TRANSITION',
          'الملف التجاري معلق؛ يرجى إعادة تفعيله أولاً بدلاً من الاعتماد',
        );
      }

      const pendingSubmission = await tx.merchantSubmission.findFirst({
        where: {
          merchantProfileId: profile.id,
          status: MerchantSubmissionStatus.PENDING,
        },
        orderBy: { versionNo: 'desc' },
      });

      if (!pendingSubmission) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'NO_PENDING_SUBMISSION',
          'لا يوجد طلب مراجعة قيد الانتظار لهذا الملف التجاري',
        );
      }

      await tx.merchantSubmission.update({
        where: { id: pendingSubmission.id },
        data: { status: MerchantSubmissionStatus.APPROVED },
      });

      const updatedProfile = await tx.merchantProfile.update({
        where: { id: profile.id },
        data: {
          status: MerchantProfileStatus.APPROVED,
          businessName: pendingSubmission.businessName,
          businessCategoryId: pendingSubmission.businessCategoryId,
          governorateId: pendingSubmission.governorateId,
          districtId: pendingSubmission.districtId,
          detailedAddress: pendingSubmission.detailedAddress,
          contactPhone: pendingSubmission.contactPhone,
          whatsappPhone: pendingSubmission.whatsappPhone,
          businessImageAssetId: pendingSubmission.businessImageAssetId,
          websiteUrl: pendingSubmission.websiteUrl,
        },
      });

      const decision =
        profile.status === MerchantProfileStatus.APPROVED
          ? MerchantReviewDecision.APPROVE_EDIT
          : MerchantReviewDecision.APPROVE;

      const review = await tx.merchantReview.create({
        data: {
          merchantProfileId: profile.id,
          submissionId: pendingSubmission.id,
          reviewerUserId: reviewer.userId,
          decision,
          previousStatus: profile.status,
          newStatus: MerchantProfileStatus.APPROVED,
          reason: dto.reason?.trim() || null,
        },
      });

      return {
        merchantProfileId: updatedProfile.id,
        submissionId: pendingSubmission.id,
        decision,
        previousStatus: profile.status,
        newStatus: updatedProfile.status,
        reviewId: review.id,
        decidedAt: review.decidedAt,
      };
    });
  }

  async rejectMerchant(
    merchantProfileId: string,
    reviewer: AuthenticatedUser,
    dto: RejectMerchantDto,
  ) {
    const reason = dto.reason.trim();
    if (reason.length < 3) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'REJECTION_REASON_REQUIRED',
        'سبب الرفض إلزامي ويجب توضيحه لصاحب الملف',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const profile = await tx.merchantProfile.findUnique({
        where: { id: merchantProfileId },
      });

      if (!profile) {
        throw new AppException(
          HttpStatus.NOT_FOUND,
          'MERCHANT_PROFILE_NOT_FOUND',
          'الملف التجاري غير موجود',
        );
      }

      const pendingSubmission = await tx.merchantSubmission.findFirst({
        where: {
          merchantProfileId: profile.id,
          status: MerchantSubmissionStatus.PENDING,
        },
        orderBy: { versionNo: 'desc' },
      });

      if (!pendingSubmission) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'NO_PENDING_SUBMISSION',
          'لا يوجد طلب مراجعة قيد الانتظار لرفضه',
        );
      }

      await tx.merchantSubmission.update({
        where: { id: pendingSubmission.id },
        data: { status: MerchantSubmissionStatus.REJECTED },
      });

      // If rejecting an edit request on an already APPROVED profile, keep live APPROVED snapshot intact!
      const isEditRejection = profile.status === MerchantProfileStatus.APPROVED;
      const newStatus = isEditRejection
        ? MerchantProfileStatus.APPROVED
        : MerchantProfileStatus.REJECTED;
      const decision = isEditRejection
        ? MerchantReviewDecision.REJECT_EDIT
        : MerchantReviewDecision.REJECT;

      if (newStatus !== profile.status) {
        await tx.merchantProfile.update({
          where: { id: profile.id },
          data: { status: newStatus },
        });
      }

      const review = await tx.merchantReview.create({
        data: {
          merchantProfileId: profile.id,
          submissionId: pendingSubmission.id,
          reviewerUserId: reviewer.userId,
          decision,
          previousStatus: profile.status,
          newStatus,
          reason,
        },
      });

      return {
        merchantProfileId: profile.id,
        submissionId: pendingSubmission.id,
        decision,
        previousStatus: profile.status,
        newStatus,
        reason,
        reviewId: review.id,
        decidedAt: review.decidedAt,
      };
    });
  }

  async suspendMerchant(
    merchantProfileId: string,
    reviewer: AuthenticatedUser,
    dto: SuspendMerchantDto,
  ) {
    const reason = dto.reason.trim();
    if (reason.length < 3) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'SUSPEND_REASON_REQUIRED',
        'سبب التعليق إلزامي',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const profile = await tx.merchantProfile.findUnique({
        where: { id: merchantProfileId },
      });

      if (!profile) {
        throw new AppException(
          HttpStatus.NOT_FOUND,
          'MERCHANT_PROFILE_NOT_FOUND',
          'الملف التجاري غير موجود',
        );
      }

      if (profile.status !== MerchantProfileStatus.APPROVED) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'INVALID_STATUS_TRANSITION',
          'لا يمكن تعليق إلا الملف التجاري المعتمد (APPROVED)',
        );
      }

      await tx.merchantProfile.update({
        where: { id: profile.id },
        data: { status: MerchantProfileStatus.SUSPENDED },
      });

      const review = await tx.merchantReview.create({
        data: {
          merchantProfileId: profile.id,
          submissionId: null,
          reviewerUserId: reviewer.userId,
          decision: MerchantReviewDecision.SUSPEND,
          previousStatus: MerchantProfileStatus.APPROVED,
          newStatus: MerchantProfileStatus.SUSPENDED,
          reason,
        },
      });

      return {
        merchantProfileId: profile.id,
        previousStatus: MerchantProfileStatus.APPROVED,
        newStatus: MerchantProfileStatus.SUSPENDED,
        reason,
        reviewId: review.id,
        decidedAt: review.decidedAt,
      };
    });
  }

  async reactivateMerchant(
    merchantProfileId: string,
    reviewer: AuthenticatedUser,
    dto: ReactivateMerchantDto,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const profile = await tx.merchantProfile.findUnique({
        where: { id: merchantProfileId },
      });

      if (!profile) {
        throw new AppException(
          HttpStatus.NOT_FOUND,
          'MERCHANT_PROFILE_NOT_FOUND',
          'الملف التجاري غير موجود',
        );
      }

      if (profile.status !== MerchantProfileStatus.SUSPENDED) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'INVALID_STATUS_TRANSITION',
          'لا يمكن إعادة تفعيل إلا الملف التجاري المعلق (SUSPENDED)',
        );
      }

      await tx.merchantProfile.update({
        where: { id: profile.id },
        data: { status: MerchantProfileStatus.APPROVED },
      });

      const review = await tx.merchantReview.create({
        data: {
          merchantProfileId: profile.id,
          submissionId: null,
          reviewerUserId: reviewer.userId,
          decision: MerchantReviewDecision.REACTIVATE,
          previousStatus: MerchantProfileStatus.SUSPENDED,
          newStatus: MerchantProfileStatus.APPROVED,
          reason: dto.reason?.trim() || null,
        },
      });

      return {
        merchantProfileId: profile.id,
        previousStatus: MerchantProfileStatus.SUSPENDED,
        newStatus: MerchantProfileStatus.APPROVED,
        reason: review.reason,
        reviewId: review.id,
        decidedAt: review.decidedAt,
      };
    });
  }

  async listReviews(query: ListReviewsQueryDto) {
    const where: Prisma.MerchantReviewWhereInput = {};
    if (query.merchantProfileId) {
      where.merchantProfileId = query.merchantProfileId;
    }
    if (query.reviewerUserId) {
      where.reviewerUserId = query.reviewerUserId;
    }
    if (query.decision) {
      where.decision = query.decision;
    }

    const skip = (query.page - 1) * query.limit;

    const [items, total] = await Promise.all([
      this.prisma.merchantReview.findMany({
        where,
        skip,
        take: query.limit,
        orderBy: { decidedAt: 'desc' },
        include: {
          merchantProfile: {
            select: {
              id: true,
              businessName: true,
              status: true,
            },
          },
          reviewerUser: {
            select: {
              id: true,
              email: true,
              profile: { select: { fullName: true } },
            },
          },
        },
      }),
      this.prisma.merchantReview.count({ where }),
    ]);

    return {
      items: items.map((rev) => ({
        id: rev.id,
        merchantProfileId: rev.merchantProfileId,
        merchantBusinessName: rev.merchantProfile.businessName,
        submissionId: rev.submissionId,
        decision: rev.decision,
        previousStatus: rev.previousStatus,
        newStatus: rev.newStatus,
        reason: rev.reason,
        decidedAt: rev.decidedAt,
        reviewer: {
          userId: rev.reviewerUser.id,
          email: rev.reviewerUser.email,
          fullName: rev.reviewerUser.profile?.fullName ?? null,
        },
      })),
      total,
    };
  }

  /**
   * FR-ADM-04: Lists all authorized admin accounts and their roles/permissions.
   */
  async listAdminUsers() {
    const admins = await this.prisma.user.findMany({
      where: {
        userRoles: {
          some: { role: { code: RoleCode.ADMIN } },
        },
      },
      orderBy: { createdAt: 'asc' },
      include: {
        profile: { select: { fullName: true } },
        userRoles: {
          include: {
            role: {
              include: {
                permissions: {
                  include: { permission: true },
                },
              },
            },
          },
        },
      },
    });

    return admins.map((u) => {
      const permissions = Array.from(
        new Set(
          u.userRoles.flatMap((ur) =>
            ur.role.permissions.map((rp) => rp.permission.code),
          ),
        ),
      );
      return {
        userId: u.id,
        email: u.email,
        status: u.status,
        fullName: u.profile?.fullName ?? null,
        roles: u.userRoles.map((ur) => ur.role.code),
        permissions,
        createdAt: u.createdAt,
      };
    });
  }

  /**
   * FR-ADM-04 / BR-14: Internal authorized path for provisioning Admin accounts.
   */
  async createOrGrantAdminUser(dto: CreateAdminUserDto) {
    const emailNormalized = normalizeEmail(dto.email);
    if (!isValidEmail(emailNormalized)) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_EMAIL',
        'صيغة البريد الإلكتروني غير صالحة',
      );
    }

    const adminRole = await this.prisma.role.findUnique({
      where: { code: RoleCode.ADMIN },
    });
    if (!adminRole) {
      throw new AppException(
        HttpStatus.INTERNAL_SERVER_ERROR,
        'ROLE_NOT_SEEDED',
        'دور الإدارة غير مهيأ في قاعدة البيانات',
      );
    }

    const now = new Date();

    const user = await this.prisma.$transaction(async (tx) => {
      const savedUser = await tx.user.upsert({
        where: { emailNormalized },
        update: { status: UserStatus.ACTIVE },
        create: {
          email: emailNormalized,
          emailNormalized,
          status: UserStatus.ACTIVE,
          emailVerifiedAt: now,
        },
      });

      await tx.userProfile.upsert({
        where: { userId: savedUser.id },
        update: dto.fullName?.trim() ? { fullName: dto.fullName.trim() } : {},
        create: {
          userId: savedUser.id,
          fullName: dto.fullName?.trim() || 'مسؤول النظام',
        },
      });

      await tx.authIdentity.upsert({
        where: {
          provider_providerSubject: {
            provider: AuthProvider.EMAIL,
            providerSubject: emailNormalized,
          },
        },
        update: {},
        create: {
          userId: savedUser.id,
          provider: AuthProvider.EMAIL,
          providerSubject: emailNormalized,
        },
      });

      await tx.userRole.upsert({
        where: {
          userId_roleId: {
            userId: savedUser.id,
            roleId: adminRole.id,
          },
        },
        update: {},
        create: {
          userId: savedUser.id,
          roleId: adminRole.id,
        },
      });

      return tx.user.findUniqueOrThrow({
        where: { id: savedUser.id },
        include: {
          profile: true,
          userRoles: { include: { role: true } },
        },
      });
    });

    return {
      userId: user.id,
      email: user.email,
      status: user.status,
      fullName: user.profile?.fullName ?? null,
      roles: user.userRoles.map((ur) => ur.role.code),
    };
  }

  /**
   * FR-AUTH-12 / NFR-05: Suspend or reactivate a personal user account.
   * Suspending immediately revokes all active sessions and unconsumed refresh tokens.
   */
  async updateUserStatus(
    userId: string,
    dto: UpdateUserStatusDto,
    currentAdmin: AuthenticatedUser,
  ) {
    if (userId === currentAdmin.userId && dto.status === UserStatus.SUSPENDED) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'CANNOT_SUSPEND_SELF',
        'لا يمكنك تعليق حسابك الإداري الحالي',
      );
    }

    const now = new Date();

    const updated = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.user.findUnique({ where: { id: userId } });
      if (!existing) {
        throw new AppException(
          HttpStatus.NOT_FOUND,
          'USER_NOT_FOUND',
          'الحساب غير موجود',
        );
      }

      const saved = await tx.user.update({
        where: { id: userId },
        data: { status: dto.status },
      });

      if (dto.status === UserStatus.SUSPENDED) {
        const activeSessions = await tx.userSession.findMany({
          where: { userId, revokedAt: null },
          select: { id: true },
        });
        const sessionIds = activeSessions.map((s) => s.id);

        if (sessionIds.length > 0) {
          await tx.userSession.updateMany({
            where: { id: { in: sessionIds } },
            data: { revokedAt: now },
          });
          await tx.refreshToken.updateMany({
            where: { sessionId: { in: sessionIds }, consumedAt: null },
            data: { consumedAt: now },
          });
        }
      }

      return saved;
    });

    return {
      userId: updated.id,
      email: updated.email,
      status: updated.status,
      updatedAt: updated.updatedAt,
    };
  }
}
