import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class RefreshTokenDto {
  @IsString({ message: 'رمز التحديث مطلوب' })
  @IsNotEmpty({ message: 'رمز التحديث مطلوب' })
  @MinLength(16, { message: 'صيغة رمز التحديث غير صالحة' })
  refreshToken!: string;
}
