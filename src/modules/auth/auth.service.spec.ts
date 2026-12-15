import { HttpStatus } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import {
  AuthProvider,
  MerchantProfileStatus,
  UserStatus,
} from '../../generated/prisma/client';
import { RoleCode } from '../../common/constants/roles';
import { AppException } from '../../common/errors/app-exception';
import { MailService } from '../../common/mail/mail.service';
import { PrismaService } from '../../prisma/prisma.service';
import { AuthService } from './auth.service';
import { GoogleTokenVerifierService } from './google-token-verifier.service';

describe('AuthService (FEAT-001 AC-01..06, AC-15)', () => {
  let service: AuthService;
  let prismaMock: {
    role: { findUnique: jest.Mock };
    user: { findUnique: jest.Mock };
    authChallenge: { create: jest.Mock };
    authIdentity: { findUnique: jest.Mock; create: jest.Mock };
    $transaction: jest.Mock;
  };
  let txMock: {
    authChallenge: { updateMany: jest.Mock; findUnique: jest.Mock };
    user: { findUnique: jest.Mock; create: jest.Mock; update: jest.Mock };
    authIdentity: {
      findUnique: jest.Mock;
      upsert: jest.Mock;
      create: jest.Mock;
    };
    userSession: { create: jest.Mock; updateMany: jest.Mock };
    refreshToken: {
      findUnique: jest.Mock;
      create: jest.Mock;
      updateMany: jest.Mock;
      update: jest.Mock;
    };
  };
  let jwtServiceMock: { signAsync: jest.Mock };
  let mailServiceMock: { sendMagicLink: jest.Mock };
  let googleVerifierMock: { verifyIdToken: jest.Mock };
  let configService: ConfigService;

  beforeEach(() => {
    txMock = {
      authChallenge: {
        updateMany: jest.fn(),
        findUnique: jest.fn(),
      },
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      authIdentity: {
        findUnique: jest.fn(),
        upsert: jest.fn(),
        create: jest.fn(),
      },
      userSession: {
        create: jest.fn().mockResolvedValue({ id: 'session-1' }),
        updateMany: jest.fn(),
      },
      refreshToken: {
        findUnique: jest.fn(),
        create: jest.fn().mockResolvedValue({ id: 'rt-new' }),
        updateMany: jest.fn(),
        update: jest.fn(),
      },
    };

    prismaMock = {
      role: { findUnique: jest.fn() },
      user: { findUnique: jest.fn() },
      authChallenge: { create: jest.fn() },
      authIdentity: { findUnique: jest.fn(), create: jest.fn() },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn(txMock),
      ),
    };

    jwtServiceMock = {
      signAsync: jest.fn().mockResolvedValue('signed-jwt-token'),
    };

    mailServiceMock = {
      sendMagicLink: jest.fn().mockResolvedValue(undefined),
    };

    googleVerifierMock = {
      verifyIdToken: jest.fn(),
    };

    const configMap: Record<string, string> = {
      NODE_ENV: 'development',
      EXPOSE_DEV_AUTH_TOKEN: 'true',
      JWT_ACCESS_SECRET: 'test-secret',
      JWT_ACCESS_TTL_SECONDS: '900',
      AUTH_CHALLENGE_TTL_MINUTES: '15',
      SESSION_TTL_DAYS: '30',
      REFRESH_TOKEN_TTL_DAYS: '30',
    };
    configService = {
      get: jest.fn(
        (key: string, defaultValue?: string) => configMap[key] ?? defaultValue,
      ),
    } as unknown as ConfigService;

    service = new AuthService(
      prismaMock as unknown as PrismaService,
      jwtServiceMock as unknown as JwtService,
      configService,
      mailServiceMock as unknown as MailService,
      googleVerifierMock as unknown as GoogleTokenVerifierService,
    );
  });

  it('AC-01: creates a new CONSUMER account on email verification and sets COMPLETE_PERSONAL_PROFILE', async () => {
    txMock.authChallenge.updateMany.mockResolvedValue({ count: 1 });
    txMock.authChallenge.findUnique.mockResolvedValue({
      id: 'ch-1',
      emailNormalized: 'ali@example.com',
      requestedRoleId: 'role-consumer',
      requestedRole: { id: 'role-consumer', code: RoleCode.CONSUMER },
    });
    txMock.user.findUnique.mockResolvedValue(null);
    txMock.user.create.mockResolvedValue({
      id: 'user-1',
      email: 'ali@example.com',
      status: UserStatus.ACTIVE,
      profile: { fullName: null, avatarAssetId: null },
      userRoles: [{ role: { code: RoleCode.CONSUMER } }],
      merchantProfile: null,
    });

    const res = await service.verifyEmailAuth({
      token: 'valid-magic-link-token-123456',
    });

    expect(res.isNewUser).toBe(true);
    expect(res.nextStep).toBe('COMPLETE_PERSONAL_PROFILE');
    expect(res.user.selectedRole).toBe(RoleCode.CONSUMER);
    expect(res.tokens.accessToken).toBe('signed-jwt-token');
  });

  it('AC-01 (Merchant): directs a new MERCHANT to mandatory SETUP_MERCHANT_PROFILE', async () => {
    txMock.authChallenge.updateMany.mockResolvedValue({ count: 1 });
    txMock.authChallenge.findUnique.mockResolvedValue({
      id: 'ch-2',
      emailNormalized: 'shop@example.com',
      requestedRoleId: 'role-merchant',
      requestedRole: { id: 'role-merchant', code: RoleCode.MERCHANT },
    });
    txMock.user.findUnique.mockResolvedValue(null);
    txMock.user.create.mockResolvedValue({
      id: 'user-2',
      email: 'shop@example.com',
      status: UserStatus.ACTIVE,
      profile: { fullName: null, avatarAssetId: null },
      userRoles: [{ role: { code: RoleCode.MERCHANT } }],
      merchantProfile: null,
    });

    const res = await service.verifyEmailAuth({
      token: 'valid-merchant-token-123456',
    });

    expect(res.isNewUser).toBe(true);
    expect(res.nextStep).toBe('SETUP_MERCHANT_PROFILE');
  });

  it('AC-05: rejects existing user login when selected role does not match saved role', async () => {
    txMock.authChallenge.updateMany.mockResolvedValue({ count: 1 });
    txMock.authChallenge.findUnique.mockResolvedValue({
      id: 'ch-3',
      emailNormalized: 'ali@example.com',
      requestedRoleId: 'role-merchant',
      requestedRole: { id: 'role-merchant', code: RoleCode.MERCHANT },
    });
    txMock.user.findUnique.mockResolvedValue({
      id: 'user-1',
      email: 'ali@example.com',
      status: UserStatus.ACTIVE,
      emailVerifiedAt: new Date(),
      profile: { fullName: 'Ali', avatarAssetId: null },
      userRoles: [{ role: { code: RoleCode.CONSUMER } }],
      merchantProfile: null,
    });

    await expect(
      service.verifyEmailAuth({ token: 'valid-token-wrong-role-123456' }),
    ).rejects.toMatchObject({
      code: 'ROLE_MISMATCH',
    });
    expect(txMock.userSession.create).not.toHaveBeenCalled();
  });

  it('AC-06: rejects invalid, expired, or already-used verification token', async () => {
    txMock.authChallenge.updateMany.mockResolvedValue({ count: 0 });

    await expect(
      service.verifyEmailAuth({ token: 'expired-or-used-token-123456' }),
    ).rejects.toMatchObject({
      code: 'INVALID_OR_EXPIRED_TOKEN',
    });
  });

  it('FR-AUTH-09: refuses to auto-link Google identity to existing email account without ownership proof', async () => {
    googleVerifierMock.verifyIdToken.mockResolvedValue({
      subject: 'google-sub-999',
      email: 'ali@example.com',
      emailVerified: true,
      fullName: 'Ali',
    });
    prismaMock.role.findUnique.mockResolvedValue({
      id: 'role-consumer',
      code: RoleCode.CONSUMER,
    });
    txMock.authIdentity.findUnique.mockResolvedValue(null);
    txMock.user.findUnique.mockResolvedValue({ id: 'existing-user-id' });

    await expect(
      service.authenticateWithGoogle({
        idToken: 'valid-google-id-token',
        role: RoleCode.CONSUMER,
      }),
    ).rejects.toMatchObject({
      code: 'ACCOUNT_LINK_REQUIRED',
    });
    expect(txMock.user.create).not.toHaveBeenCalled();
  });

  it('AC-02: creates new account via Google when no conflicting email exists', async () => {
    googleVerifierMock.verifyIdToken.mockResolvedValue({
      subject: 'google-sub-123',
      email: 'newgoogle@example.com',
      emailVerified: true,
      fullName: 'Sara Ahmed',
    });
    prismaMock.role.findUnique.mockResolvedValue({
      id: 'role-consumer',
      code: RoleCode.CONSUMER,
    });
    txMock.authIdentity.findUnique.mockResolvedValue(null);
    txMock.user.findUnique.mockResolvedValue(null);
    txMock.user.create.mockResolvedValue({
      id: 'user-g-1',
      email: 'newgoogle@example.com',
      status: UserStatus.ACTIVE,
      profile: { fullName: 'Sara Ahmed', avatarAssetId: null },
      userRoles: [{ role: { code: RoleCode.CONSUMER } }],
      merchantProfile: null,
    });

    const res = await service.authenticateWithGoogle({
      idToken: 'valid-google-id-token',
      role: RoleCode.CONSUMER,
    });

    expect(res.isNewUser).toBe(true);
    expect(res.user.email).toBe('newgoogle@example.com');
    expect(res.tokens.accessToken).toBe('signed-jwt-token');
  });

  it('NFR-05: revokes session when a consumed refresh token is reused', async () => {
    txMock.refreshToken.findUnique.mockResolvedValue({
      id: 'rt-old',
      sessionId: 'session-compromised',
      consumedAt: new Date(Date.now() - 10_000),
      expiresAt: new Date(Date.now() + 60_000),
      session: {
        revokedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
        userRole: {
          role: { code: RoleCode.CONSUMER },
          user: { id: 'user-1', status: UserStatus.ACTIVE },
        },
      },
    });

    await expect(
      service.refreshTokens({ refreshToken: 'replayed-refresh-token-123456' }),
    ).rejects.toMatchObject({
      code: 'REFRESH_TOKEN_REUSED',
    });
    expect(txMock.userSession.updateMany).toHaveBeenCalled();
  });

  it('AC-15: handles P2002 race condition during concurrent signup without duplicating user', async () => {
    txMock.authChallenge.updateMany.mockResolvedValue({ count: 1 });
    txMock.authChallenge.findUnique.mockResolvedValue({
      id: 'ch-race',
      emailNormalized: 'race@example.com',
      requestedRoleId: 'role-consumer',
      requestedRole: { id: 'role-consumer', code: RoleCode.CONSUMER },
    });
    txMock.user.findUnique.mockResolvedValueOnce(null).mockResolvedValueOnce({
      id: 'user-race-1',
      email: 'race@example.com',
      status: UserStatus.ACTIVE,
      profile: { fullName: null, avatarAssetId: null },
      userRoles: [{ role: { code: RoleCode.CONSUMER } }],
      merchantProfile: { id: 'mp-1', status: MerchantProfileStatus.APPROVED },
    });
    txMock.user.create.mockRejectedValue({ code: 'P2002' });

    const res = await service.verifyEmailAuth({
      token: 'concurrent-token-123456',
    });

    expect(res.isNewUser).toBe(false);
    expect(res.user.id).toBe('user-race-1');
  });

  it('rejects malformed email on requestEmailAuth', async () => {
    await expect(
      service.requestEmailAuth({
        email: 'not-an-email',
        role: RoleCode.CONSUMER,
      }),
    ).rejects.toBeInstanceOf(AppException);

    try {
      await service.requestEmailAuth({
        email: 'not-an-email',
        role: RoleCode.CONSUMER,
      });
    } catch (err) {
      expect((err as AppException).getStatus()).toBe(HttpStatus.BAD_REQUEST);
      expect((err as AppException).code).toBe('INVALID_EMAIL');
    }

    expect(AuthProvider.EMAIL).toBe('EMAIL');
  });
});
