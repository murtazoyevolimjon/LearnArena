import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  CODE_LENGTH,
  identifierChannel,
  type CodeChannel,
  type CodeRequiredResponse,
  type LoginInput,
  type RegisterInput,
  type Role,
  type UserDto,
  type VerifyCodeInput,
} from '@learnarena/shared';
import { env, isTest } from '../../config/env';
import { AppError, conflict, forbidden, unauthorized } from '../../common/errors';
import { prisma } from '../../infra/prisma';
import { handleCandidate } from './handle';
import { consumeCode, sendLoginCode } from './otp';
import { createTelegramLink } from './telegramLink';
import { hashToken, signAccessToken, signRefreshToken, verifyRefreshToken } from './tokens';

// Testlarda bcrypt sekin bo'lmasligi uchun past cost; productionda 12.
const BCRYPT_COST = isTest ? 4 : 12;

/**
 * Parallel refresh so'rovlari (ikki tab, qayta urinish) odatiy holat. Yaqinda aylantirilgan
 * tokenning qayta ishlatilishini o'g'irlik deb hisoblamaymiz, faqat rad etamiz.
 */
const REFRESH_REUSE_GRACE_MS = 10_000;

// Foydalanuvchi topilmaganda ham bcrypt ishlatamiz: javob vaqti identifikatorning mavjudligini oshkor qilmasin.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_COST);

interface UserRow {
  id: string;
  email: string | null;
  telegramUsername: string | null;
  telegramId: string | null;
  username: string;
  handle: string;
  role: string;
  locale: string;
  createdAt: Date;
}

export const toUserDto = (u: UserRow): UserDto => ({
  id: u.id,
  email: u.email,
  telegramUsername: u.telegramUsername,
  username: u.username,
  handle: u.handle,
  role: u.role as Role,
  locale: u.locale,
  createdAt: u.createdAt.toISOString(),
});

/** Prisma unique-constraint xatosini (P2002) foydalanuvchiga tushunarli 409 ga aylantiradi. */
export function mapUniqueError(err: unknown): never {
  const e = err as { code?: string; meta?: { target?: string[] | string } };
  if (e?.code === 'P2002') {
    const target = ([] as string[]).concat(e.meta?.target ?? []);
    if (target.includes('email')) throw conflict('Bu email allaqachon ro\'yxatdan o\'tgan', { field: 'email' });
    if (target.includes('telegramUsername') || target.includes('telegramId')) {
      throw conflict('Bu Telegram username allaqachon ro\'yxatdan o\'tgan', { field: 'email' });
    }
    if (target.includes('handle')) throw conflict('Bu @handle band', { field: 'handle' });
    throw conflict('Bunday yozuv allaqachon mavjud');
  }
  throw err;
}

const findByIdentifier = (identifier: string) =>
  prisma.user.findUnique({
    where: identifierChannel(identifier) === 'EMAIL' ? { email: identifier } : { telegramUsername: identifier },
  });

/**
 * Tanlangan kanalga kod yuboradi va mijozga "endi kodni kiriting" javobini tayyorlaydi.
 * Telegram hisobi botga hali ulanmagan bo'lsa, kod yuborib bo'lmaydi: ulash havolasi qaytariladi,
 * foydalanuvchi "Start" bosgach bot kodni o'zi yuboradi (modules/telegram/bot.ts).
 */
async function requestCode(user: UserRow, channel: CodeChannel): Promise<CodeRequiredResponse> {
  const identifier = (channel === 'EMAIL' ? user.email : user.telegramUsername)!;
  const base = { codeRequired: true as const, identifier, channel, codeLength: CODE_LENGTH[channel] };

  if (channel === 'TELEGRAM' && !user.telegramId) {
    return { ...base, telegramLink: await createTelegramLink(user.id) };
  }
  await sendLoginCode(user, channel, { strict: false });
  return base;
}

async function issueTokens(user: { id: string; role: string }, familyId?: string) {
  const fam = familyId ?? crypto.randomUUID();
  const refreshToken = signRefreshToken({ sub: user.id, fam, jti: crypto.randomUUID() });
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      familyId: fam,
      tokenHash: hashToken(refreshToken),
      expiresAt: new Date(Date.now() + env.REFRESH_TTL_DAYS * 86_400_000),
    },
  });
  return { accessToken: signAccessToken({ sub: user.id, role: user.role as Role }), refreshToken };
}

/**
 * Ro'yxatdan o'tish 1-qadam: hisob yaratiladi (tasdiqlanmagan), kod yuboriladi (email) yoki
 * botni ochish havolasi qaytariladi (Telegram). Token berilmaydi: u faqat kod tasdiqlangandan keyin beriladi.
 */
export async function register(input: RegisterInput): Promise<CodeRequiredResponse> {
  const channel: CodeChannel = input.telegram ? 'TELEGRAM' : 'EMAIL';
  const contact = input.telegram ? { telegramUsername: input.telegram } : { email: input.email };
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  const existing = await findByIdentifier((input.telegram ?? input.email)!);

  let user;
  try {
    if (!existing) {
      // @handle ism asosida yaratiladi; band bo'lsa (noyoblik xatosi) tasodifiy son bilan qayta uriniladi
      for (let attempt = 0; ; attempt++) {
        try {
          user = await prisma.user.create({
            data: { username: input.username, handle: handleCandidate(input.username, attempt), passwordHash, ...contact },
          });
          break;
        } catch (err) {
          const e = err as { code?: string; meta?: { target?: string[] | string } };
          const handleTaken = e?.code === 'P2002' && ([] as string[]).concat(e.meta?.target ?? []).includes('handle');
          if (!handleTaken || attempt >= 7) throw err;
        }
      }
    } else if (!existing.verifiedAt) {
      // Tasdiqlanmagan hisob: boshqa birov identifikatorni egallab olib qo'ymasligi uchun qayta
      // ro'yxatdan o'tishga ruxsat beramiz (yangi nom/parol yoziladi). Hisobga baribir faqat
      // email/Telegram'ning haqiqiy egasi kod orqali kira oladi.
      user = await prisma.user.update({ where: { id: existing.id }, data: { username: input.username, passwordHash } });
    } else {
      throw conflict(
        channel === 'EMAIL' ? 'Bu email allaqachon ro\'yxatdan o\'tgan' : 'Bu Telegram username allaqachon ro\'yxatdan o\'tgan',
        { field: 'email' },
      );
    }
  } catch (err) {
    mapUniqueError(err);
  }
  return requestCode(user!, channel);
}

/**
 * Kirish: parol tekshiriladi. Hisob tasdiqlangan bo'lsa (ro'yxatdan o'tishda kod kiritilgan) darhol
 * tokenlar beriladi, kod so'ralmaydi. Hali tasdiqlanmagan hisob uchun kod yuboriladi: aks holda
 * birovning email/Telegram'i bilan ochilgan hisobga egasi bo'lmagan odam kirib olardi.
 */
export async function login(input: LoginInput) {
  const user = await findByIdentifier(input.identifier);
  const ok = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw unauthorized('Email/Telegram yoki parol noto\'g\'ri', 'INVALID_CREDENTIALS');
  if (user.isBlocked) throw forbidden('Hisobingiz bloklangan', 'ACCOUNT_BLOCKED');

  if (!user.verifiedAt) return requestCode(user, identifierChannel(input.identifier));

  const tokens = await issueTokens(user);
  return { user: toUserDto(user), ...tokens };
}

/** 2-qadam (kirish va ro'yxatdan o'tish uchun umumiy): kod to'g'ri bo'lsa tokenlar beriladi. */
export async function verifyCode(input: VerifyCodeInput) {
  const user = await findByIdentifier(input.identifier);
  // Mavjud bo'lmagan identifikator uchun ham xuddi shu xato: bor-yo'qligi oshkor bo'lmasin
  if (!user) throw unauthorized('Kod noto\'g\'ri yoki muddati tugagan', 'INVALID_CODE');
  if (user.isBlocked) throw forbidden('Hisobingiz bloklangan', 'ACCOUNT_BLOCKED');

  await consumeCode(user.id, input.code);

  // Kod shu kanalga kelgani uchun, uni kiritgan odam egasi: hisobni tasdiqlangan deb belgilaymiz
  const verified = user.verifiedAt ? user : await prisma.user.update({ where: { id: user.id }, data: { verifiedAt: new Date() } });

  const tokens = await issueTokens(verified);
  return { user: toUserDto(verified), ...tokens };
}

/**
 * Kodni qayta yuborish. Hisob mavjudmi, bloklanganmi, botga ulanganmi, cooldown bormi, bularning
 * hech biri tashqariga bildirilmaydi (har doim "muvaffaqiyatli"), ro'yxatni aniqlab bo'lmasin.
 */
export async function resendCode(identifier: string) {
  const user = await findByIdentifier(identifier);
  if (!user || user.isBlocked) return;
  const channel = identifierChannel(identifier);
  if (channel === 'TELEGRAM' && !user.telegramId) return; // avval botni ochishi kerak
  try {
    await sendLoginCode(user, channel, { strict: true });
  } catch (err) {
    if (err instanceof AppError && err.code === 'CODE_COOLDOWN') return;
    throw err;
  }
}

/** Refresh tokenni aylantiradi (rotation): eskisi bekor qilinadi, yangisi beriladi. */
export async function refresh(rawToken: string | undefined) {
  if (!rawToken) throw unauthorized('Sessiya topilmadi', 'REFRESH_INVALID');
  verifyRefreshToken(rawToken); // imzo va muddat

  const record = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(rawToken) } });
  if (!record) throw unauthorized('Sessiya yaroqsiz, qaytadan kiring', 'REFRESH_INVALID');

  if (record.revokedAt) {
    // Bekor qilingan token qayta ko'rindi: o'g'irlangan bo'lishi mumkin, butun oilani bekor qilamiz.
    if (Date.now() - record.revokedAt.getTime() > REFRESH_REUSE_GRACE_MS) {
      await prisma.refreshToken.updateMany({
        where: { familyId: record.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    throw unauthorized('Sessiya yaroqsiz, qaytadan kiring', 'REFRESH_INVALID');
  }
  if (record.expiresAt.getTime() < Date.now()) throw unauthorized('Sessiya tugagan', 'REFRESH_INVALID');

  // Atomik "band qilish": parallel so'rovlardan faqat bittasi count === 1 oladi.
  const claimed = await prisma.refreshToken.updateMany({
    where: { id: record.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (claimed.count !== 1) throw unauthorized('Sessiya yaroqsiz, qaytadan kiring', 'REFRESH_INVALID');

  const user = await prisma.user.findUnique({ where: { id: record.userId } });
  if (!user || user.isBlocked) {
    await prisma.refreshToken.updateMany({
      where: { familyId: record.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    throw unauthorized('Sessiya yaroqsiz', 'REFRESH_INVALID');
  }

  const tokens = await issueTokens(user, record.familyId);
  return { user: toUserDto(user), ...tokens };
}

/** Chiqish: shu qurilmadagi sessiya zanjirini (oilani) bekor qiladi. Xato bo'lsa ham jim o'tadi. */
export async function logout(rawToken: string | undefined) {
  if (!rawToken) return;
  const record = await prisma.refreshToken.findUnique({ where: { tokenHash: hashToken(rawToken) } });
  if (!record) return;
  await prisma.refreshToken.updateMany({
    where: { familyId: record.familyId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
