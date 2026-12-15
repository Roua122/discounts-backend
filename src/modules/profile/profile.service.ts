import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { PrismaService } from '../../prisma/prisma.service';
import { ReferenceDataService } from '../reference-data/reference-data.service';
import { UpdateProfileDto } from './dto/update-profile.dto';

@Injectable()
export class ProfileService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly referenceDataService: ReferenceDataService,
  ) {}

  async getOwnProfile(currentUser: AuthenticatedUser) {
    const user = await this.prisma.user.findUnique({
      where: { id: currentUser.userId },
      include: {
        profile: {
          include: {
            governorate: { select: { id: true, nameAr: true } },
            district: { select: { id: true, nameAr: true, governorateId: true } },
          },
        },
      },
    });

    if (!user) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'USER_NOT_FOUND',
        'الحساب غير موجود',
      );
    }

    return {
      userId: user.id,
      email: user.email,
      status: user.status,
      fullName: user.profile?.fullName ?? null,
      avatarAssetId: user.profile?.avatarAssetId ?? null,
      avatarUrl: user.profile?.avatarAssetId
        ? `/api/v1/media/${user.profile.avatarAssetId}/file`
        : null,
      governorateId: user.profile?.governorateId ?? null,
      governorate: user.profile?.governorate ?? null,
      districtId: user.profile?.districtId ?? null,
      district: user.profile?.district ?? null,
      updatedAt: user.profile?.updatedAt ?? user.updatedAt,
    };
  }

  async updateOwnProfile(
    currentUser: AuthenticatedUser,
    dto: UpdateProfileDto,
  ) {
    let normalizedFullName: string | null | undefined = undefined;
    if (dto.fullName !== undefined) {
      if (dto.fullName === null) {
        normalizedFullName = null;
      } else {
        const trimmed = dto.fullName.trim();
        if (trimmed.length === 0) {
          throw new AppException(
            HttpStatus.BAD_REQUEST,
            'INVALID_FULL_NAME',
            'الاسم الشخصي لا يمكن أن يكون فارغاً عند إدخاله',
          );
        }
        normalizedFullName = trimmed;
      }
    }

    if (dto.avatarAssetId !== undefined && dto.avatarAssetId !== null) {
      const asset = await this.prisma.mediaAsset.findUnique({
        where: { id: dto.avatarAssetId },
        select: { id: true, ownerUserId: true },
      });

      if (!asset) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'INVALID_MEDIA_ASSET',
          'الصورة الشخصية المحددة غير موجودة',
        );
      }

      if (asset.ownerUserId !== currentUser.userId) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'MEDIA_ASSET_FORBIDDEN',
          'لا يمكنك استخدام صورة لا تملكها',
        );
      }
    }

    const existingProfile = await this.prisma.userProfile.findUnique({
      where: { userId: currentUser.userId },
      select: { governorateId: true, districtId: true },
    });

    // Resolve governorateId & districtId with cascade reset (FR-MD-02 / AC-12)
    let nextGovernorateId = existingProfile?.governorateId ?? null;
    let nextDistrictId = existingProfile?.districtId ?? null;
    const locationTouched =
      dto.governorateId !== undefined || dto.districtId !== undefined;

    if (dto.governorateId !== undefined) {
      if (dto.governorateId !== nextGovernorateId && dto.districtId === undefined) {
        // Changing or clearing governorate automatically resets district
        nextDistrictId = null;
      }
      nextGovernorateId = dto.governorateId;
    }

    if (dto.districtId !== undefined) {
      nextDistrictId = dto.districtId;
    }

    if (nextGovernorateId === null && nextDistrictId !== null) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'GOVERNORATE_REQUIRED_FOR_DISTRICT',
        'يجب اختيار المحافظة قبل اختيار المديرية',
      );
    }

    if (locationTouched) {
      await this.referenceDataService.validateReferenceSelection({
        governorateId: nextGovernorateId,
        districtId: nextDistrictId,
      });
    }

    const updateData: {
      fullName?: string | null;
      avatarAssetId?: string | null;
      governorateId?: string | null;
      districtId?: string | null;
    } = {};

    if (normalizedFullName !== undefined) {
      updateData.fullName = normalizedFullName;
    }
    if (dto.avatarAssetId !== undefined) {
      updateData.avatarAssetId = dto.avatarAssetId;
    }
    if (locationTouched) {
      updateData.governorateId = nextGovernorateId;
      updateData.districtId = nextDistrictId;
    }

    const profile = await this.prisma.userProfile.upsert({
      where: { userId: currentUser.userId },
      update: updateData,
      create: {
        userId: currentUser.userId,
        fullName: normalizedFullName ?? null,
        avatarAssetId: dto.avatarAssetId ?? null,
        governorateId: locationTouched ? nextGovernorateId : null,
        districtId: locationTouched ? nextDistrictId : null,
      },
      include: {
        governorate: { select: { id: true, nameAr: true } },
        district: { select: { id: true, nameAr: true, governorateId: true } },
      },
    });

    return {
      userId: currentUser.userId,
      email: currentUser.email,
      status: currentUser.status,
      fullName: profile.fullName,
      avatarAssetId: profile.avatarAssetId,
      avatarUrl: profile.avatarAssetId
        ? `/api/v1/media/${profile.avatarAssetId}/file`
        : null,
      governorateId: profile.governorateId,
      governorate: profile.governorate,
      districtId: profile.districtId,
      district: profile.district,
      updatedAt: profile.updatedAt,
    };
  }
}
