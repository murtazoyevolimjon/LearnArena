import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodTypeAny, z } from 'zod';
import { env } from '../config/env';
import { AppError, forbidden } from './errors';

/** Express 4 async handlerlardagi xatolarni errorHandler'ga uzatadi. */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>): RequestHandler =>
  (req, res, next) => {
    fn(req, res, next).catch(next);
  };

/** req.body ni Zod sxemasi bilan tekshiradi va tozalangan qiymat bilan almashtiradi. */
export const validateBody =
  <S extends ZodTypeAny>(schema: S): RequestHandler =>
  (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      return next(
        new AppError(400, 'VALIDATION_ERROR', 'Kiritilgan ma\'lumotlar noto\'g\'ri', result.error.flatten().fieldErrors),
      );
    }
    req.body = result.data as z.infer<S>;
    next();
  };

/**
 * Cookie asosidagi endpointlar (refresh/logout) uchun CSRF himoyasi:
 * brauzer Origin sarlavhasini yuborsa, u ruxsat etilganlar ro'yxatida bo'lishi shart.
 */
export const requireAllowedOrigin: RequestHandler = (req, _res, next) => {
  const origin = req.headers.origin;
  if (origin && !env.CORS_ORIGINS.includes(origin)) return next(forbidden('Origin ruxsat etilmagan', 'BAD_ORIGIN'));
  next();
};
