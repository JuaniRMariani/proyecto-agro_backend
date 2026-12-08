import type { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as nodemailer from 'nodemailer';
import {
  EmailService,
  PASSWORD_RESET_SUBJECT,
  PASSWORD_RESET_TEMPLATE_PATH,
  resolveSmtpSecure,
} from './email.service';

jest.mock('nodemailer', () => ({ createTransport: jest.fn() }));

const createTransport = nodemailer.createTransport as unknown as jest.Mock;

describe('EmailService', () => {
  const sendMail = jest.fn().mockResolvedValue(undefined);
  const env: Record<string, string> = {
    SMTP_HOST: 'smtp.resend.com',
    SMTP_PORT: '587',
    SMTP_USER: 'resend',
    SMTP_PASSWORD: 'fake-smtp-password',
    SMTP_FROM: 'Ojo de Campo <no-reply@ojodecampo.com.ar>',
  };
  const config = { get: (key: string) => env[key] } as unknown as ConfigService;

  beforeEach(() => {
    createTransport.mockReset().mockReturnValue({ sendMail });
    sendMail.mockClear();
  });

  it('loads the template from next to the compiled service', () => {
    expect(PASSWORD_RESET_TEMPLATE_PATH.startsWith(__dirname)).toBe(true);
    expect(fs.existsSync(PASSWORD_RESET_TEMPLATE_PATH)).toBe(true);
  });

  it('uses STARTTLS on 587 and sends the branded reset code', async () => {
    const service = new EmailService(config);
    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp.resend.com',
        port: 587,
        secure: false,
      }),
    );

    await service.sendPasswordResetCode('user@example.com', '123456');

    const [[mail]] = sendMail.mock.calls as [
      [
        {
          subject: string;
          html: string;
          from: string;
        },
      ],
    ];
    expect(mail.subject).toBe(PASSWORD_RESET_SUBJECT);
    expect(mail.subject).toContain('Ojo de Campo');
    expect(mail.from).toBe('Ojo de Campo <no-reply@ojodecampo.com.ar>');
    expect(mail.html).toContain('123456');
    expect(mail.html).not.toContain('{{CODE}}');
    expect(mail.html).not.toContain('Proyecto Agro');
  });

  it.each([
    [465, undefined, true],
    [587, undefined, false],
    [2465, 'true', true],
    [465, 'false', false],
  ])('port %s with SMTP_SECURE=%s -> secure %s', (port, flag, expected) => {
    expect(resolveSmtpSecure(port, flag)).toBe(expected);
  });
});
