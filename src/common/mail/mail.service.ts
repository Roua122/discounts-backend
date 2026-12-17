import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import { AppException } from '../errors/app-exception';

export interface SendMagicLinkParams {
  toEmail: string;
  verificationUrl: string;
  expiresInMinutes: number;
  roleLabelAr: string;
}

interface SenderInfo {
  name: string;
  email: string;
  formatted: string;
}

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: nodemailer.Transporter | null;
  private readonly webhookUrl: string;
  private readonly webhookSecret: string;
  private readonly brevoApiKey: string;
  private readonly resendApiKey: string;
  private readonly sender: SenderInfo;
  private readonly isProduction: boolean;

  constructor(private readonly configService: ConfigService) {
    this.isProduction =
      this.configService.get<string>('NODE_ENV', 'development') === 'production';
    this.webhookUrl = this.configService
      .get<string>('MAIL_WEBHOOK_URL', '')
      .trim();
    this.webhookSecret = this.configService
      .get<string>('MAIL_WEBHOOK_SECRET', '')
      .trim();
    this.brevoApiKey = this.configService.get<string>('BREVO_API_KEY', '').trim();
    this.resendApiKey = this.configService.get<string>('RESEND_API_KEY', '').trim();
    this.sender = this.resolveSender();

    const host = this.configService.get<string>('SMTP_HOST', '').trim();
    if (host.length > 0) {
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
      `تم طلب التحقق من بريدك الإلكتروني للدخول بصفتك (${params.roleLabelAr}).`,
      `اضغط على الرابط التالي لإكمال الدخول (صالح لمدة ${params.expiresInMinutes} دقيقة ولمرة واحدة فقط):`,
      params.verificationUrl,
      'إذا لم تطلب هذا الإجراء يمكنك تجاهل هذه الرسالة بأمان.',
    ].join('\n\n');

    const html = `
      <div dir="rtl" style="font-family: Arial, sans-serif; line-height: 1.7; color: #1e293b; max-width: 560px; margin: 0 auto;">
        <h2 style="color: #0f172a;">تأكيد البريد الإلكتروني — DISCOUNTS</h2>
        <p>تم طلب التحقق من بريدك الإلكتروني للدخول بصفتك <strong>${params.roleLabelAr}</strong>.</p>
        <p style="margin: 24px 0;">
          <a href="${params.verificationUrl}" style="display:inline-block;padding:12px 24px;background:#10b981;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold;">
            تأكيد البريد والمتابعة
          </a>
        </p>
        <p>الرابط صالح لمدة <strong>${params.expiresInMinutes} دقيقة</strong> ولمرة واحدة فقط.</p>
        <p style="font-size: 12px; color: #64748b; word-break: break-all;">
          إذا لم يعمل الزر، انسخ الرابط التالي وافتحه في المتصفح:<br />
          ${params.verificationUrl}
        </p>
        <p style="font-size: 12px; color: #64748b;">إذا لم تقم بهذا الطلب، يمكنك تجاهل هذه الرسالة بأمان.</p>
      </div>
    `;

    // 1. HTTPS Mail Webhook (e.g. Google Apps Script Web App — free, no phone/domain needed)
    if (this.webhookUrl.length > 0) {
      await this.sendViaWebhook(params.toEmail, subject, html, text);
      return;
    }

    // 2. Brevo HTTP API (works over HTTPS port 443)
    if (this.brevoApiKey.length > 0) {
      await this.sendViaBrevo(params.toEmail, subject, html, text);
      return;
    }

    // 2. Resend HTTP API (works over HTTPS port 443)
    if (this.resendApiKey.length > 0) {
      await this.sendViaResend(params.toEmail, subject, html, text);
      return;
    }

    // 3. SMTP fallback (local/custom servers)
    if (this.transporter) {
      await this.transporter.sendMail({
        from: this.sender.formatted,
        to: params.toEmail,
        subject,
        text,
        html,
      });
      this.logger.log(`Verification email dispatched via SMTP to ${params.toEmail}`);
      return;
    }

    if (this.isProduction) {
      this.logger.error(
        'No email provider configured in production (set MAIL_WEBHOOK_URL, BREVO_API_KEY, or RESEND_API_KEY)',
      );
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'EMAIL_SERVICE_NOT_CONFIGURED',
        'خدمة إرسال البريد الإلكتروني غير مهيأة حالياً في الخادم',
      );
    }

    // Never log raw verification tokens in logs (NFR-02 / NFR-06)
    this.logger.log(
      `[DEV-MAIL-FALLBACK] Verification email prepared for ${params.toEmail} (expires in ${params.expiresInMinutes}m)`,
    );
  }

  private async sendViaWebhook(
    toEmail: string,
    subject: string,
    html: string,
    text: string,
  ): Promise<void> {
    const response = await fetch(this.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      redirect: 'follow',
      body: JSON.stringify({
        secret: this.webhookSecret,
        to: toEmail,
        subject,
        html,
        text,
        fromName: this.sender.name,
      }),
    });

    const rawBody = await response.text().catch(() => '');
    let parsed: { ok?: boolean; error?: string } | null = null;
    try {
      parsed = JSON.parse(rawBody) as { ok?: boolean; error?: string };
    } catch {
      parsed = null;
    }

    if (!response.ok || parsed?.ok === false) {
      this.logger.error(
        `Mail webhook delivery failed with status ${response.status}: ${parsed?.error ?? rawBody.slice(0, 200)}`,
      );
      throw new AppException(
        HttpStatus.BAD_GATEWAY,
        'EMAIL_DELIVERY_FAILED',
        'تعذر إرسال رسالة التحقق إلى البريد الإلكتروني، يرجى المحاولة لاحقاً',
      );
    }

    this.logger.log(`Verification email dispatched via HTTPS Webhook to ${toEmail}`);
  }

  private async sendViaBrevo(
    toEmail: string,
    subject: string,
    htmlContent: string,
    textContent: string,
  ): Promise<void> {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': this.brevoApiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: this.sender.name,
          email: this.sender.email,
        },
        to: [{ email: toEmail }],
        subject,
        htmlContent,
        textContent,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      this.logger.error(
        `Brevo email delivery failed with status ${response.status}: ${errorText}`,
      );
      throw new AppException(
        HttpStatus.BAD_GATEWAY,
        'EMAIL_DELIVERY_FAILED',
        'تعذر إرسال رسالة التحقق إلى البريد الإلكتروني، يرجى المحاولة لاحقاً',
      );
    }

    this.logger.log(`Verification email dispatched via Brevo API to ${toEmail}`);
  }

  private async sendViaResend(
    toEmail: string,
    subject: string,
    html: string,
    text: string,
  ): Promise<void> {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: this.sender.formatted,
        to: [toEmail],
        subject,
        html,
        text,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      this.logger.error(
        `Resend email delivery failed with status ${response.status}: ${errorText}`,
      );
      throw new AppException(
        HttpStatus.BAD_GATEWAY,
        'EMAIL_DELIVERY_FAILED',
        'تعذر إرسال رسالة التحقق إلى البريد الإلكتروني، يرجى المحاولة لاحقاً',
      );
    }

    this.logger.log(`Verification email dispatched via Resend API to ${toEmail}`);
  }

  private resolveSender(): SenderInfo {
    const explicitEmail = this.configService
      .get<string>('MAIL_FROM_EMAIL', '')
      .trim();
    const explicitName = this.configService
      .get<string>('MAIL_FROM_NAME', 'Discounts Platform')
      .trim();

    if (explicitEmail.length > 0) {
      return {
        name: explicitName || 'Discounts Platform',
        email: explicitEmail,
        formatted: `${explicitName || 'Discounts Platform'} <${explicitEmail}>`,
      };
    }

    const smtpFrom = this.configService
      .get<string>('SMTP_FROM', 'Discounts Platform <no-reply@discounts.ye>')
      .trim();
    const match = smtpFrom.match(/^(?:"?([^"<]+?)"?\s*)?<([^>]+)>$/);
    if (match) {
      const name = (match[1] ?? 'Discounts Platform').trim();
      const email = match[2].trim();
      return { name, email, formatted: `${name} <${email}>` };
    }

    return {
      name: 'Discounts Platform',
      email: smtpFrom,
      formatted: `Discounts Platform <${smtpFrom}>`,
    };
  }
}
