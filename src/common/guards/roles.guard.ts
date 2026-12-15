import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import {
  MerchantProfileStatus,
  UserStatus,
} from '../../generated/prisma/client';
import type { RoleCodeValue } from '../constants/roles';
import {
  PERMISSIONS_KEY,
  REQUIRE_APPROVED_MERCHANT_KEY,
  ROLES_KEY,
} from '../decorators/auth.decorators';
import { AppException } from '../errors/app-exception';
import type { AuthenticatedUser } from '../interfaces/authenticated-user.interface';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<RoleCodeValue[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );
    const requireApprovedMerchant = this.reflector.getAllAndOverride<boolean>(
      REQUIRE_APPROVED_MERCHANT_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (
      !requiredRoles?.length &&
      !requiredPermissions?.length &&
      !requireApprovedMerchant
    ) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();
    const user = request.user;

    if (!user) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'UNAUTHORIZED',
        'يجب تسجيل الدخول للوصول إلى هذا المورد',
      );
    }

    if (requiredRoles?.length) {
      const hasRole = requiredRoles.some((role) => user.roles.includes(role));
      if (!hasRole) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN_ROLE',
          'ليس لديك الصلاحية المطلوبة لتنفيذ هذا الإجراء',
        );
      }
    }

    if (requiredPermissions?.length) {
      const hasAllPermissions = requiredPermissions.every((perm) =>
        user.permissions.includes(perm),
      );
      if (!hasAllPermissions) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'FORBIDDEN_PERMISSION',
          'ليس لديك الأذونات الكافية لتنفيذ هذا الإجراء',
        );
      }
    }

    if (requireApprovedMerchant) {
      if (
        user.status !== UserStatus.ACTIVE ||
        user.merchantProfileStatus !== MerchantProfileStatus.APPROVED
      ) {
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'MERCHANT_NOT_APPROVED',
          'تتطلب هذه الوظيفة حساباً نشطاً وملفاً تجارياً معتمداً من الإدارة',
        );
      }
    }

    return true;
  }
}
