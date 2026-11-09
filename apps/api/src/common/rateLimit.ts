import rateLimit, { type Options } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { isTest } from '../config/env';
import { redis } from '../infra/redis';

/**
 * Rate limiter fabrikasi. Redis bor bo'lsa, hisoblagich umumiy (bir nechta API instansiyasi
 * bitta limitni bo'lishadi), aks holda xotirada.
 */
export function createLimiter(name: string, opts: { windowMs: number; limit: number; message?: string }) {
  const config: Partial<Options> = {
    windowMs: opts.windowMs,
    limit: opts.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => isTest,
    handler: (_req, res) => {
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: opts.message ?? 'Juda ko\'p so\'rov. Birozdan keyin urinib ko\'ring.' },
      });
    },
  };
  if (redis) {
    config.store = new RedisStore({
      prefix: `rl:${name}:`,
      sendCommand: (...args: string[]) => redis!.call(args[0]!, ...args.slice(1)) as Promise<any>,
    });
  }
  return rateLimit(config);
}

export const globalLimiter = createLimiter('global', { windowMs: 60_000, limit: 300 });

// Brute-force himoyasi: login/register uchun qattiq limit
export const authLimiter = createLimiter('auth', {
  windowMs: 15 * 60_000,
  limit: 20,
  message: 'Juda ko\'p urinish. 15 daqiqadan keyin qayta urinib ko\'ring.',
});
