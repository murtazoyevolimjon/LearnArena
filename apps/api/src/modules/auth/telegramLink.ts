import crypto from 'node:crypto';
import { prisma } from '../../infra/prisma';
import { getBotUsername } from '../../infra/telegram';
import { hashToken } from './tokens';

const LINK_TTL_MS = 30 * 60_000; // havola 30 daqiqa amal qiladi

/**
 * Hisobni Telegram botga ulash uchun havola yasaydi: https://t.me/<bot>?start=<token>.
 * Foydalanuvchi "Start" bosganda bot tokenni qabul qiladi va chat ID ni hisobga bog'laydi.
 * Token tasodifiy, DB'da faqat hashi turadi; eski havolalar bekor qilinadi.
 */
export async function createTelegramLink(userId: string): Promise<string> {
  const botName = await getBotUsername(); // Telegram sozlanmagan bo'lsa 503 tashlaydi
  const token = crypto.randomBytes(24).toString('base64url'); // 32 belgi, /start payload uchun mos

  await prisma.telegramLink.updateMany({ where: { userId, consumedAt: null }, data: { consumedAt: new Date() } });
  await prisma.telegramLink.create({
    data: { userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + LINK_TTL_MS) },
  });
  return `https://t.me/${botName}?start=${token}`;
}
