import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import {
  AuthChallengePurpose,
  AuthProvider,
  MerchantProfileStatus,
  UserStatus,
} from '../../generated/prisma/client';
import { RoleCode, type RoleCodeValue } from '../../common/constants/roles';
import { generateOpaqueToken, hashToken } from '../../common/crypto/token-hash';
import { normalizeEmail } from '../../common/email/email-normalizer';
import { isValidEmail } from '../../common/email/email-validator';
import { AppException } from '../../common/errors/app-exception';
import type {
  AuthenticatedUser,
  JwtAccessPayload,
} from '../../common/interfaces/authenticated-user.interface';
import { MailService } from '../../common/mail/mail.service';
import { PrismaService } from '../../prisma/prisma.service';
import { GoogleAuthDto, LinkGoogleDto } from './dto/google-auth.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import {
  RequestAdminEmailAuthDto,
  RequestEmailAuthDto,
} from './dto/request-email-auth.dto';
import { VerifyEmailAuthDto } from './dto/verify-email-auth.dto';
import { GoogleTokenVerifierService } from './google-token-verifier.service';

export type AuthNextStep =
  | 'COMPLETE_PERSONAL_PROFILE'
  | 'SETUP_MERCHANT_PROFILE'
  | 'ADMIN_DASHBOARD'
  | 'HOME';

export interface SessionTokensResult {
  accessToken: string;
  refreshToken: string;
  tokenType: 'Bearer';
  expiresInSeconds: number;
  sessionId: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly mailService: MailService,
    private readonly googleTokenVerifier: GoogleTokenVerifierService,
  ) {}

  async requestEmailAuth(dto: RequestEmailAuthDto) {
    const emailNormalized = this.normalizeAndValidateEmail(dto.email);
    const role = await this.getRoleByCodeOrThrow(dto.role);

    const existingUser = await this.prisma.user.findUnique({
      where: { emailNormalized },
      select: { id: true },
    });

    const purpose = existingUser
      ? AuthChallengePurpose.LOGIN
      : AuthChallengePurpose.SIGN_UP;

    return this.createAndSendEmailChallenge({
      emailNormalized,
      roleId: role.id,
      roleCode: role.code as RoleCodeValue,
      roleLabelAr: role.name,
      purpose,
      userId: existingUser?.id ?? null,
    });
  }

  async requestAdminEmailAuth(dto: RequestAdminEmailAuthDto) {
    const emailNormalized = this.normalizeAndValidateEmail(dto.email);
    const adminRole = await this.getRoleByCodeOrThrow(RoleCode.ADMIN);

    const existingAdmin = await this.prisma.user.findUnique({
      where: { emailNormalized },
      include: {
        userRoles: {
          where: { roleId: adminRole.id },
        },
      },
    });

    const ttlMinutes = this.getChallengeTtlMinutes();

    // Prevent email enumeration & strictly enforce FR-ADM-04 / BR-14
    if (
      !existingAdmin ||
      existingAdmin.status !== UserStatus.ACTIVE ||
      existingAdmin.userRoles.length === 0
    ) {
      return {
        message: 'إذا كان البريد مخولاً كمسؤول فستصلك رسالة التحقق قريباً',
        expiresInMinutes: ttlMinutes,
      };
    }

    return this.createAndSendEmailChallenge({
      emailNormalized,
      roleId: adminRole.id,
      roleCode: RoleCode.ADMIN,
      roleLabelAr: adminRole.name,
      purpose: AuthChallengePurpose.LOGIN,
      userId: existingAdmin.id,
    });
  }

  async verifyEmailAuth(dto: VerifyEmailAuthDto) {
    const tokenHash = hashToken(dto.token.trim());
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      // Atomic single-use claim (NFR-02)
      const claimed = await tx.authChallenge.updateMany({
        where: {
          tokenHash,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });

      if (claimed.count === 0) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'INVALID_OR_EXPIRED_TOKEN',
          'رابط التحقق غير صالح أو منتهي الصلاحية أو تم استخدامه مسبقاً',
        );
      }

      const challenge = await tx.authChallenge.findUnique({
        where: { tokenHash },
        include: { requestedRole: true },
      });

      if (!challenge) {
        throw new AppException(
          HttpStatus.BAD_REQUEST,
          'INVALID_OR_EXPIRED_TOKEN',
          'رابط التحقق غير صالح',
        );
      }

      const requestedRoleCode = challenge.requestedRole.code as RoleCodeValue;

      let user = await tx.user.findUnique({
        where: { emailNormalized: challenge.emailNormalized },
        include: {
          profile: true,
          userRoles: { include: { role: true } },
          merchantProfile: true,
        },
      });

      let isNewUser = false;

      if (user) {
        this.assertActiveAndRoleMatched(
          user.status,
          user.userRoles.map((ur) => ur.role.code as RoleCodeValue),
          requestedRoleCode,
        );

        // Update emailVerifiedAt if not set and ensure EMAIL identity exists
        if (!user.emailVerifiedAt) {
          await tx.user.update({
            where: { id: user.id },
            data: { emailVerifiedAt: now },
          });
        }

        await tx.authIdentity.upsert({
          where: {
            provider_providerSubject: {
              provider: AuthProvider.EMAIL,
              providerSubject: challenge.emailNormalized,
            },
          },
          update: {},
          create: {
            userId: user.id,
            provider: AuthProvider.EMAIL,
            providerSubject: challenge.emailNormalized,
          },
        });
      } else {
        if (requestedRoleCode === RoleCode.ADMIN) {
          throw new AppException(
            HttpStatus.FORBIDDEN,
            'FORBIDDEN_ROLE',
            'لا يمكن إنشاء حساب إداري من خلال التسجيل العام',
          );
        }

        try {
          user = await tx.user.create({
            data: {
              email: challenge.emailNormalized,
              emailNormalized: challenge.emailNormalized,
              status: UserStatus.ACTIVE,
              emailVerifiedAt: now,
              profile: { create: {} },
              identities: {
                create: {
                  provider: AuthProvider.EMAIL,
                  providerSubject: challenge.emailNormalized,
                },
              },
              userRoles: {
                create: { roleId: challenge.requestedRoleId },
              },
            },
            include: {
              profile: true,
              userRoles: { include: { role: true } },
              merchantProfile: true,
            },
          });
          isNewUser = true;
        } catch (error: unknown) {
          if (!this.isUniqueConstraintError(error)) {
            throw error;
          }
          // Concurrency fallback (FR-AUTH-13 / AC-15)
          user = await tx.user.findUnique({
            where: { emailNormalized: challenge.emailNormalized },
            include: {
              profile: true,
              userRoles: { include: { role: true } },
              merchantProfile: true,
            },
          });
          if (!user) throw error;

          this.assertActiveAndRoleMatched(
            user.status,
            user.userRoles.map((ur) => ur.role.code as RoleCodeValue),
            requestedRoleCode,
          );
        }
      }

      const tokens = await this.issueSessionTokensTx(
        tx,
        user.id,
        challenge.requestedRoleId,
        requestedRoleCode,
      );

      return {
        isNewUser,
        selectedRole: requestedRoleCode,
        user,
        tokens,
      };
    });

    return this.buildAuthPayload(
      result.user,
      result.selectedRole,
      result.isNewUser,
      result.tokens,
    );
  }

  async authenticateWithGoogle(dto: GoogleAuthDto) {
    const googleIdentity = await this.googleTokenVerifier.verifyIdToken(
      dto.idToken,
    );
    const emailNormalized = this.normalizeAndValidateEmail(
      googleIdentity.email,
    );
    const role = await this.getRoleByCodeOrThrow(dto.role);
    const requestedRoleCode = role.code as RoleCodeValue;
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const existingIdentity = await tx.authIdentity.findUnique({
        where: {
          provider_providerSubject: {
            provider: AuthProvider.GOOGLE,
            providerSubject: googleIdentity.subject,
          },
        },
        include: {
          user: {
            include: {
              profile: true,
              userRoles: { include: { role: true } },
              merchantProfile: true,
            },
          },
        },
      });

      if (existingIdentity) {
        const user = existingIdentity.user;
        this.assertActiveAndRoleMatched(
          user.status,
          user.userRoles.map((ur) => ur.role.code as RoleCodeValue),
          requestedRoleCode,
        );

        const tokens = await this.issueSessionTokensTx(
          tx,
          user.id,
          role.id,
          requestedRoleCode,
        );

        return {
          isNewUser: false,
          selectedRole: requestedRoleCode,
          user,
          tokens,
        };
      }

      // FR-AUTH-09 / AMB-05: Never auto-link Google to an existing email account without ownership proof
      const existingEmailUser = await tx.user.findUnique({
        where: { emailNormalized },
        select: { id: true },
      });

      if (existingEmailUser) {
        throw new AppException(
          HttpStatus.CONFLICT,
          'ACCOUNT_LINK_REQUIRED',
          'يوجد حساب قائم مسجل بهذا البريد الإلكتروني؛ يرجى الدخول بالبريد أولاً ثم ربط حساب Google بعد إثبات الملكية',
        );
      }

      let user;
      let isNewUser = false;

      try {
        user = await tx.user.create({
          data: {
            email: emailNormalized,
            emailNormalized,
            status: UserStatus.ACTIVE,
            emailVerifiedAt: now,
            profile: {
              create: {
                fullName: googleIdentity.fullName?.trim() || null,
              },
            },
            identities: {
              create: {
                provider: AuthProvider.GOOGLE,
                providerSubject: googleIdentity.subject,
              },
            },
            userRoles: {
              create: { roleId: role.id },
            },
          },
          include: {
            profile: true,
            userRoles: { include: { role: true } },
            merchantProfile: true,
          },
        });
        isNewUser = true;
      } catch (error: unknown) {
        if (!this.isUniqueConstraintError(error)) {
          throw error;
        }
        // Concurrency fallback (AC-15): check if concurrent Google signup created this identity
        const retryIdentity = await tx.authIdentity.findUnique({
          where: {
            provider_providerSubject: {
              provider: AuthProvider.GOOGLE,
              providerSubject: googleIdentity.subject,
            },
          },
          include: {
            user: {
              include: {
                profile: true,
                userRoles: { include: { role: true } },
                merchantProfile: true,
              },
            },
          },
        });

        if (!retryIdentity) {
          throw new AppException(
            HttpStatus.CONFLICT,
            'ACCOUNT_LINK_REQUIRED',
            'يوجد حساب قائم مسجل بهذا البريد الإلكتروني؛ يرجى إثبات الملكية قبل الربط',
          );
        }

        user = retryIdentity.user;
        this.assertActiveAndRoleMatched(
          user.status,
          user.userRoles.map((ur) => ur.role.code as RoleCodeValue),
          requestedRoleCode,
        );
      }

      const tokens = await this.issueSessionTokensTx(
        tx,
        user.id,
        role.id,
        requestedRoleCode,
      );

      return {
        isNewUser,
        selectedRole: requestedRoleCode,
        user,
        tokens,
      };
    });

    return this.buildAuthPayload(
      result.user,
      result.selectedRole,
      result.isNewUser,
      result.tokens,
    );
  }

  async linkGoogleIdentity(currentUser: AuthenticatedUser, dto: LinkGoogleDto) {
    const googleIdentity = await this.googleTokenVerifier.verifyIdToken(
      dto.idToken,
    );
    const googleEmailNormalized = this.normalizeAndValidateEmail(
      googleIdentity.email,
    );
    const currentEmailNormalized = normalizeEmail(currentUser.email);

    if (googleEmailNormalized !== currentEmailNormalized) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'GOOGLE_EMAIL_MISMATCH',
        'بريد حساب Google يجب أن يطابق البريد الإلكتروني المسجل في حسابك الحالي',
      );
    }

    const existing = await this.prisma.authIdentity.findUnique({
      where: {
        provider_providerSubject: {
          provider: AuthProvider.GOOGLE,
          providerSubject: googleIdentity.subject,
        },
      },
    });

    if (existing && existing.userId !== currentUser.userId) {
      throw new AppException(
        HttpStatus.CONFLICT,
        'GOOGLE_IDENTITY_ALREADY_LINKED',
        'حساب Google هذا مرتبط مسبقاً بحساب آخر',
      );
    }

    if (!existing) {
      await this.prisma.authIdentity.create({
        data: {
          userId: currentUser.userId,
          provider: AuthProvider.GOOGLE,
          providerSubject: googleIdentity.subject,
        },
      });
    }

    return {
      linked: true,
      provider: AuthProvider.GOOGLE,
      email: googleEmailNormalized,
    };
  }

  async refreshTokens(dto: RefreshTokenDto) {
    const tokenHash = hashToken(dto.refreshToken.trim());
    const now = new Date();

    return this.prisma.$transaction(async (tx) => {
      const storedToken = await tx.refreshToken.findUnique({
        where: { tokenHash },
        include: {
          session: {
            include: {
              userRole: {
                include: {
                  role: true,
                  user: { select: { id: true, status: true } },
                },
              },
            },
          },
        },
      });

      if (!storedToken) {
        throw new AppException(
          HttpStatus.UNAUTHORIZED,
          'INVALID_REFRESH_TOKEN',
          'رمز التحديث غير صالح',
        );
      }

      // Reuse detection: if an already consumed refresh token is replayed, revoke session
      if (storedToken.consumedAt !== null) {
        await tx.userSession.updateMany({
          where: { id: storedToken.sessionId, revokedAt: null },
          data: { revokedAt: now },
        });
        throw new AppException(
          HttpStatus.UNAUTHORIZED,
          'REFRESH_TOKEN_REUSED',
          'تم رصد استخدام رمز تحديث مستهلك؛ تم إنهاء الجلسة لحماية حسابك',
        );
      }

      if (
        storedToken.expiresAt <= now ||
        storedToken.session.revokedAt !== null ||
        storedToken.session.expiresAt <= now
      ) {
        throw new AppException(
          HttpStatus.UNAUTHORIZED,
          'SESSION_REVOKED_OR_EXPIRED',
          'انتهت صلاحية الجلسة أو تم إبطالها، يرجى تسجيل الدخول مجدداً',
        );
      }

      if (storedToken.session.userRole.user.status === UserStatus.SUSPENDED) {
        await tx.userSession.updateMany({
          where: { id: storedToken.sessionId, revokedAt: null },
          data: { revokedAt: now },
        });
        throw new AppException(
          HttpStatus.FORBIDDEN,
          'ACCOUNT_SUSPENDED',
          'تم تعليق هذا الحساب ولا يمكن تجديد الجلسة',
        );
      }

      // Step 1: Atomically mark old token consumed (satisfies partial unique index before insert)
      const consumed = await tx.refreshToken.updateMany({
        where: { id: storedToken.id, consumedAt: null },
        data: { consumedAt: now },
      });

      if (consumed.count === 0) {
        await tx.userSession.updateMany({
          where: { id: storedToken.sessionId, revokedAt: null },
          data: { revokedAt: now },
        });
        throw new AppException(
          HttpStatus.UNAUTHORIZED,
          'REFRESH_TOKEN_REUSED',
          'تم استخدام رمز التحديث مسبقاً، يرجى تسجيل الدخول مجدداً',
        );
      }

      // Step 2: Create replacement refresh token
      const rawNewRefreshToken = generateOpaqueToken(48);
      const newRefreshHash = hashToken(rawNewRefreshToken);
      const newRefreshExpiresAt = new Date(
        now.getTime() + this.getRefreshTtlDays() * 24 * 60 * 60 * 1000,
      );

      const newTokenRow = await tx.refreshToken.create({
        data: {
          sessionId: storedToken.sessionId,
          tokenHash: newRefreshHash,
          expiresAt: newRefreshExpiresAt,
        },
      });

      // Step 3: Link replacement chain (satisfies RefreshToken_replacement_consistency_check)
      await tx.refreshToken.update({
        where: { id: storedToken.id },
        data: {
          replacedById: newTokenRow.id,
          replacedBySessionId: storedToken.sessionId,
        },
      });

      const roleCode = storedToken.session.userRole.role.code as RoleCodeValue;
      const access = await this.signAccessToken(
        storedToken.session.userId,
        storedToken.sessionId,
        roleCode,
      );

      return {
        accessToken: access.accessToken,
        refreshToken: rawNewRefreshToken,
        tokenType: 'Bearer' as const,
        expiresInSeconds: access.expiresInSeconds,
        sessionId: storedToken.sessionId,
      };
    });
  }

  async logout(currentUser: AuthenticatedUser) {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.userSession.updateMany({
        where: { id: currentUser.sessionId, userId: currentUser.userId },
        data: { revokedAt: now },
      });
      await tx.refreshToken.updateMany({
        where: { sessionId: currentUser.sessionId, consumedAt: null },
        data: { consumedAt: now },
      });
    });

    return { loggedOut: true };
  }

  async getMe(currentUser: AuthenticatedUser) {
    const user = await this.prisma.user.findUnique({
      where: { id: currentUser.userId },
      include: {
        profile: {
          include: {
            avatarAsset: true,
            governorate: { select: { id: true, nameAr: true } },
            district: { select: { id: true, nameAr: true, governorateId: true } },
          },
        },
        identities: {
          select: { provider: true, createdAt: true },
        },
        userRoles: {
          include: { role: true },
        },
        merchantProfile: {
          include: {
            reviews: {
              orderBy: { decidedAt: 'desc' },
              take: 1,
            },
            submissions: {
              where: { status: 'PENDING' },
              orderBy: { versionNo: 'desc' },
              take: 1,
              select: { id: true, versionNo: true, submittedAt: true },
            },
          },
        },
      },
    });

    if (!user) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'USER_NOT_FOUND',
        'الحساب غير موجود',
      );
    }

    const roles = user.userRoles.map((ur) => ur.role.code as RoleCodeValue);
    const merchantStatus = user.merchantProfile?.status ?? null;
    const latestReview = user.merchantProfile?.reviews[0] ?? null;

    return {
      user: {
        id: user.id,
        email: user.email,
        status: user.status,
        emailVerifiedAt: user.emailVerifiedAt,
        roles,
        selectedRole: currentUser.selectedRole,
        linkedProviders: user.identities.map((i) => i.provider),
        createdAt: user.createdAt,
      },
      personalProfile: {
        fullName: user.profile?.fullName ?? null,
        avatarAssetId: user.profile?.avatarAssetId ?? null,
        avatarUrl: user.profile?.avatarAssetId
          ? `/api/v1/media/${user.profile.avatarAssetId}/file`
          : null,
        governorateId: user.profile?.governorateId ?? null,
        governorate: user.profile?.governorate ?? null,
        districtId: user.profile?.districtId ?? null,
        district: user.profile?.district ?? null,
      },
      merchantProfile: user.merchantProfile
        ? {
            id: user.merchantProfile.id,
            status: user.merchantProfile.status,
            businessName: user.merchantProfile.businessName,
            hasPendingSubmission: user.merchantProfile.submissions.length > 0,
            latestDecision: latestReview?.decision ?? null,
            latestDecisionReason: latestReview?.reason ?? null,
          }
        : {
            id: null,
            status: 'NONE',
            businessName: null,
            hasPendingSubmission: false,
            latestDecision: null,
            latestDecisionReason: null,
          },
      capabilities: {
        canUseConsumerFeatures: user.status === UserStatus.ACTIVE,
        canRegisterAsMerchant:
          user.status === UserStatus.ACTIVE && user.merchantProfile === null,
        canManageMerchantProfile:
          user.status === UserStatus.ACTIVE &&
          (roles.includes(RoleCode.MERCHANT) || user.merchantProfile !== null),
        canCreateOffers:
          user.status === UserStatus.ACTIVE &&
          merchantStatus === MerchantProfileStatus.APPROVED,
        canAccessAdminPanel:
          user.status === UserStatus.ACTIVE && roles.includes(RoleCode.ADMIN),
      },
    };
  }

  private async createAndSendEmailChallenge(params: {
    emailNormalized: string;
    roleId: string;
    roleCode: RoleCodeValue;
    roleLabelAr: string;
    purpose: AuthChallengePurpose;
    userId: string | null;
  }) {
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawToken);
    const ttlMinutes = this.getChallengeTtlMinutes();
    const expiresAt = new Date(Date.now() + ttlMinutes * 60 * 1000);

    await this.prisma.authChallenge.create({
      data: {
        email: params.emailNormalized,
        emailNormalized: params.emailNormalized,
        purpose: params.purpose,
        requestedRoleId: params.roleId,
        userId: params.userId,
        tokenHash,
        expiresAt,
      },
    });

    const frontendVerifyUrl = this.configService.get<string>(
      'FRONTEND_VERIFY_URL',
      'http://localhost:3000/auth/verify',
    );
    const separator = frontendVerifyUrl.includes('?') ? '&' : '?';
    const verificationUrl = `${frontendVerifyUrl}${separator}token=${encodeURIComponent(rawToken)}`;

    await this.mailService.sendMagicLink({
      toEmail: params.emailNormalized,
      verificationUrl,
      expiresInMinutes: ttlMinutes,
      roleLabelAr: params.roleLabelAr,
    });

    const isDevTokenExposed =
      this.configService.get<string>('NODE_ENV', 'development') !==
        'production' &&
      this.configService.get<string>('EXPOSE_DEV_AUTH_TOKEN', 'true') ===
        'true';

    return {
      message: 'تم إرسال رابط التحقق إلى بريدك الإلكتروني',
      expiresInMinutes: ttlMinutes,
      ...(isDevTokenExposed
        ? {
            devVerification: {
              token: rawToken,
              verificationUrl,
            },
          }
        : {}),
    };
  }

  private assertActiveAndRoleMatched(
    userStatus: UserStatus,
    assignedRoles: RoleCodeValue[],
    requestedRole: RoleCodeValue,
  ): void {
    if (userStatus === UserStatus.SUSPENDED) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'ACCOUNT_SUSPENDED',
        'تم تعليق هذا الحساب، يرجى التواصل مع الإدارة',
      );
    }

    if (!assignedRoles.includes(requestedRole)) {
      throw new AppException(
        HttpStatus.FORBIDDEN,
        'ROLE_MISMATCH',
        'الدور المختار لا يطابق الدور المسجل لهذا الحساب؛ يرجى اختيار دورك الصحيح',
      );
    }
  }

  private async issueSessionTokensTx(
    tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    userId: string,
    selectedRoleId: string,
    selectedRoleCode: RoleCodeValue,
  ): Promise<SessionTokensResult> {
    const now = new Date();
    const sessionExpiresAt = new Date(
      now.getTime() + this.getSessionTtlDays() * 24 * 60 * 60 * 1000,
    );
    const refreshExpiresAt = new Date(
      now.getTime() + this.getRefreshTtlDays() * 24 * 60 * 60 * 1000,
    );

    const session = await tx.userSession.create({
      data: {
        userId,
        selectedRoleId,
        expiresAt: sessionExpiresAt,
      },
    });

    const rawRefreshToken = generateOpaqueToken(48);
    await tx.refreshToken.create({
      data: {
        sessionId: session.id,
        tokenHash: hashToken(rawRefreshToken),
        expiresAt: refreshExpiresAt,
      },
    });

    const access = await this.signAccessToken(
      userId,
      session.id,
      selectedRoleCode,
    );

    return {
      accessToken: access.accessToken,
      refreshToken: rawRefreshToken,
      tokenType: 'Bearer',
      expiresInSeconds: access.expiresInSeconds,
      sessionId: session.id,
    };
  }

  private async signAccessToken(
    userId: string,
    sessionId: string,
    role: RoleCodeValue,
  ): Promise<{ accessToken: string; expiresInSeconds: number }> {
    const expiresInSeconds = Number(
      this.configService.get<string>('JWT_ACCESS_TTL_SECONDS', '900'),
    );
    const payload: JwtAccessPayload = {
      sub: userId,
      sid: sessionId,
      role,
    };
    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.get<string>(
        'JWT_ACCESS_SECRET',
        'discounts_dev_jwt_secret_key_change_in_production_2026',
      ),
      expiresIn: expiresInSeconds,
    });
    return { accessToken, expiresInSeconds };
  }

  private buildAuthPayload(
    user: {
      id: string;
      email: string;
      status: UserStatus;
      profile: { fullName: string | null; avatarAssetId: string | null } | null;
      userRoles: Array<{ role: { code: string } }>;
      merchantProfile: { id: string; status: MerchantProfileStatus } | null;
    },
    selectedRole: RoleCodeValue,
    isNewUser: boolean,
    tokens: SessionTokensResult,
  ) {
    const roles = user.userRoles.map((ur) => ur.role.code as RoleCodeValue);
    const merchantStatus = user.merchantProfile?.status ?? null;

    let nextStep: AuthNextStep = 'HOME';
    if (selectedRole === RoleCode.ADMIN) {
      nextStep = 'ADMIN_DASHBOARD';
    } else if (
      selectedRole === RoleCode.MERCHANT &&
      (!user.merchantProfile || merchantStatus === MerchantProfileStatus.DRAFT)
    ) {
      nextStep = 'SETUP_MERCHANT_PROFILE';
    } else if (isNewUser && selectedRole === RoleCode.CONSUMER) {
      nextStep = 'COMPLETE_PERSONAL_PROFILE';
    }

    return {
      tokens,
      isNewUser,
      nextStep,
      user: {
        id: user.id,
        email: user.email,
        status: user.status,
        selectedRole,
        roles,
        personalProfile: {
          fullName: user.profile?.fullName ?? null,
          avatarAssetId: user.profile?.avatarAssetId ?? null,
        },
        merchantProfileStatus: merchantStatus ?? 'NONE',
      },
    };
  }

  private normalizeAndValidateEmail(rawEmail: string): string {
    const normalized = normalizeEmail(rawEmail);
    if (!isValidEmail(normalized)) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'INVALID_EMAIL',
        'صيغة البريد الإلكتروني غير صالحة',
      );
    }
    return normalized;
  }

  private async getRoleByCodeOrThrow(code: RoleCodeValue) {
    const role = await this.prisma.role.findUnique({ where: { code } });
    if (!role) {
      throw new AppException(
        HttpStatus.INTERNAL_SERVER_ERROR,
        'ROLE_NOT_SEEDED',
        `الدور (${code}) غير مهيأ في قاعدة البيانات، يرجى تشغيل prisma:seed`,
      );
    }
    return role;
  }

  private getChallengeTtlMinutes(): number {
    return Number(
      this.configService.get<string>('AUTH_CHALLENGE_TTL_MINUTES', '15'),
    );
  }

  private getSessionTtlDays(): number {
    return Number(this.configService.get<string>('SESSION_TTL_DAYS', '30'));
  }

  private getRefreshTtlDays(): number {
    return Number(
      this.configService.get<string>('REFRESH_TOKEN_TTL_DAYS', '30'),
    );
  }

  private isUniqueConstraintError(error: unknown): boolean {
    return (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: unknown }).code === 'P2002'
    );
  }
}
