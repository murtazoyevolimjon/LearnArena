import { Router } from 'express';
import { Prisma } from '@prisma/client';
import {
  adminQuestionCreateSchema,
  adminQuestionPatchSchema,
  adminQuestionQuerySchema,
  aiSuggestSchema,
  type AdminQuestionDto,
  type AdminQuestionInput,
  type AiStatus,
  type AiSuggestion,
  type Difficulty,
  type Paged,
  type QuestionStatus,
} from '@learnarena/shared';
import { z } from 'zod';
import { AppError, conflict, notFound } from '../../common/errors';
import { asyncHandler, validateBody, validateQuery } from '../../common/http';
import { createLimiter } from '../../common/rateLimit';
import { prisma } from '../../infra/prisma';
import { aiEnabled, aiModel, generateAnswers } from '../ai/ai';
import { choicesSchema } from '../content/mappers';
import { buildChoices, hashQuestion, validateQuestionRules } from '../content/rules';
import { audit } from './audit';

export const adminQuestionsRouter = Router();

const adminSelect = {
  id: true,
  text: true,
  answer: true,
  explanation: true,
  codeSnippet: true,
  difficulty: true,
  tags: true,
  status: true,
  aiGenerated: true,
  choices: true,
  importId: true,
  createdAt: true,
  topic: { select: { slug: true, name: true } },
} satisfies Prisma.QuestionSelect;
type AdminRow = Prisma.QuestionGetPayload<{ select: typeof adminSelect }>;

export function toAdminDto(q: AdminRow): AdminQuestionDto {
  const c = choicesSchema.safeParse(q.choices);
  return {
    id: q.id,
    topic: q.topic,
    text: q.text,
    answer: q.answer,
    explanation: q.explanation,
    codeSnippet: q.codeSnippet,
    difficulty: q.difficulty as Difficulty,
    tags: q.tags,
    status: q.status as QuestionStatus,
    aiGenerated: q.aiGenerated,
    options: c.success ? c.data.options : null,
    correctIndex: c.success ? c.data.correctIndex : null,
    importId: q.importId,
    createdAt: q.createdAt.toISOString(),
  };
}

const badInput = (message: string, field?: string) =>
  new AppError(400, 'VALIDATION_ERROR', message, field ? { [field]: [message] } : undefined);

async function topicBySlug(slug: string) {
  const t = await prisma.topic.findUnique({ where: { slug }, select: { id: true } });
  if (!t) throw badInput('Mavzu topilmadi', 'topic');
  return t;
}

// ---------- AI holati va taklif ----------
export const aiStatusHandler = asyncHandler(async (_req, res) => {
  const body: AiStatus = { enabled: aiEnabled(), model: aiEnabled() ? aiModel() : null };
  res.json(body);
});

const suggestLimiter = createLimiter('ai-suggest', { windowMs: 3_600_000, limit: 60, message: 'AI taklif limiti to\'ldi. Bir soatdan keyin urinib ko\'ring.' });

/** Qo'lda savol qo'shayotganda: faqat savolni yozib, "AI javob yozsin" tugmasini bosish uchun. Hech narsa saqlanmaydi. */
adminQuestionsRouter.post(
  '/ai/suggest',
  suggestLimiter,
  validateBody(aiSuggestSchema),
  asyncHandler(async (req, res) => {
    if (!aiEnabled()) throw new AppError(503, 'AI_NOT_CONFIGURED', 'AI sozlanmagan: GEMINI_API_KEY yoki ANTHROPIC_API_KEY kiritilmagan.');
    const { text, codeSnippet } = req.body as z.infer<typeof aiSuggestSchema>;
    const result = (await generateAnswers([{ id: 'q', question: text, code: codeSnippet }], req.auth!.userId)).get('q');
    if (!result) throw new AppError(502, 'AI_BAD_OUTPUT', 'AI javob qaytarmadi. Qayta urinib ko\'ring.');

    const choices = buildChoices(result.correct_option, result.wrong_options);
    const body: AiSuggestion = {
      answer: result.answer.trim(),
      explanation: result.explanation.trim(),
      options: choices?.options ?? null,
      correctIndex: choices?.correctIndex ?? null,
      difficulty: result.difficulty,
      tags: result.tags.map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 5),
    };
    res.json(body);
  }),
);

// ---------- Savollar CRUD ----------
adminQuestionsRouter.get(
  '/questions',
  validateQuery(adminQuestionQuerySchema),
  asyncHandler(async (_req, res) => {
    const q = res.locals.query as z.infer<typeof adminQuestionQuerySchema>;
    const where: Prisma.QuestionWhereInput = {
      ...(q.status ? { status: q.status } : {}),
      ...(q.topic ? { topic: { slug: q.topic } } : {}),
      ...(q.importId ? { importId: q.importId } : {}),
      ...(q.q ? { OR: [{ text: { contains: q.q, mode: 'insensitive' } }, { answer: { contains: q.q, mode: 'insensitive' } }] } : {}),
    };
    const [total, rows] = await Promise.all([
      prisma.question.count({ where }),
      prisma.question.findMany({
        where,
        select: adminSelect,
        // Import ko'rib chiqishda asl tartib (fayldagidek), umumiy ro'yxatda yangilari birinchi
        orderBy: q.importId ? [{ createdAt: 'asc' }, { id: 'asc' }] : [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (q.page - 1) * q.limit,
        take: q.limit,
      }),
    ]);
    const body: Paged<AdminQuestionDto> = { items: rows.map(toAdminDto), total, page: q.page, limit: q.limit };
    res.json(body);
  }),
);

adminQuestionsRouter.get(
  '/questions/:id',
  asyncHandler(async (req, res) => {
    const q = await prisma.question.findUnique({ where: { id: req.params.id }, select: adminSelect });
    if (!q) throw notFound('Savol topilmadi');
    res.json({ question: toAdminDto(q) });
  }),
);

adminQuestionsRouter.post(
  '/questions',
  validateBody(adminQuestionCreateSchema),
  asyncHandler(async (req, res) => {
    const b = req.body as AdminQuestionInput;
    const topic = await topicBySlug(b.topic);

    const problem = validateQuestionRules({ text: b.text, answer: b.answer, status: b.status, options: b.options, correctIndex: b.correctIndex });
    if (problem) throw badInput(problem);

    const contentHash = hashQuestion(b.text);
    const dup = await prisma.question.findFirst({ where: { contentHash }, select: { id: true } });
    if (dup) throw conflict('Bunday savol allaqachon mavjud', { id: dup.id });

    const choices = b.options?.length ? { options: b.options, correctIndex: b.correctIndex! } : undefined;
    const created = await prisma.question.create({
      data: {
        topicId: topic.id,
        type: choices ? 'MCQ' : 'OPEN',
        text: b.text,
        answer: b.answer,
        explanation: b.explanation,
        codeSnippet: b.codeSnippet,
        difficulty: b.difficulty,
        lang: 'uz',
        tags: b.tags,
        status: b.status,
        choices,
        contentHash,
        createdById: req.auth!.userId,
      },
      select: adminSelect,
    });
    await audit(req, 'question.create', 'Question', created.id, { status: created.status });
    res.status(201).json({ question: toAdminDto(created) });
  }),
);

adminQuestionsRouter.patch(
  '/questions/:id',
  validateBody(adminQuestionPatchSchema),
  asyncHandler(async (req, res) => {
    const b = req.body as Partial<AdminQuestionInput>;
    const existing = await prisma.question.findUnique({ where: { id: req.params.id }, select: { ...adminSelect, contentHash: true } });
    if (!existing) throw notFound('Savol topilmadi');

    const current = toAdminDto(existing);
    const text = b.text ?? existing.text;
    const answer = b.answer ?? existing.answer;
    const status = b.status ?? (existing.status === 'ARCHIVED' ? 'DRAFT' : (existing.status as 'DRAFT' | 'PUBLISHED'));
    const options = b.options !== undefined ? b.options : current.options;
    const correctIndex = b.options !== undefined ? b.correctIndex ?? null : b.correctIndex !== undefined ? b.correctIndex : current.correctIndex;

    const problem = validateQuestionRules({ text, answer, status, options, correctIndex });
    if (problem) throw badInput(problem);

    const data: Prisma.QuestionUncheckedUpdateInput = {};
    if (b.topic) data.topicId = (await topicBySlug(b.topic)).id;
    if (b.text !== undefined) {
      const hash = hashQuestion(b.text);
      if (hash !== existing.contentHash) {
        const dup = await prisma.question.findFirst({ where: { contentHash: hash, id: { not: existing.id } }, select: { id: true } });
        if (dup) throw conflict('Bunday savol allaqachon mavjud', { id: dup.id });
        data.contentHash = hash;
      }
      data.text = b.text;
    }
    if (b.answer !== undefined) {
      data.answer = b.answer;
      // Admin javobni o'zi tahrirlagan: endi u "AI yozgan, tekshirilmagan" emas
      if (b.answer !== existing.answer) data.aiGenerated = false;
    }
    if (b.explanation !== undefined) data.explanation = b.explanation;
    if (b.codeSnippet !== undefined) data.codeSnippet = b.codeSnippet;
    if (b.difficulty !== undefined) data.difficulty = b.difficulty;
    if (b.tags !== undefined) data.tags = b.tags;
    if (b.status !== undefined) data.status = b.status;
    if (b.options !== undefined) {
      // JSON ustunini tozalash uchun null emas, Prisma.DbNull ishlatiladi
      data.choices = options?.length ? { options, correctIndex: correctIndex! } : Prisma.DbNull;
      data.type = options?.length ? 'MCQ' : 'OPEN';
    }
    if (Object.keys(data).length === 0) throw badInput('Hech narsa o\'zgartirilmadi');

    const updated = await prisma.question.update({
      where: { id: existing.id },
      data,
      select: adminSelect,
    });
    await audit(req, 'question.update', 'Question', existing.id, { fields: Object.keys(data) });
    res.json({ question: toAdminDto(updated) });
  }),
);

adminQuestionsRouter.delete(
  '/questions/:id',
  asyncHandler(async (req, res) => {
    const existing = await prisma.question.findUnique({ where: { id: req.params.id }, select: { id: true, text: true } });
    if (!existing) throw notFound('Savol topilmadi');
    await prisma.question.delete({ where: { id: existing.id } }); // urinishlar va progress ham o'chadi (cascade)
    await audit(req, 'question.delete', 'Question', existing.id, { text: existing.text.slice(0, 120) });
    res.status(204).end();
  }),
);
