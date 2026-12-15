import { HttpStatus, Injectable } from '@nestjs/common';
import { AppException } from '../../common/errors/app-exception';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateCategoryDto,
  CreateDistrictDto,
  CreateGovernorateDto,
  UpdateCategoryDto,
  UpdateDistrictDto,
  UpdateGovernorateDto,
} from './dto/reference-data.dto';

@Injectable()
export class ReferenceDataService {
  constructor(private readonly prisma: PrismaService) {}

  async listCategories(onlyActive = true) {
    return this.prisma.businessCategory.findMany({
      where: onlyActive ? { isActive: true } : undefined,
      orderBy: { nameAr: 'asc' },
    });
  }

  async listGovernorates(onlyActive = true) {
    return this.prisma.governorate.findMany({
      where: onlyActive ? { isActive: true } : undefined,
      orderBy: { nameAr: 'asc' },
    });
  }

  async listDistrictsByGovernorate(governorateId: string, onlyActive = true) {
    const governorate = await this.prisma.governorate.findUnique({
      where: { id: governorateId },
      select: { id: true, isActive: true },
    });

    if (!governorate || (onlyActive && !governorate.isActive)) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'GOVERNORATE_NOT_FOUND',
        'المحافظة المحددة غير موجودة أو غير مفعلة',
      );
    }

    return this.prisma.district.findMany({
      where: {
        governorateId,
        ...(onlyActive ? { isActive: true } : {}),
      },
      orderBy: { nameAr: 'asc' },
    });
  }

  async createCategory(dto: CreateCategoryDto) {
    return this.prisma.businessCategory.create({
      data: { nameAr: dto.nameAr.trim() },
    });
  }

  async updateCategory(id: string, dto: UpdateCategoryDto) {
    const existing = await this.prisma.businessCategory.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'CATEGORY_NOT_FOUND',
        'التصنيف غير موجود',
      );
    }

    return this.prisma.businessCategory.update({
      where: { id },
      data: {
        ...(dto.nameAr !== undefined ? { nameAr: dto.nameAr.trim() } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async createGovernorate(dto: CreateGovernorateDto) {
    return this.prisma.governorate.create({
      data: { nameAr: dto.nameAr.trim() },
    });
  }

  async updateGovernorate(id: string, dto: UpdateGovernorateDto) {
    const existing = await this.prisma.governorate.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'GOVERNORATE_NOT_FOUND',
        'المحافظة غير موجودة',
      );
    }

    return this.prisma.governorate.update({
      where: { id },
      data: {
        ...(dto.nameAr !== undefined ? { nameAr: dto.nameAr.trim() } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  async createDistrict(dto: CreateDistrictDto) {
    const gov = await this.prisma.governorate.findUnique({
      where: { id: dto.governorateId },
      select: { id: true },
    });
    if (!gov) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'GOVERNORATE_NOT_FOUND',
        'المحافظة المحددة غير موجودة',
      );
    }

    return this.prisma.district.create({
      data: {
        governorateId: dto.governorateId,
        nameAr: dto.nameAr.trim(),
      },
    });
  }

  async updateDistrict(id: string, dto: UpdateDistrictDto) {
    const existing = await this.prisma.district.findUnique({ where: { id } });
    if (!existing) {
      throw new AppException(
        HttpStatus.NOT_FOUND,
        'DISTRICT_NOT_FOUND',
        'المديرية غير موجودة',
      );
    }

    return this.prisma.district.update({
      where: { id },
      data: {
        ...(dto.nameAr !== undefined ? { nameAr: dto.nameAr.trim() } : {}),
        ...(dto.isActive !== undefined ? { isActive: dto.isActive } : {}),
      },
    });
  }

  /**
   * Server-side validation for FR-MD-03 / AC-12:
   * Checks active category, active governorate, and that district belongs to governorate.
   */
  async validateReferenceSelection(params: {
    businessCategoryId?: string | null;
    governorateId?: string | null;
    districtId?: string | null;
  }): Promise<void> {
    if (params.businessCategoryId) {
      const category = await this.prisma.businessCategory.findUnique({
        where: { id: params.businessCategoryId },
        select: { id: true, isActive: true },
      });
      if (!category || !category.isActive) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'INVALID_BUSINESS_CATEGORY',
          'تصنيف النشاط التجاري غير صالح أو غير مفعل',
        );
      }
    }

    if (params.districtId && !params.governorateId) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'GOVERNORATE_REQUIRED_FOR_DISTRICT',
        'يجب اختيار المحافظة قبل اختيار المديرية',
      );
    }

    if (params.governorateId) {
      const governorate = await this.prisma.governorate.findUnique({
        where: { id: params.governorateId },
        select: { id: true, isActive: true },
      });
      if (!governorate || !governorate.isActive) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'INVALID_GOVERNORATE',
          'المحافظة المحددة غير صالحة أو غير مفعلة',
        );
      }
    }

    if (params.districtId && params.governorateId) {
      const district = await this.prisma.district.findUnique({
        where: { id: params.districtId },
        select: { id: true, governorateId: true, isActive: true },
      });
      if (!district || !district.isActive) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'INVALID_DISTRICT',
          'المديرية المحددة غير صالحة أو غير مفعلة',
        );
      }
      if (district.governorateId !== params.governorateId) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'DISTRICT_GOVERNORATE_MISMATCH',
          'المديرية المختارة لا تتبع المحافظة المحددة',
        );
      }
    }
  }
}
