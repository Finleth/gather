import { Injectable } from '@nestjs/common';
import { createTransport } from 'nodemailer';
import { renderAccountEmail, type AccountEmail } from './templates/account-email';

@Injectable()
export class AccountMail {
  private readonly smtp = process.env.NODE_ENV === 'production' ? null : createTransport({
    host: process.env.SMTP_HOST ?? '127.0.0.1',
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: false, connectionTimeout: 3000, greetingTimeout: 3000, socketTimeout: 5000,
  });

  constructor() {
    if (!this.smtp && (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM)) {
      throw new Error('Configure Resend with RESEND_API_KEY and MAIL_FROM for production.');
    }
  }

  async send(to: string, message: AccountEmail, deliveryId: string) {
    if (this.smtp) {
      await this.smtp.sendMail({ from: 'Gather <accounts@gather.test>', to, ...renderAccountEmail(message) });
      return;
    }
    const templateId = process.env[`RESEND_TEMPLATE_${message.kind.toUpperCase()}`]?.trim();
    const content = templateId ? {
      template: { id: templateId, variables: 'actionUrl' in message ? { ACTION_URL: message.actionUrl } : {} },
    } : renderAccountEmail(message);
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': deliveryId,
      },
      body: JSON.stringify({ from: `Gather <${process.env.MAIL_FROM}>`, to, ...content }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`Resend returned HTTP ${response.status}`);
    const result = await response.json();
    if (!result?.id) throw new Error('Missing Resend message ID');
  }
}
