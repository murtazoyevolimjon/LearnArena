import nodemailer from 'nodemailer';
import { env, isProd, isTest } from '../config/env';
import { logger } from '../config/logger';

export interface Mail {
  to: string;
  subject: string;
  text: string;
}

/** Faqat testlar uchun: yuborilgan xatlar shu yerda yig'iladi. */
export const outbox: Mail[] = [];

const transporter = env.SMTP_HOST
  ? nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: Number(env.SMTP_PORT || 465),
      secure: Number(env.SMTP_PORT || 465) === 465,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    })
  : null;

export async function sendMail(mail: Mail): Promise<void> {
  if (isTest) {
    outbox.push(mail);
    return;
  }
  if (transporter) {
    await transporter.sendMail({ from: env.MAIL_FROM, ...mail });
    return;
  }
  // SMTP sozlanmagan. Rivojlanishda kodni konsolga chiqaramiz, productionda bu xato.
  if (isProd) throw new Error('SMTP sozlanmagan (SMTP_HOST)');
  logger.warn(`[DEV, SMTP yo'q] Xat -> ${mail.to}\n${mail.subject}\n${mail.text}`);
}
