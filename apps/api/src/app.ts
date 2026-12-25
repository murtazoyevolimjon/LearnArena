import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import swaggerUi from 'swagger-ui-express';
import { env, isProd } from './config/env';
import { logger } from './config/logger';
import { openApiSpec } from './config/swagger';
import { errorHandler, notFoundHandler } from './common/errorHandler';
import { globalLimiter } from './common/rateLimit';
import { adminRouter } from './modules/admin/routes';
import { authRouter } from './modules/auth/routes';
import { meRouter } from './modules/users/routes';
import { contentRouter } from './modules/content/routes';
import { flashcardsRouter } from './modules/flashcards/routes';
import { practiceRouter } from './modules/practice/routes';
import { progressRouter } from './modules/progress/routes';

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
  api.use(contentRouter); // GET /topics, /questions, /questions/:id
  api.use('/flashcards', flashcardsRouter);
  api.use('/practice', practiceRouter);
  api.use('/progress', progressRouter);
  api.use('/admin', adminRouter); // ichida: authenticate -> requireRole(ADMIN)
  app.use('/api/v1', api);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
