import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { LoginInput, RegisterInput, Role, UserDto } from '@learnarena/shared';
import { env, isTest } from '../../config/env';
import { conflict, forbidden, unauthorized } from '../../common/errors';
import { prisma } from '../../infra/prisma';
import { hashToken, signAccessToken, signRefreshToken, verifyRefreshToken } from './tokens';

// Testlarda bcrypt sekin bo'lmasligi uchun past cost; productionda 12.
const BCRYPT_COST = isTest ? 4 : 12;

/**
 * Parallel refresh so'rovlari (ikki tab, qayta urinish) odatiy holat. Yaqinda aylantirilgan
 * tokenning qayta ishlatilishini o'g'irlik deb hisoblamaymiz, faqat rad etamiz.
 */
const REFRESH_REUSE_GRACE_MS = 10_000;

// Foydalanuvchi topilmaganda ham bcrypt ishlatamiz: javob vaqti emailning mavjudligini oshkor qilmasin.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_COST);

interface UserRow {
  id: string;
  email: string;
  username: string;
  role: string;
  locale: string;
  createdAt: Date;
}

export const toUserDto = (u: UserRow): UserDto => ({
  id: u.id,
  email: u.email,
  username: u.username,
  role: u.role as Role,
  locale: u.locale,
  createdAt: u.createdAt.toISOString(),
});

/** Prisma unique-constraint xatosini (P2002) foydalanuvchiga tushunarli 409 ga aylantiradi. */
export function mapUniqueError(err: unknown): never {
  const e = err as { code?: string; meta?: { target?: string[] | string } };
  if (e?.code === 'P2002') {
    const target = String(e.meta?.target ?? '');
    if (target.includes('email')) throw conflict('Bu email allaqachon ro\'yxatdan o\'tgan', { field: 'email' });
    if (target.includes('username')) throw conflict('Bu foydalanuvchi nomi band', { field: 'username' });
    throw conflict('Bunday yozuv allaqachon mavjud');
  }
  throw err;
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

export async function register(input: RegisterInput) {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  let user;
  try {
    user = await prisma.user.create({
      data: { email: input.email, username: input.username, passwordHash },
    });
  } catch (err) {
    mapUniqueError(err);
  }
  const tokens = await issueTokens(user!);
  return { user: toUserDto(user!), ...tokens };
}

export async function login(input: LoginInput) {
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  const ok = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw unauthorized('Email yoki parol noto\'g\'ri', 'INVALID_CREDENTIALS');
  if (user.isBlocked) throw forbidden('Hisobingiz bloklangan', 'ACCOUNT_BLOCKED');

  const tokens = await issueTokens(user);
  return { user: toUserDto(user), ...tokens };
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
