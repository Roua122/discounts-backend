import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { UserStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { RoleCodeValue } from '../constants/roles';
import { AppException } from '../errors/app-exception';
import type {
  AuthenticatedUser,
  JwtAccessPayload,
} from '../interfaces/authenticated-user.interface';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();
    const token = this.extractBearerToken(request);

    if (!token) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'MISSING_ACCESS_TOKEN',
        'يجب تسجيل الدخول للوصول إلى هذا المورد',
      );
    }

    let payload: JwtAccessPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtAccessPayload>(token, {
        secret: this.configService.get<string>(
          'JWT_ACCESS_SECRET',
          'discounts_dev_jwt_secret_key_change_in_production_2026',
        ),
      });
    } catch {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_ACCESS_TOKEN',
        'رمز الدخول غير صالح أو منتهي الصلاحية',
      );
    }

    if (!payload.sub || !payload.sid) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_ACCESS_TOKEN',
        'رمز الدخول غير صالح',
      );
    }

    const session = await this.prisma.userSession.findUnique({
      where: { id: payload.sid },
      include: {
        userRole: {
          include: {
            role: true,
            user: {
              include: {
                merchantProfile: {
                  select: { id: true, status: true },
                },
                userRoles: {
                  include: {
                    role: {
                      include: {
                        permissions: {
                          include: { permission: true },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    const now = new Date();
    if (
      !session ||
      session.userId !== payload.sub ||
      session.revokedAt !== null ||
      session.expiresAt <= now
    ) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'SESSION_REVOKED_OR_EXPIRED',
        'انتهت الجلسة أو تم إبطالها، يرجى تسجيل الدخول مجدداً',
      );
    }

    const user = session.userRole.user;
    if (user.status === UserStatus.SUSPENDED) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_SUSPENDED',
        'تم تعليق هذا الحساب ولا يمكنه تنفيذ الوظائف المحمية',
      );
    }

    const roles = user.userRoles.map((ur) => ur.role.code as RoleCodeValue);
    const permissionSet = new Set<string>();
    for (const ur of user.userRoles) {
      for (const rp of ur.role.permissions) {
        permissionSet.add(rp.permission.code);
      }
    }

    request.user = {
      userId: user.id,
      sessionId: session.id,
      email: user.email,
      status: user.status,
      selectedRole: session.userRole.role.code as RoleCodeValue,
      roles,
      permissions: Array.from(permissionSet),
      merchantProfileId: user.merchantProfile?.id ?? null,
      merchantProfileStatus: user.merchantProfile?.status ?? null,
    };

    return true;
  }

  private extractBearerToken(request: Request): string | null {
    const authHeader = request.headers.authorization;
    if (!authHeader || typeof authHeader !== 'string') {
      return null;
    }

    const [scheme, token] = authHeader.split(' ');
    if (scheme?.toLowerCase() !== 'bearer' || !token) {
      return null;
    }
    return token.trim();
  }
}
