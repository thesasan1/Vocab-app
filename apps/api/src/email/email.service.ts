import { Inject, Injectable, Logger } from '@nestjs/common';
import { appendFileSync } from 'node:fs';
import { createTransport, type Transporter } from 'nodemailer';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Transactional email. `console` (development/test only; rejected in production
 * by env validation) logs messages and keeps the last ones in memory so tests
 * can read links. `smtp` sends via SMTP_URL.
 */
@Injectable()
export class EmailService {
  private readonly logger = new Logger('Email');
  private readonly transport: Transporter | null;
  /** Recent messages in console mode, newest last. Never populated in smtp mode. */
  readonly outbox: OutgoingEmail[] = [];

  constructor(@Inject(ENV) private readonly env: Env) {
    this.transport = env.EMAIL_PROVIDER === 'smtp' && env.SMTP_URL ? createTransport(env.SMTP_URL) : null;
  }

  async send(mail: OutgoingEmail): Promise<void> {
    if (!this.transport) {
      this.outbox.push(mail);
      if (this.outbox.length > 50) this.outbox.shift();
      if (this.env.MAIL_OUTBOX_FILE) appendFileSync(this.env.MAIL_OUTBOX_FILE, JSON.stringify({ to: mail.to, subject: mail.subject, text: mail.text }) + '\n');
      if (this.env.NODE_ENV !== 'test') this.logger.log(`[console email] to=${mail.to} subject="${mail.subject}"\n${mail.text}`);
      return;
    }
    await this.transport.sendMail({ from: this.env.EMAIL_FROM, ...mail });
  }

  link(path: string, token: string): string {
    const url = new URL(path, this.env.WEB_ORIGIN);
    url.searchParams.set('token', token);
    return url.toString();
  }
}
