import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  MerchantProfileStatus,
  UserStatus,
} from '../../generated/prisma/client';
import { RoleCode } from '../constants/roles';
import {
  PERMISSIONS_KEY,
  REQUIRE_APPROVED_MERCHANT_KEY,
  ROLES_KEY,
} from '../decorators/auth.decorators';
import type { AuthenticatedUser } from '../interfaces/authenticated-user.interface';
import { RolesGuard } from './roles.guard';

describe('RolesGuard (AC-09, AC-14, UC-11)', () => {
  const createContext = (user: AuthenticatedUser): ExecutionContext =>
    ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as unknown as ExecutionContext;

  it('AC-14: blocks non-admin user from admin-only endpoints', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === ROLES_KEY ? [RoleCode.ADMIN] : undefined,
      ),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);
    const consumerUser: AuthenticatedUser = {
      userId: 'u-1',
      sessionId: 's-1',
      email: 'consumer@example.com',
      status: UserStatus.ACTIVE,
      selectedRole: RoleCode.CONSUMER,
      roles: [RoleCode.CONSUMER],
      permissions: ['profile.read'],
      merchantProfileId: null,
      merchantProfileStatus: null,
    };

    expect(() => guard.canActivate(createContext(consumerUser))).toThrow();
  });

  it('AC-09 / UC-11: blocks PENDING merchant from commercial endpoints requiring APPROVED profile', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) =>
        key === REQUIRE_APPROVED_MERCHANT_KEY ? true : undefined,
      ),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);
    const pendingMerchant: AuthenticatedUser = {
      userId: 'u-2',
      sessionId: 's-2',
      email: 'merchant@example.com',
      status: UserStatus.ACTIVE,
      selectedRole: RoleCode.MERCHANT,
      roles: [RoleCode.MERCHANT],
      permissions: ['profile.read', 'merchant.offers.manage'],
      merchantProfileId: 'mp-1',
      merchantProfileStatus: MerchantProfileStatus.PENDING,
    };

    expect(() => guard.canActivate(createContext(pendingMerchant))).toThrow();
  });

  it('UC-11: allows ACTIVE merchant with APPROVED profile to access commercial endpoints', () => {
    const reflector = {
      getAllAndOverride: jest.fn((key: string) => {
        if (key === REQUIRE_APPROVED_MERCHANT_KEY) return true;
        if (key === PERMISSIONS_KEY) return ['merchant.offers.manage'];
        return undefined;
      }),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);
    const approvedMerchant: AuthenticatedUser = {
      userId: 'u-3',
      sessionId: 's-3',
      email: 'approved@example.com',
      status: UserStatus.ACTIVE,
      selectedRole: RoleCode.MERCHANT,
      roles: [RoleCode.MERCHANT],
      permissions: ['profile.read', 'merchant.offers.manage'],
      merchantProfileId: 'mp-2',
      merchantProfileStatus: MerchantProfileStatus.APPROVED,
    };

    expect(guard.canActivate(createContext(approvedMerchant))).toBe(true);
  });
});
