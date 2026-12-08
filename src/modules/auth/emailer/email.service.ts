import { Injectable } from '@nestjs/common';
import * as nodemailer from 'nodemailer';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as path from 'path';

/** Copied next to the compiled file by nest-cli `assets`. */
export const PASSWORD_RESET_TEMPLATE_PATH = path.join(
  __dirname,
  'verification-code.template.html',
);

export const PASSWORD_RESET_SUBJECT =
  'Tu código para restablecer la contraseña - Ojo de Campo';

export function resolveSmtpSecure(
  port: number,
  secureFlag: string | undefined,
): boolean {
  if (secureFlag === 'true') return true;
  if (secureFlag === 'false') return false;
  // Implicit TLS on 465; other ports (e.g. 587) upgrade with STARTTLS.
  return port === 465;
}

@Injectable()
export class EmailService {
  private readonly transporter: nodemailer.Transporter;
  private readonly htmlTemplate: string;

  constructor(private readonly configService: ConfigService) {
    const port = Number(this.configService.get<string>('SMTP_PORT') ?? 587);
    this.transporter = nodemailer.createTransport({
      host: this.configService.get<string>('SMTP_HOST'),
      port,
      secure: resolveSmtpSecure(
        port,
        this.configService.get<string>('SMTP_SECURE'),
      ),
      auth: {
        user: this.configService.get<string>('SMTP_USER'),
        pass: this.configService.get<string>('SMTP_PASSWORD'),
      },
    });
    // Read at startup so a missing asset fails fast instead of on first email.
    this.htmlTemplate = fs.readFileSync(PASSWORD_RESET_TEMPLATE_PATH, 'utf-8');
  }

  async sendPasswordResetCode(email: string, code: string): Promise<void> {
    await this.transporter.sendMail({
      from: this.configService.get<string>('SMTP_FROM'),
      to: email,
      subject: PASSWORD_RESET_SUBJECT,
      html: this.htmlTemplate.replace('{{CODE}}', code),
    });
  }
}
