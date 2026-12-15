import { HttpStatus, Injectable } from '@nestjs/common';
import {
  MerchantProfileStatus,
  MerchantSubmissionStatus,
  UserStatus,
} from '../../generated/prisma/client';
import { RoleCode } from '../../common/constants/roles';
import { AppException } from '../../common/errors/app-exception';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';
import { MediaService } from '../media/media.service';
import { ReferenceDataService } from '../reference-data/reference-data.service';
import {
  SaveMerchantDraftDto,
  SubmitMerchantSubmissionDto,
} from './dto/merchant-submission.dto';

@Injectable()
export class MerchantService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly referenceDataService: ReferenceDataService,
    private readonly mediaService: MediaService,
  ) {}

  /**
   * FR-ROLE-03 / UC-10 / FR-PRF-04 / AC-15:
   * Allows a consumer (or newly signed-up merchant) to initialize their single merchant profile
   * on the same unified account. Completely idempotent under concurrent calls.
   */
  async registerAsMerchant(currentUser: AuthenticatedUser) {
    const merchantRole = await this.prisma.role.findUnique({
      where: { code: RoleCode.MERCHANT },
    });

    if (!merchantRole) {
      throw new AppException(
        HttpStatus.INTERNAL_SERVER_ERROR,
        'ROLE_NOT_SEEDED',
        'دور التاجر غير مهيأ في قاعدة البيانات',
      );
    }

    const result = await this.prisma.$transaction(async (tx) => {
      await tx.userRole.upsert({
        where: {
          userId_roleId: {
            userId: currentUser.userId,
            roleId: merchantRole.id,
          },
        },
        update: {},
        create: {
          userId: currentUser.userId,
          roleId: merchantRole.id,
        },
      });

      const existing = await tx.merchantProfile.findUnique({
        where: { userId: currentUser.userId },
      });

      if (existing) {
        return { profile: existing, created: false };
      }

      try {
        const createdProfile = await tx.merchantProfile.create({
          data: {
            userId: currentUser.userId,
            status: MerchantProfileStatus.DRAFT,
          },
        });
        return { profile: createdProfile, created: true };
      } catch (error: unknown) {
        if (!this.isUniqueConstraintError(error)) {
          throw error;
        }
        const concurrentExisting = await tx.merchantProfile.findUnique({
          where: { userId: currentUser.userId },
        });
        if (!concurrentExisting) {
          throw error;
        }
        return { profile: concurrentExisting, created: false };
      }
    });

    const fullProfile = await this.getOwnMerchantProfile(currentUser);
    return {
      created: result.created,
      ...fullProfile,
    };
  }

  async getOwnMerchantProfile(currentUser: AuthenticatedUser) {
    const profile = await this.prisma.merchantProfile.findUnique({
      where: { userId: currentUser.userId },
      include: {
        businessCategory: { select: { id: true, nameAr: true } },
        governorate: { select: { id: true, nameAr: true } },
        district: { select: { id: true, nameAr: true, governorateId: true } },
        submissions: {
          orderBy: { versionNo: 'desc' },
          take: 1,
          include: {
            businessCategory: { select: { id: true, nameAr: true } },
            governorate: { select: { id: true, nameAr: true } },
            district: {
              select: { id: true, nameAr: true, governorateId: true },
            },
            review: {
              select: {
                id: true,
                decision: true,
                reason: true,
                decidedAt: true,
              },
            },
          },
        },
        reviews: {
          orderBy: { decidedAt: 'desc' },
          take: 1,
          select: {
            id: true,
            decision: true,
            previousStatus: true,
            newStatus: true,
            reason: true,
            decidedAt: true,
          },
        },
      },
    });

    if (!profile) {
      return {
        exists: false,
        status: 'NONE',
        merchantProfile: null,
        latestSubmission: null,
        latestReview: null,
        hasPendingSubmission: false,
        canCreateOffers: false,
      };
    }

    const latestSubmission = profile.submissions[0] ?? null;
    const latestReview = profile.reviews[0] ?? null;

    return {
      exists: true,
      status: profile.status,
      merchantProfile: {
        id: profile.id,
        status: profile.status,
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
        createdAt: profile.createdAt,
        updatedAt: profile.updatedAt,
      },
      latestSubmission: latestSubmission
        ? {
            id: latestSubmission.id,
            versionNo: latestSubmission.versionNo,
            status: latestSubmission.status,
            businessName: latestSubmission.businessName,
            businessCategory: latestSubmission.businessCategory,
            governorate: latestSubmission.governorate,
            district: latestSubmission.district,
            detailedAddress: latestSubmission.detailedAddress,
            contactPhone: latestSubmission.contactPhone,
            whatsappPhone: latestSubmission.whatsappPhone,
            businessImageAssetId: latestSubmission.businessImageAssetId,
            businessImageUrl: latestSubmission.businessImageAssetId
              ? `/api/v1/media/${latestSubmission.businessImageAssetId}/file`
              : null,
            websiteUrl: latestSubmission.websiteUrl,
            submittedAt: latestSubmission.submittedAt,
            review: latestSubmission.review,
          }
        : null,
      latestReview,
      hasPendingSubmission:
        latestSubmission?.status === MerchantSubmissionStatus.PENDING,
      canCreateOffers:
        currentUser.status === UserStatus.ACTIVE &&
        profile.status === MerchantProfileStatus.APPROVED,
    };
  }

  async saveDraft(currentUser: AuthenticatedUser, dto: SaveMerchantDraftDto) {
    const profile = await this.ensureMerchantProfileForWrite(currentUser);

    if (profile.status === MerchantProfileStatus.SUSPENDED) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'MERCHANT_PROFILE_SUSPENDED',
        'الملف التجاري معلق حالياً ولا يمكن تعديله حتى إعادة التفعيل من الإدارة',
      );
    }

    await this.referenceDataService.validateReferenceSelection({
      businessCategoryId: dto.businessCategoryId,
      governorateId: dto.governorateId,
      districtId: dto.districtId,
    });

    if (dto.businessImageAssetId) {
      await this.mediaService.assertOwnedByUser(
        dto.businessImageAssetId,
        currentUser.userId,
      );
    }

    const pendingSubmission = await this.prisma.merchantSubmission.findFirst({
      where: {
        merchantProfileId: profile.id,
        status: MerchantSubmissionStatus.PENDING,
      },
      select: { id: true },
    });

    if (pendingSubmission) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'SUBMISSION_ALREADY_PENDING',
        'يوجد طلب مراجعة قيد الانتظار حالياً؛ يرجى انتظار قرار الإدارة قبل إرسال تعديل جديد',
      );
    }

    const existingDraft = await this.prisma.merchantSubmission.findFirst({
      where: {
        merchantProfileId: profile.id,
        status: MerchantSubmissionStatus.DRAFT,
      },
      orderBy: { versionNo: 'desc' },
    });

    const data = this.buildDraftFields(dto);

    const saved = existingDraft
      ? await this.prisma.merchantSubmission.update({
          where: { id: existingDraft.id },
          data,
        })
      : await this.prisma.merchantSubmission.create({
          data: {
            merchantProfileId: profile.id,
            versionNo: await this.getNextVersionNo(profile.id),
            status: MerchantSubmissionStatus.DRAFT,
            ...data,
          },
        });

    return {
      submissionId: saved.id,
      versionNo: saved.versionNo,
      status: saved.status,
      merchantProfileStatus: profile.status,
      updatedAt: saved.updatedAt,
    };
  }

  /**
   * Handles:
   * - Initial submission (DRAFT -> PENDING) [UC-06 / AC-08]
   * - Resubmission after rejection (REJECTED -> PENDING) [UC-08 / AC-13]
   * - Edit submission on APPROVED profile (keeps profile APPROVED with old live data, creates PENDING submission) [UC-09 / FR-PRF-07 / AC-11]
   */
  async submitForReview(
    currentUser: AuthenticatedUser,
    dto: SubmitMerchantSubmissionDto,
  ) {
    const profile = await this.ensureMerchantProfileForWrite(currentUser);

    if (profile.status === MerchantProfileStatus.SUSPENDED) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'MERCHANT_PROFILE_SUSPENDED',
        'الملف التجاري معلق حالياً ولا يمكن إرسال تعديلات قبل إعادة التفعيل',
      );
    }

    const trimmedName = dto.businessName.trim();
    const trimmedAddress = dto.detailedAddress.trim();
    if (!trimmedName || !trimmedAddress) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        'اسم النشاط والعنوان التفصيلي مطلوبان ولا يمكن أن يكونا فارغين',
      );
    }

    // FR-MD-03 / AC-12 server-side reference validation
    await this.referenceDataService.validateReferenceSelection({
      businessCategoryId: dto.businessCategoryId,
      governorateId: dto.governorateId,
      districtId: dto.districtId,
    });

    if (dto.businessImageAssetId) {
      await this.mediaService.assertOwnedByUser(
        dto.businessImageAssetId,
        currentUser.userId,
      );
    }

    const now = new Date();

    const submitted = await this.prisma.$transaction(async (tx) => {
      const existingPending = await tx.merchantSubmission.findFirst({
        where: {
          merchantProfileId: profile.id,
          status: MerchantSubmissionStatus.PENDING,
        },
        select: { id: true },
      });

      if (existingPending) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'SUBMISSION_ALREADY_PENDING',
          'يوجد طلب مراجعة قيد الانتظار حالياً؛ لا يمكن إرسال طلب آخر قبل البت فيه',
        );
      }

      const existingDraft = await tx.merchantSubmission.findFirst({
        where: {
          merchantProfileId: profile.id,
          status: MerchantSubmissionStatus.DRAFT,
        },
        orderBy: { versionNo: 'desc' },
      });

      const submissionPayload = {
        status: MerchantSubmissionStatus.PENDING,
        businessName: trimmedName,
        businessCategoryId: dto.businessCategoryId,
        governorateId: dto.governorateId,
        districtId: dto.districtId,
        detailedAddress: trimmedAddress,
        contactPhone: dto.contactPhone.trim(),
        whatsappPhone: dto.whatsappPhone?.trim() || null,
        businessImageAssetId: dto.businessImageAssetId ?? null,
        websiteUrl: dto.websiteUrl?.trim() || null,
        submittedAt: now,
      };

      const submission = existingDraft
        ? await tx.merchantSubmission.update({
            where: { id: existingDraft.id },
            data: submissionPayload,
          })
        : await tx.merchantSubmission.create({
            data: {
              merchantProfileId: profile.id,
              versionNo: await this.getNextVersionNoTx(tx, profile.id),
              ...submissionPayload,
            },
          });

      // Only transition profile to PENDING if it is DRAFT or REJECTED.
      // If already APPROVED, keep APPROVED live snapshot untouched until admin approves edits (FR-PRF-07 / AC-11).
      let newProfileStatus = profile.status;
      if (
        profile.status === MerchantProfileStatus.DRAFT ||
        profile.status === MerchantProfileStatus.REJECTED
      ) {
        await tx.merchantProfile.update({
          where: { id: profile.id },
          data: { status: MerchantProfileStatus.PENDING },
        });
        newProfileStatus = MerchantProfileStatus.PENDING;
      }

      return { submission, newProfileStatus };
    });

    return {
      submissionId: submitted.submission.id,
      versionNo: submitted.submission.versionNo,
      submissionStatus: submitted.submission.status,
      merchantProfileStatus: submitted.newProfileStatus,
      submittedAt: submitted.submission.submittedAt,
      isEditRequestOnApprovedProfile:
        profile.status === MerchantProfileStatus.APPROVED,
    };
  }

  private async ensureMerchantProfileForWrite(currentUser: AuthenticatedUser) {
    let profile = await this.prisma.merchantProfile.findUnique({
      where: { userId: currentUser.userId },
    });

    if (profile) {
      return profile;
    }

    if (!currentUser.roles.includes(RoleCode.MERCHANT)) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'MERCHANT_ROLE_REQUIRED',
        'يرجى التسجيل كتاجر أولاً عبر مسار التسجيل كتاجر قبل إعداد الملف التجاري',
      );
    }

    try {
      profile = await this.prisma.merchantProfile.create({
        data: {
          userId: currentUser.userId,
          status: MerchantProfileStatus.DRAFT,
        },
      });
      return profile;
    } catch (error: unknown) {
      if (!this.isUniqueConstraintError(error)) {
        throw error;
      }
      const concurrent = await this.prisma.merchantProfile.findUnique({
        where: { userId: currentUser.userId },
      });
      if (!concurrent) throw error;
      return concurrent;
    }
  }

  private buildDraftFields(dto: SaveMerchantDraftDto) {
    return {
      ...(dto.businessName !== undefined
        ? { businessName: dto.businessName?.trim() || null }
        : {}),
      ...(dto.businessCategoryId !== undefined
        ? { businessCategoryId: dto.businessCategoryId }
        : {}),
      ...(dto.governorateId !== undefined
        ? { governorateId: dto.governorateId }
        : {}),
      ...(dto.districtId !== undefined ? { districtId: dto.districtId } : {}),
      ...(dto.detailedAddress !== undefined
        ? { detailedAddress: dto.detailedAddress?.trim() || null }
        : {}),
      ...(dto.contactPhone !== undefined
        ? { contactPhone: dto.contactPhone?.trim() || null }
        : {}),
      ...(dto.whatsappPhone !== undefined
        ? { whatsappPhone: dto.whatsappPhone?.trim() || null }
        : {}),
      ...(dto.businessImageAssetId !== undefined
        ? { businessImageAssetId: dto.businessImageAssetId }
        : {}),
      ...(dto.websiteUrl !== undefined
        ? { websiteUrl: dto.websiteUrl?.trim() || null }
        : {}),
    };
  }

  private async getNextVersionNo(merchantProfileId: string): Promise<number> {
    const latest = await this.prisma.merchantSubmission.findFirst({
      where: { merchantProfileId },
      orderBy: { versionNo: 'desc' },
      select: { versionNo: true },
    });
    return (latest?.versionNo ?? 0) + 1;
  }

  private async getNextVersionNoTx(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    merchantProfileId: string,
  ): Promise<number> {
    const latest = await tx.merchantSubmission.findFirst({
      where: { merchantProfileId },
      orderBy: { versionNo: 'desc' },
      select: { versionNo: true },
    });
    return (latest?.versionNo ?? 0) + 1;
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === 'P2002'
    );
  }
}
