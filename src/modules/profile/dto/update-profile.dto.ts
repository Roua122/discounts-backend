import { IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';

export class UpdateProfileDto {
  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsString({ message: 'الاسم الشخصي يجب أن يكون نصاً' })
  @MaxLength(120, { message: 'الاسم الشخصي يجب ألا يتجاوز 120 حرفاً' })
  fullName?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsUUID('4', { message: 'معرّف الصورة الشخصية يجب أن يكون UUID صالحاً' })
  avatarAssetId?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsUUID('4', { message: 'معرّف المحافظة يجب أن يكون UUID صالحاً' })
  governorateId?: string | null;

  @IsOptional()
  @ValidateIf((_obj, value) => value !== null)
  @IsUUID('4', { message: 'معرّف المديرية يجب أن يكون UUID صالحاً' })
  districtId?: string | null;
}
