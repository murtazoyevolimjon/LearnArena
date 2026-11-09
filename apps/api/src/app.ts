import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { Role } from '@learnarena/shared';
import { env, isProd } from './config/env';
import { logger } from './config/logger';
import { openApiSpec } from './config/swagger';
import { errorHandler, notFoundHandler } from './common/errorHandler';
import { globalLimiter } from './common/rateLimit';
import { authenticate, requireRole } from './modules/auth/middleware';
import { authRouter } from './modules/auth/routes';
import { meRouter } from './modules/users/routes';

export function createApp() {
  const app = express();

  // Reverse proxy ortida (nginx, Render, ...) haqiqiy IP rate limit uchun kerak
  if (isProd) app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/api/v1/health' } }));

  // Swagger UI inline skriptlar ishlatadi, shuning uchun CSP faqat /docs uchun o'chirilgan.
  // Hujjatlar productionda ham ochiq (ichida maxfiy narsa yo'q).
  app.use('/docs', helmet({ contentSecurityPolicy: false }), swaggerUi.serve, swaggerUi.setup(openApiSpec));
  app.get('/docs.json', (_req, res) => res.json(openApiSpec));

  app.use(helmet());
  app.use(
    cors({
      // Faqat ruxsat etilgan originlar; credentials cookie uchun kerak
      origin: (origin, cb) => cb(null, !origin || env.CORS_ORIGINS.includes(origin)),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '100kb' })); // PDF yuklash multipart bo'ladi va alohida route'da
  app.use(cookieParser());
  app.use(globalLimiter);

  const api = express.Router();
  api.get('/health', (_req, res) => res.json({ status: 'ok' }));
  api.use('/auth', authRouter);
  api.use('/me', meRouter);
  // Admin marshrutlari: har doim authenticate -> requireRole(ADMIN). Keyingi bosqichlarda shu yerga ulanadi.
  const admin = express.Router();
  admin.use(authenticate, requireRole(Role.ADMIN));
  admin.get('/ping', (_req, res) => res.json({ ok: true }));
  api.use('/admin', admin);
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
