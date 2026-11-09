import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import type { Role } from '@learnarena/shared';
import { env } from '../../config/env';
import { unauthorized } from '../../common/errors';

export interface AccessPayload {
  sub: string;
  role: Role;
}
export interface RefreshPayload {
  sub: string;
  fam: string; // token oilasi (rotation zanjiri)
  jti: string;
}

export const signAccessToken = (p: AccessPayload) =>
  jwt.sign(p, env.JWT_ACCESS_SECRET, { expiresIn: `${env.ACCESS_TTL_MIN}m`, algorithm: 'HS256' });

export const signRefreshToken = (p: RefreshPayload) =>
  jwt.sign(p, env.JWT_REFRESH_SECRET, { expiresIn: `${env.REFRESH_TTL_DAYS}d`, algorithm: 'HS256' });

export function verifyAccessToken(token: string): AccessPayload {
  try {
    return jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] }) as AccessPayload;
  } catch (e) {
    // Klient shu kod bo'yicha refresh qilishni boshlaydi
    if (e instanceof jwt.TokenExpiredError) throw unauthorized('Token muddati tugagan', 'TOKEN_EXPIRED');
    throw unauthorized('Token yaroqsiz', 'TOKEN_INVALID');
  }
}

export function verifyRefreshToken(token: string): RefreshPayload {
  try {
    return jwt.verify(token, env.JWT_REFRESH_SECRET, { algorithms: ['HS256'] }) as RefreshPayload;
  } catch {
    throw unauthorized('Sessiya yaroqsiz, qaytadan kiring', 'REFRESH_INVALID');
  }
}

/** DB'da refresh tokenning o'zi emas, SHA-256 hashi saqlanadi (baza sizib chiqsa ham token ishlamaydi). */
export const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
