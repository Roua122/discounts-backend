import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  OfferReviewDecision,
  OfferStatus,
} from '../../../generated/prisma/client';
import { OFFER_LIMITS } from '../offers.constants';

export class ListAdminOffersQueryDto {
  @IsOptional()
  @IsEnum(OfferStatus, { message: 'حالة العرض غير صالحة' })
  status?: OfferStatus;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true' || value === true) return true;
    if (value === 'false' || value === false) return false;
    return undefined;
  })
  @IsBoolean()
  hasPendingEdit?: boolean;

  @IsOptional()
  @IsUUID('4')
  merchantProfileId?: string;

  @IsOptional()
  @IsUUID('4')
  governorateId?: string;

  @IsOptional()
  @IsUUID('4')
  businessCategoryId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 20;
}

export class ApproveOfferDto {
  @IsOptional()
  @IsString()
  @MaxLength(OFFER_LIMITS.REASON_MAX_LENGTH)
  note?: string;

  /**
   * Optional optimistic concurrency version guard (OPEN-15).
   */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}

export class RejectOfferDto {
  @IsString({ message: 'سبب الرفض مطلوب' })
  @MinLength(OFFER_LIMITS.REASON_MIN_LENGTH, {
    message: `سبب الرفض يجب ألا يقل عن ${OFFER_LIMITS.REASON_MIN_LENGTH} أحرف`,
  })
  @MaxLength(OFFER_LIMITS.REASON_MAX_LENGTH, {
    message: `سبب الرفض يجب ألا يتجاوز ${OFFER_LIMITS.REASON_MAX_LENGTH} حرفاً`,
  })
  reason!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}

export class RequestOfferChangesDto {
  @IsString({ message: 'ملاحظات طلب التعديل مطلوبة' })
  @MinLength(OFFER_LIMITS.REASON_MIN_LENGTH, {
    message: `ملاحظات طلب التعديل يجب ألا تقل عن ${OFFER_LIMITS.REASON_MIN_LENGTH} أحرف`,
  })
  @MaxLength(OFFER_LIMITS.REASON_MAX_LENGTH, {
    message: `ملاحظات طلب التعديل يجب ألا تتجاوز ${OFFER_LIMITS.REASON_MAX_LENGTH} حرفاً`,
  })
  notes!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedVersion?: number;
}

export class AdminStopOfferDto {
  @IsString({ message: 'سبب الإيقاف الإداري مطلوب' })
  @MinLength(OFFER_LIMITS.REASON_MIN_LENGTH, {
    message: `سبب الإيقاف الإداري يجب ألا يقل عن ${OFFER_LIMITS.REASON_MIN_LENGTH} أحرف`,
  })
  @MaxLength(OFFER_LIMITS.REASON_MAX_LENGTH, {
    message: `سبب الإيقاف الإداري يجب ألا يتجاوز ${OFFER_LIMITS.REASON_MAX_LENGTH} حرفاً`,
  })
  reason!: string;
}

export class AdminReactivateOfferDto {
  @IsOptional()
  @IsString()
  @MaxLength(OFFER_LIMITS.REASON_MAX_LENGTH)
  reason?: string;
}

export class ListOfferReviewsQueryDto {
  @IsOptional()
  @IsUUID('4')
  offerId?: string;

  @IsOptional()
  @IsUUID('4')
  reviewerUserId?: string;

  @IsOptional()
  @IsEnum(OfferReviewDecision)
  decision?: OfferReviewDecision;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 20;
}
