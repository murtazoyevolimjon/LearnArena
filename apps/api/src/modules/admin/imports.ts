import { Router } from 'express';
import multer from 'multer';
import type { Prisma } from '@prisma/client';
import { z } from 'zod';
import { publishImportSchema, type AdminImportDto, type ImportStatus } from '@learnarena/shared';
import { AppError, badRequest, notFound } from '../../common/errors';
import { asyncHandler, validateBody } from '../../common/http';
import { createLimiter } from '../../common/rateLimit';
import { prisma } from '../../infra/prisma';
import { aiEnabled } from '../ai/ai';
import { chunkText } from '../imports/chunk';
import { extractFromFile } from '../imports/extract';
import { fillMissingAnswers, reclassifyTopics, runImport, startInBackground } from '../imports/pipeline';
import { audit } from './audit';

export const importsRouter = Router();

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(), // fayl diskka yozilmaydi: matn olingach xotiradan o'chadi
  limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 10 },
  defParamCharset: 'utf8', // o'zbekcha/kirill fayl nomlari buzilmasin
});

// Yuklash qimmat (fayl tahlili + AI), shuning uchun soatiga cheklov
const importLimiter = createLimiter('import', { windowMs: 3_600_000, limit: 30, message: 'Juda ko\'p fayl yuklandi. Bir soatdan keyin urinib ko\'ring.' });

const bool = (def: boolean) =>
  z
    .enum(['true', 'false'])
    .default(def ? 'true' : 'false')
    .transform((v) => v === 'true');

// multipart maydonlari doim satr bo'lib keladi
const formSchema = z.object({
  // Ixtiyoriy: berilmasa har savolning mavzusini AI o'zi aniqlaydi (AI sozlanmagan bo'lsa majburiy)
  topic: z.preprocess((v) => (typeof v === 'string' && !v.trim() ? undefined : v), z.string().trim().min(1).max(60).optional()),
  difficulty: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['JUNIOR', 'MIDDLE', 'SENIOR']).optional()),
  useAi: bool(true),
  generateAnswers: bool(true),
});

/** Fayl nomini xavfsiz holatga keltiradi: yo'l qismlarisiz, boshqaruv belgilarisiz, qisqa. */
export const safeFilename = (name: string) =>
  (name.split(/[\\/]/).pop() ?? 'fayl').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 200) || 'fayl';

type ImportRow = Prisma.PdfImportGetPayload<object>;

function toDto(row: ImportRow, topics: Map<string, { slug: string; name: string }>, drafts?: AdminImportDto['drafts']): AdminImportDto {
  return {
    id: row.id,
    filename: row.filename,
    status: row.status as ImportStatus,
    topic: row.topicId ? (topics.get(row.topicId) ?? null) : null,
    pageCount: row.pageCount,
    chunkCount: row.chunkCount,
    processedChunks: row.processedChunks,
    questionsFound: row.questionsFound,
    duplicatesSkipped: row.duplicatesSkipped,
    useAi: row.useAi,
    generateAnswers: row.generateAnswers,
    error: row.error,
    createdAt: row.createdAt.toISOString(),
    ...(drafts ? { drafts } : {}),
  };
}

// Mavzularni har import uchun alohida emas, bitta so'rovda o'qiymiz (N+1 bo'lmasin)
async function topicMap(ids: (string | null)[]) {
  const unique = [...new Set(ids.filter((x): x is string => Boolean(x)))];
  const rows = unique.length ? await prisma.topic.findMany({ where: { id: { in: unique } }, select: { id: true, slug: true, name: true } }) : [];
  return new Map(rows.map((t) => [t.id, { slug: t.slug, name: t.name }]));
}

async function draftCounts(importId: string) {
  const [total, withoutAnswer] = await Promise.all([
    prisma.question.count({ where: { importId, status: 'DRAFT' } }),
    prisma.question.count({ where: { importId, status: 'DRAFT', answer: '' } }),
  ]);
  return { total, withoutAnswer };
}

/** Atomik band qilish: tugma ikki marta bosilsa ham bitta jarayon ishlaydi (AI ikki marta chaqirilmaydi). */
async function claimImport(id: string) {
  const claimed = await prisma.pdfImport.updateMany({ where: { id, status: { not: 'PROCESSING' } }, data: { status: 'PROCESSING' } });
  if (claimed.count !== 1) throw new AppError(409, 'CONFLICT', 'Import hozir qayta ishlanmoqda. Tugashini kuting.');
}

// ---------- Yuklash ----------
importsRouter.post(
  '/',
  importLimiter,
  upload.single('file'),
  validateBody(formSchema),
  asyncHandler(async (req, res) => {
    if (!req.file) throw badRequest('Fayl tanlanmagan');
    const form = req.body as z.infer<typeof formSchema>;

    // Mavzu berilmagan: savollarni AI mavzularga ajratadi. AI'siz buning iloji yo'q, shuning uchun mavzu majburiy.
    let topic: { id: string; slug: string; name: string } | null = null;
    if (form.topic) {
      topic = await prisma.topic.findUnique({ where: { slug: form.topic }, select: { id: true, slug: true, name: true } });
      if (!topic) throw new AppError(400, 'VALIDATION_ERROR', 'Mavzu topilmadi', { topic: ['Mavzu topilmadi'] });
    } else if (!aiEnabled()) {
      const message = 'Mavzuni tanlang: AI sozlanmagan, mavzularni avtomatik aniqlab bo\'lmaydi.';
      throw new AppError(400, 'VALIDATION_ERROR', message, { topic: [message] });
    }

    const filename = safeFilename(req.file.originalname);
    // Matn olish va bo'laklash shu yerda (tez): xato bo'lsa foydalanuvchi darhol tushunarli 400 ko'radi
    const extracted = await extractFromFile(req.file.buffer, filename);
    const chunks = chunkText(extracted.text);

    const row = await prisma.pdfImport.create({
      data: {
        adminId: req.auth!.userId,
        filename,
        storagePath: 'memory', // fayl saqlanmaydi
        status: 'PROCESSING',
        pageCount: extracted.pageCount,
        chunkCount: chunks.length,
        topicId: topic?.id ?? null,
        defaultDifficulty: form.difficulty ?? null,
        useAi: form.useAi,
        generateAnswers: form.generateAnswers,
      },
    });
    await audit(req, 'import.create', 'PdfImport', row.id, { filename, chunks: chunks.length, autoTopic: !topic });

    // Fon jarayoni: javob darhol qaytadi, mijoz holatni so'rab turadi (polling)
    startInBackground(row.id, () => runImport(row.id, chunks, req.auth!.userId));
    const topics = new Map(topic ? [[topic.id, { slug: topic.slug, name: topic.name }] as const] : []);
    res.status(202).json({ import: toDto(row, topics) });
  }),
);

// ---------- Ro'yxat va holat ----------
importsRouter.get(
  '/',
  asyncHandler(async (_req, res) => {
    const rows = await prisma.pdfImport.findMany({ orderBy: { createdAt: 'desc' }, take: 30 });
    const topics = await topicMap(rows.map((r) => r.topicId));
    res.json({ items: rows.map((r) => toDto(r, topics)) });
  }),
);

importsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const row = await prisma.pdfImport.findUnique({ where: { id: req.params.id } });
    if (!row) throw notFound('Import topilmadi');
    const [topics, drafts] = await Promise.all([topicMap([row.topicId]), draftCounts(row.id)]);
    res.json({ import: toDto(row, topics, drafts) });
  }),
);

// ---------- Javobsizlarni AI bilan to'ldirish ----------
importsRouter.post(
  '/:id/fill-answers',
  importLimiter,
  asyncHandler(async (req, res) => {
    if (!aiEnabled()) throw new AppError(503, 'AI_NOT_CONFIGURED', 'AI sozlanmagan: GEMINI_API_KEY yoki ANTHROPIC_API_KEY kiritilmagan.');
    const row = await prisma.pdfImport.findUnique({ where: { id: req.params.id } });
    if (!row) throw notFound('Import topilmadi');
    await claimImport(row.id);

    await audit(req, 'import.fill_answers', 'PdfImport', row.id);
    startInBackground(row.id, () => fillMissingAnswers(row.id, req.auth!.userId));
    const topics = await topicMap([row.topicId]);
    res.status(202).json({ import: toDto({ ...row, status: 'PROCESSING' }, topics) });
  }),
);

// ---------- Qoralamalarni AI bilan mavzularga qayta ajratish ----------
importsRouter.post(
  '/:id/classify',
  importLimiter,
  asyncHandler(async (req, res) => {
    if (!aiEnabled()) throw new AppError(503, 'AI_NOT_CONFIGURED', 'AI sozlanmagan: GEMINI_API_KEY yoki ANTHROPIC_API_KEY kiritilmagan.');
    const row = await prisma.pdfImport.findUnique({ where: { id: req.params.id } });
    if (!row) throw notFound('Import topilmadi');
    if ((await draftCounts(row.id)).total === 0) throw badRequest('Bu importda qoralama savollar yo\'q.');

    await claimImport(row.id);

    await audit(req, 'import.classify', 'PdfImport', row.id);
    startInBackground(row.id, () => reclassifyTopics(row.id, req.auth!.userId));
    const topics = await topicMap([row.topicId]);
    res.status(202).json({ import: toDto({ ...row, status: 'PROCESSING' }, topics) });
  }),
);

// ---------- Nashr qilish ----------
importsRouter.post(
  '/:id/publish',
  validateBody(publishImportSchema),
  asyncHandler(async (req, res) => {
    const { ids } = req.body as z.infer<typeof publishImportSchema>;
    const row = await prisma.pdfImport.findUnique({ where: { id: req.params.id } });
    if (!row) throw notFound('Import topilmadi');
    if (row.status === 'PROCESSING') throw new AppError(409, 'CONFLICT', 'Import hali qayta ishlanmoqda.');

    // Faqat javobi bor qoralamalar nashr qilinadi: javobsiz savol o'quvchiga bo'sh karta bo'lib ko'rinmasin
    const result = await prisma.question.updateMany({
      where: { importId: row.id, status: 'DRAFT', answer: { not: '' }, ...(ids ? { id: { in: ids } } : {}) },
      data: { status: 'PUBLISHED' },
    });
    const remaining = await draftCounts(row.id);
    if (remaining.total === 0) await prisma.pdfImport.update({ where: { id: row.id }, data: { status: 'PUBLISHED' } });

    await audit(req, 'import.publish', 'PdfImport', row.id, { published: result.count });
    res.json({ published: result.count, remaining });
  }),
);

// ---------- Bekor qilish ----------
importsRouter.delete(
  '/:id',
  asyncHandler(async (req, res) => {
    const row = await prisma.pdfImport.findUnique({ where: { id: req.params.id } });
    if (!row) throw notFound('Import topilmadi');
    if (row.status === 'PROCESSING') throw new AppError(409, 'CONFLICT', 'Import hali qayta ishlanmoqda.');

    // Qoralamalar o'chadi, allaqachon nashr qilinganlar saqlanadi (importga bog'lanish uziladi)
    const [removed] = await prisma.$transaction([
      prisma.question.deleteMany({ where: { importId: row.id, status: 'DRAFT' } }),
      prisma.question.updateMany({ where: { importId: row.id }, data: { importId: null } }),
      prisma.pdfImport.delete({ where: { id: row.id } }),
    ]);
    await audit(req, 'import.delete', 'PdfImport', row.id, { draftsRemoved: removed.count });
    res.status(204).end();
  }),
);
