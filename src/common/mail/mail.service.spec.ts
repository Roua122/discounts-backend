import type { ConfigService } from '@nestjs/config';
import { AppException } from '../errors/app-exception';
import { MailService } from './mail.service';

describe('MailService (Brevo / Resend HTTP API & Fallbacks)', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  const makeConfig = (values: Record<string, string>): ConfigService =>
    ({
      get: jest.fn(
        (key: string, defaultValue?: string) => values[key] ?? defaultValue,
      ),
    }) as unknown as ConfigService;

  it('dispatches verification email via HTTPS Mail Webhook when MAIL_WEBHOOK_URL is set', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: jest.fn().mockResolvedValue('{"ok":true}'),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const service = new MailService(
      makeConfig({
        NODE_ENV: 'production',
        MAIL_WEBHOOK_URL: 'https://script.google.com/macros/s/test/exec',
        MAIL_WEBHOOK_SECRET: 'my-secret-123',
        MAIL_FROM_NAME: 'Discounts Platform',
      }),
    );

    await service.sendMagicLink({
      toEmail: 'user@example.com',
      verificationUrl: 'https://discounts-admin-lilac.vercel.app?token=abc',
      expiresInMinutes: 15,
      roleLabelAr: 'مستهلك',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://script.google.com/macros/s/test/exec',
      expect.objectContaining({
        method: 'POST',
        redirect: 'follow',
      }),
    );
  });

  it('dispatches verification email via Brevo HTTP API when BREVO_API_KEY is set', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 201,
      text: jest.fn().mockResolvedValue('{"messageId":"<123>"}'),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const service = new MailService(
      makeConfig({
        NODE_ENV: 'production',
        BREVO_API_KEY: 'xkeysib-test-key',
        MAIL_FROM_EMAIL: 'sender@example.com',
        MAIL_FROM_NAME: 'Discounts',
      }),
    );

    await service.sendMagicLink({
      toEmail: 'user@example.com',
      verificationUrl: 'https://discounts-admin-lilac.vercel.app?token=abc',
      expiresInMinutes: 15,
      roleLabelAr: 'مستهلك',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.brevo.com/v3/smtp/email',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'api-key': 'xkeysib-test-key',
        }) as Record<string, string>,
      }),
    );
  });

  it('dispatches verification email via Resend HTTP API when RESEND_API_KEY is set', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      text: jest.fn().mockResolvedValue('{"id":"re_123"}'),
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const service = new MailService(
      makeConfig({
        NODE_ENV: 'production',
        RESEND_API_KEY: 're_test_key',
        MAIL_FROM_EMAIL: 'no-reply@discounts.ye',
      }),
    );

    await service.sendMagicLink({
      toEmail: 'user@example.com',
      verificationUrl: 'https://discounts-admin-lilac.vercel.app?token=xyz',
      expiresInMinutes: 15,
      roleLabelAr: 'تاجر',
    });

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.resend.com/emails',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          Authorization: 'Bearer re_test_key',
        }) as Record<string, string>,
      }),
    );
  });

  it('throws EMAIL_DELIVERY_FAILED when Brevo returns non-2xx', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: jest.fn().mockResolvedValue('{"message":"unauthorized"}'),
    }) as unknown as typeof fetch;

    const service = new MailService(
      makeConfig({
        NODE_ENV: 'production',
        BREVO_API_KEY: 'bad-key',
        MAIL_FROM_EMAIL: 'sender@example.com',
      }),
    );

    await expect(
      service.sendMagicLink({
        toEmail: 'user@example.com',
        verificationUrl: 'https://discounts-admin-lilac.vercel.app?token=abc',
        expiresInMinutes: 15,
        roleLabelAr: 'مستهلك',
      }),
    ).rejects.toMatchObject({
      code: 'EMAIL_DELIVERY_FAILED',
    });
  });

  it('throws EMAIL_SERVICE_NOT_CONFIGURED in production when no email provider is configured', async () => {
    const service = new MailService(
      makeConfig({
        NODE_ENV: 'production',
      }),
    );

    await expect(
      service.sendMagicLink({
        toEmail: 'user@example.com',
        verificationUrl: 'https://discounts-admin-lilac.vercel.app?token=abc',
        expiresInMinutes: 15,
        roleLabelAr: 'مستهلك',
      }),
    ).rejects.toBeInstanceOf(AppException);
  });
});
