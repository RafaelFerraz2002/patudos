import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import nodemailer, { type Transporter } from 'nodemailer';
import { type Env } from '../config/env.js';

const RESET_TEXT = {
  'pt-PT': (code: string, minutes: number) => ({
    subject: 'Patudos — código para repor a password',
    text: `O teu código para repor a password é ${code}. É válido durante ${minutes} minutos.\n\nSe não pediste isto, ignora este email.`,
  }),
  en: (code: string, minutes: number) => ({
    subject: 'Patudos — password reset code',
    text: `Your password reset code is ${code}. It is valid for ${minutes} minutes.\n\nIf you did not ask for this, ignore this email.`,
  }),
};

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;
  private readonly from: string;

  constructor(config: ConfigService<Env, true>) {
    this.from = config.get('MAIL_FROM', { infer: true });
    const user = config.get('SMTP_USER', { infer: true });
    this.transporter = nodemailer.createTransport({
      host: config.get('SMTP_HOST', { infer: true }),
      port: config.get('SMTP_PORT', { infer: true }),
      secure: config.get('SMTP_SECURE', { infer: true }),
      auth: user
        ? { user, pass: config.get('SMTP_PASSWORD', { infer: true }) }
        : undefined,
    });
  }

  async sendPasswordResetCode(
    to: string,
    code: string,
    minutes: number,
    locale: string,
  ): Promise<void> {
    const t = (locale === 'en' ? RESET_TEXT.en : RESET_TEXT['pt-PT'])(
      code,
      minutes,
    );
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject: t.subject,
      text: t.text,
    });
    this.logger.debug(`password reset code sent to ${to}`);
  }
}
