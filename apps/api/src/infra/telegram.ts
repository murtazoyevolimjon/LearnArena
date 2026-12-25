import { env, isTest } from '../config/env';
import { AppError } from '../common/errors';

/** Faqat testlar uchun: botdan yuborilgan xabarlar shu yerda yig'iladi. */
export const telegramOutbox: { chatId: string; text: string }[] = [];

export const telegramEnabled = () => isTest || Boolean(env.TELEGRAM_BOT_TOKEN);

/**
 * Telegram Bot API chaqiruvi. Tokenli URL hech qachon loglanmaydi/xatoga qo'shilmaydi.
 * Telegram `ok: false` qaytarsa (masalan foydalanuvchi botni bloklagan) xato tashlaydi.
 */
export async function telegramApi<T>(method: string, body: Record<string, unknown> = {}, timeoutMs = 15_000): Promise<T> {
  const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = (await res.json()) as { ok: boolean; result: T; description?: string };
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description ?? res.status}`);
  return data.result;
}

export async function sendTelegramMessage(chatId: string, text: string): Promise<void> {
  if (isTest) {
    telegramOutbox.push({ chatId, text });
    return;
  }
  await telegramApi('sendMessage', { chat_id: chatId, text });
}

let botUsername: string | null = null;

/** Botning username'i (havola yasash uchun). Bir marta so'raladi va eslab qolinadi. */
export async function getBotUsername(): Promise<string> {
  if (isTest) return 'LearnArenaTestBot';
  if (!env.TELEGRAM_BOT_TOKEN) {
    throw new AppError(503, 'TELEGRAM_UNAVAILABLE', 'Telegram orqali kirish hozircha mavjud emas. Email bilan urinib ko\'ring.');
  }
  botUsername ??= (await telegramApi<{ username: string }>('getMe')).username;
  return botUsername;
}
