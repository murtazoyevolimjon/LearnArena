import { logger } from '../../config/logger';
import { env } from '../../config/env';
import { prisma } from '../../infra/prisma';
import { sendTelegramMessage, telegramApi } from '../../infra/telegram';
import { sendLoginCode } from '../auth/otp';
import { hashToken } from '../auth/tokens';

export interface TelegramUpdate {
  update_id: number;
  message?: {
    text?: string;
    chat: { id: number; type: string };
    from?: { id: number; username?: string };
  };
}

const reply = (chatId: string, text: string) =>
  sendTelegramMessage(chatId, text).catch((err) => logger.warn({ err: err.message }, 'Telegram javobi yuborilmadi'));

/**
 * Botga kelgan bitta xabarni qayta ishlaydi. Asosiy vazifa: `/start <token>`.
 *
 * Xavfsizlik: havola tokeni ro'yxatdan o'tishda yaratilgan hisobga tegishli. Bot "Start" bosgan odamning
 * Telegram username'i hisobda ko'rsatilgan username bilan MOS kelishini tekshiradi. Aks holda birov
 * boshqaning username'i bilan ro'yxatdan o'tib, havolani o'z akkauntida ochib, uni o'ziga ulab olardi.
 */
export async function handleUpdate(update: TelegramUpdate) {
  const msg = update.message;
  // Faqat shaxsiy suhbat va matnli xabarlar
  if (!msg?.text || msg.chat.type !== 'private' || !msg.from) return;

  const chatId = String(msg.chat.id);
  const [command, payload] = msg.text.trim().split(/\s+/);

  if (command !== '/start') {
    await reply(chatId, 'Salom! Men LearnArena tasdiqlash botiman. Kirish kodini olish uchun saytdagi havola orqali kiring.');
    return;
  }
  if (!payload) {
    await reply(chatId, 'Salom! Men LearnArena botiman. Ro\'yxatdan o\'tish yoki kirish uchun saytda Telegram username\'ingizni kiriting, so\'ng u yerda chiqqan havolani oching.');
    return;
  }

  const link = await prisma.telegramLink.findUnique({ where: { tokenHash: hashToken(payload) } });
  if (!link || link.consumedAt || link.expiresAt.getTime() < Date.now()) {
    await reply(chatId, 'Bu havola eskirgan yoki ishlatilgan. Saytga qaytib, qaytadan urinib ko\'ring.');
    return;
  }

  const user = await prisma.user.findUnique({ where: { id: link.userId } });
  if (!user || user.isBlocked) {
    await reply(chatId, 'Hisob topilmadi.');
    return;
  }

  const fromUsername = msg.from.username?.toLowerCase();
  if (!fromUsername || fromUsername !== user.telegramUsername) {
    await reply(
      chatId,
      `Bu havola @${user.telegramUsername} username\'i uchun yaratilgan. ` +
        (fromUsername ? `Sizning username\'ingiz: @${fromUsername}.` : 'Telegram profilingizda username o\'rnatilmagan.'),
    );
    return;
  }

  const taken = await prisma.user.findUnique({ where: { telegramId: chatId } });
  if (taken && taken.id !== user.id) {
    await reply(chatId, 'Bu Telegram akkaunt boshqa LearnArena hisobiga ulangan.');
    return;
  }

  // Atomik: havola faqat bir marta ishlaydi
  const claimed = await prisma.telegramLink.updateMany({ where: { id: link.id, consumedAt: null }, data: { consumedAt: new Date() } });
  if (claimed.count !== 1) return;

  const linked = await prisma.user.update({ where: { id: user.id }, data: { telegramId: chatId } });
  try {
    await sendLoginCode(linked, 'TELEGRAM', { strict: false });
    await reply(chatId, 'Telegram ulandi ✅ Yuqoridagi kodni saytdagi maydonga kiriting.');
  } catch (err) {
    logger.error({ err: (err as Error).message }, 'Bot kod yubora olmadi');
    await reply(chatId, 'Kodni yuborishda xatolik. Saytda "Kodni qayta yuborish" ni bosing.');
  }
}

let running = false;

/**
 * Long polling: Telegram'dan yangilanishlarni o'zimiz so'raymiz. Ochiq (HTTPS) manzil kerak emas,
 * shuning uchun lokal kompyuterda ham ishlaydi. Faqat BITTA API instansiyasida yoqing
 * (bir nechta bo'lsa Telegram 409 qaytaradi); katta masshtabda webhook'ga o'tiladi.
 */
export async function startTelegramBot() {
  if (!env.TELEGRAM_BOT_TOKEN) {
    logger.warn('TELEGRAM_BOT_TOKEN yo\'q: Telegram orqali kirish o\'chiq');
    return;
  }
  try {
    const me = await telegramApi<{ username: string }>('getMe');
    await telegramApi('deleteWebhook'); // webhook yoqilgan bo'lsa getUpdates ishlamaydi
    logger.info(`Telegram bot ishga tushdi: @${me.username}`);
  } catch (err) {
    logger.error({ err: (err as Error).message }, 'Telegram bot ishga tushmadi (token to\'g\'rimi?)');
    return;
  }

  running = true;
  let offset = 0;
  void (async () => {
    while (running) {
      try {
        const updates = await telegramApi<TelegramUpdate[]>(
          'getUpdates',
          { offset, timeout: 25, allowed_updates: ['message'] },
          40_000,
        );
        for (const u of updates) {
          offset = u.update_id + 1;
          await handleUpdate(u).catch((err) => logger.error({ err: err.message }, 'Telegram yangilanishida xato'));
        }
      } catch (err) {
        if (!running) break;
        logger.warn({ err: (err as Error).message }, 'getUpdates xatosi, 5 soniyadan keyin qayta');
        await new Promise((r) => setTimeout(r, 5000));
      }
    }
  })();
}

export const stopTelegramBot = () => {
  running = false;
};
