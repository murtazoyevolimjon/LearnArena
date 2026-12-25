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

const validationError = (error: z.ZodError) =>
  new AppError(400, 'VALIDATION_ERROR', 'Kiritilgan ma\'lumotlar noto\'g\'ri', error.flatten().fieldErrors);

/** req.body ni Zod sxemasi bilan tekshiradi va tozalangan qiymat bilan almashtiradi. */
export const validateBody =
  <S extends ZodTypeAny>(schema: S): RequestHandler =>
  (req, _res, next) => {
    const result = schema.safeParse(req.body);
    if (!result.success) return next(validationError(result.error));
    req.body = result.data as z.infer<S>;
    next();
  };

/**
 * Query-parametrlarni tekshiradi (satrlarni son/massivga aylantiradi). Natija `res.locals.query` da:
 * Express'ning `req.query` ni qayta yozmaymiz, u turlari bo'yicha qat'iy emas.
 */
export const validateQuery =
  <S extends ZodTypeAny>(schema: S): RequestHandler =>
  (req, res, next) => {
    const result = schema.safeParse(req.query);
    if (!result.success) return next(validationError(result.error));
    res.locals.query = result.data as z.infer<S>;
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
