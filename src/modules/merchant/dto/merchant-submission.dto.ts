import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

const PHONE_REGEX = /^\+?[0-9]{7,15}$/;

export class SaveMerchantDraftDto {
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString({ message: 'اسم النشاط يجب أن يكون نصاً' })
  @MaxLength(150, { message: 'اسم النشاط يجب ألا يتجاوز 150 حرفاً' })
  businessName?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUUID('4', { message: 'معرّف التصنيف يجب أن يكون UUID صالحاً' })
  businessCategoryId?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUUID('4', { message: 'معرّف المحافظة يجب أن يكون UUID صالحاً' })
  governorateId?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUUID('4', { message: 'معرّف المديرية يجب أن يكون UUID صالحاً' })
  districtId?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString({ message: 'العنوان التفصيلي يجب أن يكون نصاً' })
  @MaxLength(300, { message: 'العنوان التفصيلي يجب ألا يتجاوز 300 حرف' })
  detailedAddress?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString({ message: 'رقم التواصل يجب أن يكون نصاً' })
  @Matches(PHONE_REGEX, {
    message: 'صيغة رقم التواصل غير صالحة (7 إلى 15 رقماً، يمكن أن يبدأ بـ +)',
  })
  contactPhone?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString({ message: 'رقم الواتساب يجب أن يكون نصاً' })
  @Matches(PHONE_REGEX, {
    message: 'صيغة رقم الواتساب غير صالحة (7 إلى 15 رقماً، يمكن أن يبدأ بـ +)',
  })
  whatsappPhone?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUUID('4', { message: 'معرّف صورة النشاط يجب أن يكون UUID صالحاً' })
  businessImageAssetId?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUrl(
    { require_protocol: true, protocols: ['http', 'https'] },
    {
      message:
        'رابط الموقع يجب أن يكون رابطاً صالحاً يبدأ بـ http:// أو https://',
    },
  )
  @MaxLength(500, { message: 'رابط الموقع طويل جداً' })
  websiteUrl?: string | null;
}

export class SubmitMerchantSubmissionDto {
  @IsString({ message: 'اسم النشاط يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'اسم النشاط إجباري' })
  @MaxLength(150, { message: 'اسم النشاط يجب ألا يتجاوز 150 حرفاً' })
  businessName!: string;

  @IsUUID('4', { message: 'تصنيف النشاط إجباري ويجب أن يكون UUID صالحاً' })
  businessCategoryId!: string;

  @IsUUID('4', { message: 'المحافظة إجبارية ويجب أن تكون UUID صالحاً' })
  governorateId!: string;

  @IsUUID('4', { message: 'المديرية إجبارية ويجب أن تكون UUID صالحاً' })
  districtId!: string;

  @IsString({ message: 'العنوان التفصيلي يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'العنوان التفصيلي إجباري' })
  @MaxLength(300, { message: 'العنوان التفصيلي يجب ألا يتجاوز 300 حرف' })
  detailedAddress!: string;

  @IsString({ message: 'رقم التواصل يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'رقم التواصل إجباري' })
  @Matches(PHONE_REGEX, {
    message: 'صيغة رقم التواصل غير صالحة (7 إلى 15 رقماً، يمكن أن يبدأ بـ +)',
  })
  contactPhone!: string;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsString({ message: 'رقم الواتساب يجب أن يكون نصاً' })
  @Matches(PHONE_REGEX, {
    message: 'صيغة رقم الواتساب غير صالحة (7 إلى 15 رقماً، يمكن أن يبدأ بـ +)',
  })
  whatsappPhone?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUUID('4', { message: 'معرّف صورة النشاط يجب أن يكون UUID صالحاً' })
  businessImageAssetId?: string | null;

  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUrl(
    { require_protocol: true, protocols: ['http', 'https'] },
    {
      message:
        'رابط الموقع يجب أن يكون رابطاً صالحاً يبدأ بـ http:// أو https://',
    },
  )
  @MaxLength(500, { message: 'رابط الموقع طويل جداً' })
  websiteUrl?: string | null;
}
