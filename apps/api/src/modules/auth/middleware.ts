import type { RequestHandler } from 'express';
import type { Role } from '@learnarena/shared';
import { forbidden, unauthorized } from '../../common/errors';
import { asyncHandler } from '../../common/http';
import { prisma } from '../../infra/prisma';
import { verifyAccessToken } from './tokens';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: { userId: string; role: Role };
    }
  }
}

/**
 * Access tokenni tekshiradi, so'ng foydalanuvchini DB'dan o'qiydi. Shu sabab
 * bloklash va rol o'zgarishi token muddatini kutmasdan darhol kuchga kiradi.
 * (Keyinroq yuklama oshsa, qisqa muddatli Redis keshi qo'shiladi.)
 */
export const authenticate: RequestHandler = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) throw unauthorized();

  const payload = verifyAccessToken(header.slice(7));
  const user = await prisma.user.findUnique({
    where: { id: payload.sub },
    select: { id: true, role: true, isBlocked: true },
  });
  if (!user) throw unauthorized('Foydalanuvchi topilmadi', 'TOKEN_INVALID');
  if (user.isBlocked) throw forbidden('Hisobingiz bloklangan', 'ACCOUNT_BLOCKED');

  req.auth = { userId: user.id, role: user.role as Role };
  next();
});

/** Faqat berilgan rollar uchun. `authenticate` dan keyin ishlatiladi. */
export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.auth || !roles.includes(req.auth.role)) return next(forbidden());
    next();
  };
