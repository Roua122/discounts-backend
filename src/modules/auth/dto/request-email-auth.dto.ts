import { IsIn, IsNotEmpty, IsString } from 'class-validator';
import {
  PublicRoleCode,
  type PublicRoleCodeValue,
} from '../../../common/constants/roles';

export class RequestEmailAuthDto {
  @IsString({ message: 'البريد الإلكتروني يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'البريد الإلكتروني مطلوب' })
  email!: string;

  @IsString({ message: 'الدور مطلوب' })
  @IsIn([PublicRoleCode.CONSUMER, PublicRoleCode.MERCHANT], {
    message: 'الدور يجب أن يكون CONSUMER أو MERCHANT فقط',
  })
  role!: PublicRoleCodeValue;
}

export class RequestAdminEmailAuthDto {
  @IsString({ message: 'البريد الإلكتروني يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'البريد الإلكتروني مطلوب' })
  email!: string;
}
