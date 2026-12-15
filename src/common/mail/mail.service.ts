import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

export interface SendMagicLinkParams {
  toEmail: string;
  verificationUrl: string;
  expiresInMinutes: number;
  roleLabelAr: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: nodemailer.Transporter | null;
  private readonly fromAddress: string;

  constructor(private readonly configService: ConfigService) {
    const host = this.configService.get<string>('SMTP_HOST');
    this.fromAddress = this.configService.get<string>(
      'SMTP_FROM',
      'Discounts Platform <no-reply@discounts.ye>',
    );

    if (host && host.trim().length > 0) {
      const port = Number(this.configService.get<string>('SMTP_PORT', '587'));
      const secure =
        this.configService.get<string>('SMTP_SECURE', 'false') === 'true';
      const user = this.configService.get<string>('SMTP_USER');
      const pass = this.configService.get<string>('SMTP_PASS');

      this.transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: user && pass ? { user, pass } : undefined,
      });
    } else {
      this.transporter = null;
    }
  }

  async sendMagicLink(params: SendMagicLinkParams): Promise<void> {
    const subject = 'تأكيد البريد الإلكتروني — منصة ديسكاونتس (DISCOUNTS)';
    const text = [
      'مرحباً بك في منصة ديسكاونتس (DISCOUNTS).',
      `تم طلب التحقق من بريدك الإلكتروني بصفتك (${params.roleLabelAr}).`,
      `اضغط على الرابط التالي لإكمال الدخول (صالح لمدة ${params.expiresInMinutes} دقيقة ولمرة واحدة فقط):`,
      params.verificationUrl,
      'إذا لم تطلب هذا الإجراء يمكنك تجاهل هذه الرسالة.',
    ].join('\n\n');

    const html = `
      <div dir="rtl" style="font-family: Arial, sans-serif; line-height: 1.7; color: #1e293b;">
        <h2>تأكيد البريد الإلكتروني — DISCOUNTS</h2>
        <p>تم طلب التحقق من بريدك الإلكتروني للدخول بصفتك <strong>${params.roleLabelAr}</strong>.</p>
        <p>
          <a href="${params.verificationUrl}" style="display:inline-block;padding:12px 20px;background:#10b981;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">
            تأكيد البريد والمتابعة
          </a>
        </p>
        <p>الرابط صالح لمدة <strong>${params.expiresInMinutes} دقيقة</strong> ولمرة واحدة فقط.</p>
        <p style="font-size: 12px; color: #64748b;">إذا لم تقم بهذا الطلب، يمكنك تجاهل هذه الرسالة بأمان.</p>
      </div>
    `;

    if (this.transporter) {
      await this.transporter.sendMail({
        from: this.fromAddress,
        to: params.toEmail,
        subject,
        text,
        html,
      });
      this.logger.log(
        `Magic link email dispatched via SMTP to ${params.toEmail}`,
      );
      return;
    }

    // Never log raw verification tokens in logs (NFR-02 / NFR-06)
    this.logger.log(
      `[DEV-MAIL-FALLBACK] Magic link email prepared for ${params.toEmail} (expires in ${params.expiresInMinutes}m)`,
    );
  }
}
