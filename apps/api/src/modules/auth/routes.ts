import { Router, type Response } from 'express';
import { loginSchema, registerSchema } from '@learnarena/shared';
import { isProd, env } from '../../config/env';
import { asyncHandler, requireAllowedOrigin, validateBody } from '../../common/http';
import { authLimiter } from '../../common/rateLimit';
import * as service from './service';

export const REFRESH_COOKIE = 'la_rt';

// Cookie faqat auth endpointlariga yuboriladi (path), JS o'qiy olmaydi (httpOnly).
function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: 'lax',
    path: '/api/v1/auth',
    maxAge: env.REFRESH_TTL_DAYS * 86_400_000,
  });
}
const clearRefreshCookie = (res: Response) => res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth' });

export const authRouter = Router();

authRouter.post(
  '/register',
  authLimiter,
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const { refreshToken, ...body } = await service.register(req.body);
    setRefreshCookie(res, refreshToken);
    res.status(201).json(body);
  }),
);

authRouter.post(
  '/login',
  authLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const { refreshToken, ...body } = await service.login(req.body);
    setRefreshCookie(res, refreshToken);
    res.json(body);
  }),
);

authRouter.post(
  '/refresh',
  requireAllowedOrigin,
  asyncHandler(async (req, res) => {
    try {
      const { refreshToken, ...body } = await service.refresh(req.cookies?.[REFRESH_COOKIE]);
      setRefreshCookie(res, refreshToken);
      res.json(body);
    } catch (err) {
      clearRefreshCookie(res);
      throw err;
    }
  }),
);

authRouter.post(
  '/logout',
  requireAllowedOrigin,
  asyncHandler(async (req, res) => {
    await service.logout(req.cookies?.[REFRESH_COOKIE]);
    clearRefreshCookie(res);
    res.status(204).end();
  }),
);
