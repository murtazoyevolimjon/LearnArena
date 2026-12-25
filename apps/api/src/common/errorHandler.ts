import type { ErrorRequestHandler, RequestHandler } from 'express';
import { logger } from '../config/logger';
import { AppError } from './errors';

export const notFoundHandler: RequestHandler = (_req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Yo\'l topilmadi' } });
};

// Express xato middleware'i 4 ta argumentni talab qiladi (next ishlatilmasa ham).
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler: ErrorRequestHandler = (err, req, res, _next) => {
  if (err instanceof AppError) {
    return res
      .status(err.status)
      .json({ error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) } });
  }

  // Noto'g'ri JSON body (body-parser)
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'BAD_JSON', message: 'JSON formati noto\'g\'ri' } });
  }
  if (err?.type === 'entity.too.large') {
    return res.status(413).json({ error: { code: 'TOO_LARGE', message: 'So\'rov hajmi juda katta' } });
  }
  // multer (fayl yuklash) xatolari
  if (err?.name === 'MulterError') {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: { code: 'TOO_LARGE', message: 'Fayl juda katta (eng ko\'pi 10 MB)' } });
    }
    return res.status(400).json({ error: { code: 'BAD_UPLOAD', message: 'Faylni yuklashda xatolik. Faqat bitta fayl yuboring.' } });
  }

  // Kutilmagan xato: tafsilotni faqat logga yozamiz, mijozga ichki ma'lumot bermaymiz.
  logger.error({ err, path: req.path }, 'Kutilmagan xato');
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Serverda xatolik yuz berdi' } });
};
