import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import type { Request } from 'express';
import type { RoleCodeValue } from '../constants/roles';
import type { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

export const ROLES_KEY = 'auth:roles';
export const PERMISSIONS_KEY = 'auth:permissions';
export const REQUIRE_APPROVED_MERCHANT_KEY = 'auth:require_approved_merchant';

export const Roles = (...roles: RoleCodeValue[]) =>
  SetMetadata(ROLES_KEY, roles);

export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export const RequireApprovedMerchant = () =>
  SetMetadata(REQUIRE_APPROVED_MERCHANT_KEY, true);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedUser => {
    const request = ctx
      .switchToHttp()
      .getRequest<Request & { user: AuthenticatedUser }>();
    return request.user;
  },
);
