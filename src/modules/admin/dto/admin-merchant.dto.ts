import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import {
  MerchantProfileStatus,
  MerchantReviewDecision,
  UserStatus,
} from '../../../generated/prisma/client';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';

export class ListMerchantsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsEnum(MerchantProfileStatus, { message: 'حالة الملف التجاري غير صالحة' })
  status?: MerchantProfileStatus;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  hasPendingSubmission?: boolean;

  @IsOptional()
  @IsUUID('4', { message: 'معرّف المحافظة يجب أن يكون UUID صالحاً' })
  governorateId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'معرّف التصنيف يجب أن يكون UUID صالحاً' })
  businessCategoryId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class ApproveMerchantDto {
  @IsOptional()
  @IsString({ message: 'الملاحظة يجب أن تكون نصاً' })
  @MaxLength(500, { message: 'الملاحظة يجب ألا تتجاوز 500 حرف' })
  reason?: string;
}

export class RejectMerchantDto {
  @IsString({ message: 'سبب الرفض يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'سبب الرفض إلزامي' })
  @MinLength(3, { message: 'يجب توضيح سبب الرفض بشكل كافٍ (3 أحرف على الأقل)' })
  @MaxLength(500, { message: 'سبب الرفض يجب ألا يتجاوز 500 حرف' })
  reason!: string;
}

export class SuspendMerchantDto {
  @IsString({ message: 'سبب التعليق يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'سبب التعليق إلزامي' })
  @MinLength(3, {
    message: 'يجب توضيح سبب التعليق بشكل كافٍ (3 أحرف على الأقل)',
  })
  @MaxLength(500, { message: 'سبب التعليق يجب ألا يتجاوز 500 حرف' })
  reason!: string;
}

export class ReactivateMerchantDto {
  @IsOptional()
  @IsString({ message: 'سبب إعادة التفعيل يجب أن يكون نصاً' })
  @MaxLength(500, { message: 'سبب إعادة التفعيل يجب ألا يتجاوز 500 حرف' })
  reason?: string;
}

export class ListReviewsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID('4', { message: 'معرّف الملف التجاري يجب أن يكون UUID صالحاً' })
  merchantProfileId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'معرّف المسؤول يجب أن يكون UUID صالحاً' })
  reviewerUserId?: string;

  @IsOptional()
  @IsEnum(MerchantReviewDecision, { message: 'نوع القرار الإداري غير صالح' })
  decision?: MerchantReviewDecision;
}

export class CreateAdminUserDto {
  @IsString({ message: 'البريد الإلكتروني يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'البريد الإلكتروني مطلوب' })
  email!: string;

  @IsOptional()
  @IsString({ message: 'الاسم الشخصي يجب أن يكون نصاً' })
  @MaxLength(120, { message: 'الاسم الشخصي يجب ألا يتجاوز 120 حرفاً' })
  fullName?: string;
}

export class UpdateUserStatusDto {
  @IsEnum(UserStatus, {
    message: 'حالة الحساب يجب أن تكون ACTIVE أو SUSPENDED',
  })
  status!: UserStatus;
}
