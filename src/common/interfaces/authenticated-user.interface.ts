import type {
  MerchantProfileStatus,
  UserStatus,
} from '../../generated/prisma/client';
import type { RoleCodeValue } from '../constants/roles';

export interface AuthenticatedUser {
  userId: string;
  sessionId: string;
  email: string;
  status: UserStatus;
  selectedRole: RoleCodeValue;
  roles: RoleCodeValue[];
  permissions: string[];
  merchantProfileId: string | null;
  merchantProfileStatus: MerchantProfileStatus | null;
}

export interface JwtAccessPayload {
  sub: string;
  sid: string;
  role: RoleCodeValue;
  iat?: number;
  exp?: number;
}
