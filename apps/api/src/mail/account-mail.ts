import { Injectable } from '@nestjs/common';
import { createTransport } from 'nodemailer';

@Injectable()
export class AccountMail {
  private readonly smtp = createTransport({
    host: process.env.SMTP_HOST ?? '127.0.0.1',
    port: Number(process.env.SMTP_PORT ?? 1025),
    secure: false, connectionTimeout: 3000, greetingTimeout: 3000, socketTimeout: 5000,
  });

  async send(to: string, subject: string, text: string) {
    await this.smtp.sendMail({ from: 'Gather <accounts@gather.test>', to, subject, text });
  }
}
