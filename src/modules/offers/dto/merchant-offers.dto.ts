import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { OfferCurrency, OfferStatus } from '../../../generated/prisma/client';
import { OFFER_LIMITS } from '../offers.constants';

export class OfferImageInputDto {
  @IsUUID('4', { message: 'معرّف الصورة يجب أن يكون UUID صالحاً' })
  mediaAssetId!: string;

  @IsOptional()
  @IsBoolean({ message: 'حقل الصورة الرئيسية يجب أن يكون قيمة منطقية' })
  isPrimary?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'ترتيب الصورة يجب أن يكون عدداً صحيحاً' })
  @Min(0)
  @Max(10)
  sortOrder?: number;
}

export class CreateOfferDto {
  @IsString({ message: 'عنوان العرض مطلوب' })
  @MinLength(OFFER_LIMITS.TITLE_MIN_LENGTH, {
    message: `عنوان العرض يجب ألا يقل عن ${OFFER_LIMITS.TITLE_MIN_LENGTH} أحرف`,
  })
  @MaxLength(OFFER_LIMITS.TITLE_MAX_LENGTH, {
    message: `عنوان العرض يجب ألا يتجاوز ${OFFER_LIMITS.TITLE_MAX_LENGTH} حرفاً`,
  })
  title!: string;

  @IsString({ message: 'وصف العرض مطلوب' })
  @MinLength(OFFER_LIMITS.DESCRIPTION_MIN_LENGTH, {
    message: `وصف العرض يجب ألا يقل عن ${OFFER_LIMITS.DESCRIPTION_MIN_LENGTH} أحرف`,
  })
  @MaxLength(OFFER_LIMITS.DESCRIPTION_MAX_LENGTH, {
    message: `وصف العرض يجب ألا يتجاوز ${OFFER_LIMITS.DESCRIPTION_MAX_LENGTH} حرفاً`,
  })
  description!: string;

  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'السعر السابق يجب أن يكون رقماً صالحاً بحد أقصى خانتين عشريتين' },
  )
  @Min(0.01, { message: 'السعر السابق يجب أن يكون أكبر من الصفر' })
  originalPrice!: number;

  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'السعر الجديد يجب أن يكون رقماً صالحاً بحد أقصى خانتين عشريتين' },
  )
  @Min(0.01, { message: 'السعر الجديد يجب أن يكون أكبر من الصفر' })
  discountedPrice!: number;

  @IsOptional()
  @IsEnum(OfferCurrency, {
    message: 'العملة المدعومة هي YER أو YER_OLD أو YER_NEW أو SAR أو USD فقط',
  })
  currency?: OfferCurrency;

  @IsOptional()
  @IsString({ message: 'شروط العرض يجب أن تكون نصاً' })
  @MaxLength(OFFER_LIMITS.TERMS_MAX_LENGTH, {
    message: `شروط العرض يجب ألا تتجاوز ${OFFER_LIMITS.TERMS_MAX_LENGTH} حرفاً`,
  })
  terms?: string | null;

  @IsDateString(
    {},
    { message: 'تاريخ بداية العرض يجب أن يكون بصيغة ISO-8601 صالحة' },
  )
  startsAt!: string;

  @IsDateString(
    {},
    { message: 'تاريخ نهاية العرض يجب أن يكون بصيغة ISO-8601 صالحة' },
  )
  endsAt!: string;

  /**
   * Optional overrides — auto-filled from MerchantProfile when omitted (FR-OFF-05 / AMB-05 / OPEN-10).
   */
  @IsOptional()
  @IsUUID('4', { message: 'معرّف التصنيف يجب أن يكون UUID صالحاً' })
  businessCategoryId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'معرّف المحافظة يجب أن يكون UUID صالحاً' })
  governorateId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'معرّف المديرية يجب أن يكون UUID صالحاً' })
  districtId?: string;

  @IsOptional()
  @IsString({ message: 'العنوان التفصيلي يجب أن يكون نصاً' })
  @MinLength(OFFER_LIMITS.ADDRESS_MIN_LENGTH, {
    message: `العنوان التفصيلي يجب ألا يقل عن ${OFFER_LIMITS.ADDRESS_MIN_LENGTH} أحرف`,
  })
  @MaxLength(OFFER_LIMITS.ADDRESS_MAX_LENGTH, {
    message: `العنوان التفصيلي يجب ألا يتجاوز ${OFFER_LIMITS.ADDRESS_MAX_LENGTH} حرفاً`,
  })
  detailedAddress?: string;

  @IsArray({ message: 'صور العرض يجب أن تكون مصفوفة' })
  @ArrayMinSize(OFFER_LIMITS.MIN_IMAGES, {
    message: `يجب إرفاق صورة واحدة على الأقل للعرض`,
  })
  @ArrayMaxSize(OFFER_LIMITS.MAX_IMAGES, {
    message: `الحد الأقصى لصور العرض هو ${OFFER_LIMITS.MAX_IMAGES} صور`,
  })
  @ValidateNested({ each: true })
  @Type(() => OfferImageInputDto)
  images!: OfferImageInputDto[];
}

export class UpdateOfferDto {
  @IsOptional()
  @IsString({ message: 'عنوان العرض يجب أن يكون نصاً' })
  @MinLength(OFFER_LIMITS.TITLE_MIN_LENGTH, {
    message: `عنوان العرض يجب ألا يقل عن ${OFFER_LIMITS.TITLE_MIN_LENGTH} أحرف`,
  })
  @MaxLength(OFFER_LIMITS.TITLE_MAX_LENGTH, {
    message: `عنوان العرض يجب ألا يتجاوز ${OFFER_LIMITS.TITLE_MAX_LENGTH} حرفاً`,
  })
  title?: string;

  @IsOptional()
  @IsString({ message: 'وصف العرض يجب أن يكون نصاً' })
  @MinLength(OFFER_LIMITS.DESCRIPTION_MIN_LENGTH, {
    message: `وصف العرض يجب ألا يقل عن ${OFFER_LIMITS.DESCRIPTION_MIN_LENGTH} أحرف`,
  })
  @MaxLength(OFFER_LIMITS.DESCRIPTION_MAX_LENGTH, {
    message: `وصف العرض يجب ألا يتجاوز ${OFFER_LIMITS.DESCRIPTION_MAX_LENGTH} حرفاً`,
  })
  description?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'السعر السابق يجب أن يكون رقماً صالحاً بحد أقصى خانتين عشريتين' },
  )
  @Min(0.01, { message: 'السعر السابق يجب أن يكون أكبر من الصفر' })
  originalPrice?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'السعر الجديد يجب أن يكون رقماً صالحاً بحد أقصى خانتين عشريتين' },
  )
  @Min(0.01, { message: 'السعر الجديد يجب أن يكون أكبر من الصفر' })
  discountedPrice?: number;

  @IsOptional()
  @IsEnum(OfferCurrency, {
    message: 'العملة المدعومة هي YER أو YER_OLD أو YER_NEW أو SAR أو USD فقط',
  })
  currency?: OfferCurrency;

  @IsOptional()
  @IsString({ message: 'شروط العرض يجب أن تكون نصاً' })
  @MaxLength(OFFER_LIMITS.TERMS_MAX_LENGTH, {
    message: `شروط العرض يجب ألا تتجاوز ${OFFER_LIMITS.TERMS_MAX_LENGTH} حرفاً`,
  })
  terms?: string | null;

  @IsOptional()
  @IsDateString(
    {},
    { message: 'تاريخ بداية العرض يجب أن يكون بصيغة ISO-8601 صالحة' },
  )
  startsAt?: string;

  @IsOptional()
  @IsDateString(
    {},
    { message: 'تاريخ نهاية العرض يجب أن يكون بصيغة ISO-8601 صالحة' },
  )
  endsAt?: string;

  @IsOptional()
  @IsUUID('4', { message: 'معرّف التصنيف يجب أن يكون UUID صالحاً' })
  businessCategoryId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'معرّف المحافظة يجب أن يكون UUID صالحاً' })
  governorateId?: string;

  @IsOptional()
  @IsUUID('4', { message: 'معرّف المديرية يجب أن يكون UUID صالحاً' })
  districtId?: string;

  @IsOptional()
  @IsString({ message: 'العنوان التفصيلي يجب أن يكون نصاً' })
  @MinLength(OFFER_LIMITS.ADDRESS_MIN_LENGTH, {
    message: `العنوان التفصيلي يجب ألا يقل عن ${OFFER_LIMITS.ADDRESS_MIN_LENGTH} أحرف`,
  })
  @MaxLength(OFFER_LIMITS.ADDRESS_MAX_LENGTH, {
    message: `العنوان التفصيلي يجب ألا يتجاوز ${OFFER_LIMITS.ADDRESS_MAX_LENGTH} حرفاً`,
  })
  detailedAddress?: string;

  @IsOptional()
  @IsArray({ message: 'صور العرض يجب أن تكون مصفوفة' })
  @ArrayMinSize(OFFER_LIMITS.MIN_IMAGES, {
    message: `يجب إرفاق صورة واحدة على الأقل للعرض`,
  })
  @ArrayMaxSize(OFFER_LIMITS.MAX_IMAGES, {
    message: `الحد الأقصى لصور العرض هو ${OFFER_LIMITS.MAX_IMAGES} صور`,
  })
  @ValidateNested({ each: true })
  @Type(() => OfferImageInputDto)
  images?: OfferImageInputDto[];
}

export class StopOfferDto {
  @IsOptional()
  @IsString({ message: 'سبب الإيقاف يجب أن يكون نصاً' })
  @MaxLength(OFFER_LIMITS.REASON_MAX_LENGTH, {
    message: `سبب الإيقاف يجب ألا يتجاوز ${OFFER_LIMITS.REASON_MAX_LENGTH} حرفاً`,
  })
  reason?: string;
}

export class ListMerchantOffersQueryDto {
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
