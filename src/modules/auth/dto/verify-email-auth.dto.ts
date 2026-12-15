import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class VerifyEmailAuthDto {
  @IsString({ message: 'رمز التحقق يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'رمز التحقق مطلوب' })
  @MinLength(16, { message: 'صيغة رمز التحقق غير صالحة' })
  token!: string;
}
