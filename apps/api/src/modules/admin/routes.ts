import { Router } from 'express';
import { Role } from '@learnarena/shared';
import { authenticate, requireRole } from '../auth/middleware';
import { importsRouter } from './imports';
import { adminQuestionsRouter, aiStatusHandler } from './questions';

/**
 * Hamma admin marshrutlari: HAR DOIM authenticate -> requireRole(ADMIN).
 * Bu router'ga qo'shilgan har qanday yo'l avtomatik himoyalangan bo'ladi.
 */
export const adminRouter = Router();
adminRouter.use(authenticate, requireRole(Role.ADMIN));

adminRouter.get('/ping', (_req, res) => res.json({ ok: true }));
adminRouter.get('/ai/status', aiStatusHandler);
adminRouter.use(adminQuestionsRouter); // /questions, /ai/suggest
adminRouter.use('/imports', importsRouter);
