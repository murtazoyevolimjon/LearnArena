import crypto from 'node:crypto';
import { CODE_LENGTH, type CodeChannel } from '@learnarena/shared';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { AppError, unauthorized } from '../../common/errors';
import { prisma } from '../../infra/prisma';
import { sendMail } from '../../infra/mailer';
import { sendTelegramMessage } from '../../infra/telegram';

export const CODE_TTL_MS = 10 * 60_000; // kod 10 daqiqa amal qiladi
export const RESEND_COOLDOWN_MS = 60_000; // yangi kod so'rash oralig'i
/** Bitta kodga urinishlar soni: 5/1 000 000 = 0.0005% ehtimol bilan topiladi. */
const MAX_ATTEMPTS: Record<CodeChannel, number> = { EMAIL: 5, TELEGRAM: 5 };

/**
 * Kod HMAC bilan hashlanadi (maxfiy kalit bilan). Kod bo'sh joyi kichik, oddiy hash bo'lsa
 * DB sizib chiqqanda bir zumda topilardi, HMAC kalitsiz topib bo'lmaydi.
 */
const hashCode = (userId: string, code: string) =>
  crypto.createHmac('sha256', env.JWT_REFRESH_SECRET).update(`${userId}:${code}`).digest('hex');

const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

const INVALID = () => unauthorized('Kod noto\'g\'ri yoki muddati tugagan', 'INVALID_CODE');

interface Recipient {
  id: string;
  email: string | null;
  telegramId: string | null;
}

/** Kodni tanlangan kanal orqali yuboradi. */
async function deliver(user: Recipient, channel: CodeChannel, code: string) {
  const minutes = CODE_TTL_MS / 60_000;
  if (channel === 'TELEGRAM') {
    await sendTelegramMessage(
      user.telegramId!,
      `LearnArena tasdiqlash kodi: ${code}\n\nKod ${minutes} daqiqa amal qiladi. Uni hech kimga bermang.\n` +
        `Agar bu so'rovni siz yubormagan bo'lsangiz, e'tiborsiz qoldiring.`,
    );
  } else {
    await sendMail({
      to: user.email!,
      subject: `LearnArena tasdiqlash kodi: ${code}`,
      text:
        `Sizning LearnArena tasdiqlash kodingiz: ${code}\n\n` +
        `Kod ${minutes} daqiqa amal qiladi. Uni hech kimga bermang.\n` +
        `Agar bu so'rovni siz yubormagan bo'lsangiz, xatni e'tiborsiz qoldiring.`,
    });
  }
}

/**
 * Foydalanuvchiga yangi kod yuboradi, eskilarini bekor qiladi. Telegram uchun `telegramId` bo'lishi shart
 * (hisob botga ulangan bo'lsin), buni chaqiruvchi tekshiradi.
 * `strict: false` (login/register): yaqinda yuborilgan kod hali amal qilsa, qayta yubormaymiz
 * (sahifani yangilab qayta kirganda foydalanuvchi spam olmasin va 429 ko'rmasin).
 * `strict: true` (qo'lda "qayta yuborish"): cooldown bo'lsa rad etadi.
 */
export async function sendLoginCode(user: Recipient, channel: CodeChannel, opts: { strict: boolean }) {
  const last = await prisma.verificationCode.findFirst({ where: { userId: user.id }, orderBy: { createdAt: 'desc' } });
  if (last && Date.now() - last.createdAt.getTime() < RESEND_COOLDOWN_MS) {
    const stillValid =
      !last.consumedAt && last.expiresAt.getTime() > Date.now() && last.attempts < MAX_ATTEMPTS[last.channel as CodeChannel];
    if (opts.strict) {
      const retryAfter = Math.ceil((RESEND_COOLDOWN_MS - (Date.now() - last.createdAt.getTime())) / 1000);
      throw new AppError(429, 'CODE_COOLDOWN', `Yangi kod uchun ${retryAfter} soniya kuting`, { retryAfter });
    }
    if (stillValid) return;
  }

  await prisma.verificationCode.updateMany({ where: { userId: user.id, consumedAt: null }, data: { consumedAt: new Date() } });

  const length = CODE_LENGTH[channel];
  const code = String(crypto.randomInt(0, 10 ** length)).padStart(length, '0');
  await prisma.verificationCode.create({
    data: { userId: user.id, channel, codeHash: hashCode(user.id, code), expiresAt: new Date(Date.now() + CODE_TTL_MS) },
  });

  try {
    await deliver(user, channel, code);
  } catch (err) {
    logger.error({ err: (err as Error).message, channel }, 'Kodni yuborib bo\'lmadi');
    throw new AppError(502, 'DELIVERY_FAILED', 'Kodni yuborib bo\'lmadi. Birozdan keyin qayta urinib ko\'ring.');
  }
}

/** Kodni tekshiradi va "iste'mol qiladi" (bir marta ishlatiladi). Muvaffaqiyatsiz bo'lsa INVALID_CODE tashlaydi. */
export async function consumeCode(userId: string, code: string) {
  const rec = await prisma.verificationCode.findFirst({
    where: { userId, consumedAt: null },
    orderBy: { createdAt: 'desc' },
  });
  if (!rec || rec.expiresAt.getTime() < Date.now() || rec.attempts >= MAX_ATTEMPTS[rec.channel as CodeChannel]) throw INVALID();

  if (!safeEqual(hashCode(userId, code), rec.codeHash)) {
    await prisma.verificationCode.update({ where: { id: rec.id }, data: { attempts: { increment: 1 } } });
    throw INVALID();
  }

  // Atomik band qilish: bir kodni ikki parallel so'rov ishlata olmaydi
  const claimed = await prisma.verificationCode.updateMany({
    where: { id: rec.id, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  if (claimed.count !== 1) throw INVALID();
}
