import { Router, type Response } from 'express';
import { loginSchema, registerSchema, resendCodeSchema, verifyCodeSchema } from '@learnarena/shared';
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

// Ro'yxatdan o'tish: tokenlar bu yerda berilmaydi, kod yuboriladi (faqat birinchi marta)
authRouter.post(
  '/register',
  authLimiter,
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    res.status(202).json(await service.register(req.body));
  }),
);

authRouter.post(
  '/login',
  authLimiter,
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const result = await service.login(req.body);
    // Tasdiqlangan hisob: darhol sessiya. Tasdiqlanmagan: kod so'raladi (token yo'q).
    if ('refreshToken' in result) {
      const { refreshToken, ...body } = result;
      setRefreshCookie(res, refreshToken);
      res.json(body);
      return;
    }
    res.json(result);
  }),
);

// Kodni tasdiqlash (ro'yxatdan o'tishdan keyin) -> tokenlar
authRouter.post(
  '/verify',
  authLimiter,
  validateBody(verifyCodeSchema),
  asyncHandler(async (req, res) => {
    const { refreshToken, ...body } = await service.verifyCode(req.body);
    setRefreshCookie(res, refreshToken);
    res.json(body);
  }),
);

authRouter.post(
  '/resend',
  authLimiter,
  validateBody(resendCodeSchema),
  asyncHandler(async (req, res) => {
    await service.resendCode(req.body.identifier);
    res.status(204).end();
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
