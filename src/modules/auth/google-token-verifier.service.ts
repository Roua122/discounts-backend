import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OAuth2Client } from 'google-auth-library';
import { AppException } from '../../common/errors/app-exception';

export interface VerifiedGoogleIdentity {
  subject: string;
  email: string;
  emailVerified: boolean;
  fullName?: string;
}

@Injectable()
export class GoogleTokenVerifierService {
  private readonly client = new OAuth2Client();
  private readonly clientIds: string[];

  constructor(private readonly configService: ConfigService) {
    const raw = this.configService.get<string>('GOOGLE_CLIENT_IDS', '');
    this.clientIds = raw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0);
  }

  async verifyIdToken(idToken: string): Promise<VerifiedGoogleIdentity> {
    if (this.clientIds.length === 0) {
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'GOOGLE_AUTH_NOT_CONFIGURED',
        'خدمة المصادقة عبر Google غير مهيأة حالياً في الخادم',
      );
    }

    try {
      const ticket = await this.client.verifyIdToken({
        idToken,
        audience: this.clientIds,
      });
      const payload = ticket.getPayload();

      if (!payload?.sub || !payload.email) {
        throw new AppException(
          HttpStatus.UNAUTHORIZED,
          'INVALID_GOOGLE_TOKEN',
          'تعذر التحقق من هوية Google',
        );
      }

      if (!payload.email_verified) {
        throw new AppException(
          HttpStatus.UNAUTHORIZED,
          'GOOGLE_EMAIL_NOT_VERIFIED',
          'بريد حساب Google غير مؤكد ولا يمكن المتابعة به',
        );
      }

      return {
        subject: payload.sub,
        email: payload.email,
        emailVerified: true,
        fullName: payload.name,
      };
    } catch (error: unknown) {
      if (error instanceof AppException) {
        throw error;
      }
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_GOOGLE_TOKEN',
        'رمز المصادقة من Google غير صالح أو منتهي الصلاحية',
      );
    }
  }
}
