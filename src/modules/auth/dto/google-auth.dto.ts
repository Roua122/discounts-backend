import { IsIn, IsNotEmpty, IsString } from 'class-validator';
import {
  PublicRoleCode,
  type PublicRoleCodeValue,
} from '../../../common/constants/roles';

export class GoogleAuthDto {
  @IsString({ message: 'رمز Google ID Token يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'رمز Google ID Token مطلوب' })
  idToken!: string;

  @IsString({ message: 'الدور مطلوب' })
  @IsIn([PublicRoleCode.CONSUMER, PublicRoleCode.MERCHANT], {
    message: 'الدور يجب أن يكون CONSUMER أو MERCHANT فقط',
  })
  role!: PublicRoleCodeValue;
}

export class LinkGoogleDto {
  @IsString({ message: 'رمز Google ID Token يجب أن يكون نصاً' })
  @IsNotEmpty({ message: 'رمز Google ID Token مطلوب' })
  idToken!: string;
}
