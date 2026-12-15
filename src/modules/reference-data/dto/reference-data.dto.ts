import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

export class CreateCategoryDto {
  @IsString({ message: 'اسم التصنيف يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'اسم التصنيف مطلوب' })
  @MaxLength(120, { message: 'اسم التصنيف طويل جداً' })
  nameAr!: string;
}

export class UpdateCategoryDto {
  @IsOptional()
  @IsString({ message: 'اسم التصنيف يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'اسم التصنيف لا يمكن أن يكون فارغاً' })
  @MaxLength(120, { message: 'اسم التصنيف طويل جداً' })
  nameAr?: string;

  @IsOptional()
  @IsBoolean({ message: 'حالة التفعيل يجب أن تكون قيمة منطقية' })
  isActive?: boolean;
}

export class CreateGovernorateDto {
  @IsString({ message: 'اسم المحافظة يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'اسم المحافظة مطلوب' })
  @MaxLength(120, { message: 'اسم المحافظة طويل جداً' })
  nameAr!: string;
}

export class UpdateGovernorateDto {
  @IsOptional()
  @IsString({ message: 'اسم المحافظة يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'اسم المحافظة لا يمكن أن يكون فارغاً' })
  @MaxLength(120, { message: 'اسم المحافظة طويل جداً' })
  nameAr?: string;

  @IsOptional()
  @IsBoolean({ message: 'حالة التفعيل يجب أن تكون قيمة منطقية' })
  isActive?: boolean;
}

export class CreateDistrictDto {
  @IsUUID('4', { message: 'معرّف المحافظة يجب أن يكون UUID صالحاً' })
  governorateId!: string;

  @IsString({ message: 'اسم المديرية يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'اسم المديرية مطلوب' })
  @MaxLength(120, { message: 'اسم المديرية طويل جداً' })
  nameAr!: string;
}

export class UpdateDistrictDto {
  @IsOptional()
  @IsString({ message: 'اسم المديرية يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'اسم المديرية لا يمكن أن يكون فارغاً' })
  @MaxLength(120, { message: 'اسم المديرية طويل جداً' })
  nameAr?: string;

  @IsOptional()
  @IsBoolean({ message: 'حالة التفعيل يجب أن تكون قيمة منطقية' })
  isActive?: boolean;
}
