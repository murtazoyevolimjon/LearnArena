import { Router } from 'express';
import { dueQuerySchema, reviewSchema, type CardStatus, type Difficulty, type FlashcardDeck, type ReviewResult } from '@learnarena/shared';
import { z } from 'zod';
import { notFound } from '../../common/errors';
import { asyncHandler, validateBody, validateQuery } from '../../common/http';
import { prisma } from '../../infra/prisma';
import { authenticate } from '../auth/middleware';
import { buildQuestionWhere, PUBLISHED, questionSelect, toQuestionDto } from '../content/mappers';
import { qualityFromKnew, sm2 } from './sm2';

export const flashcardsRouter = Router();
flashcardsRouter.use(authenticate);

type DueQuery = z.infer<typeof dueQuerySchema>;

/**
 * Bugungi kartalar: avval takrorlash muddati kelganlar (eng eskisi birinchi),
 * joy qolsa hali hech ko'rilmagan yangi kartalar bilan to'ldiriladi.
 */
flashcardsRouter.get(
  '/due',
  validateQuery(dueQuerySchema),
  asyncHandler(async (req, res) => {
    const { topic, difficulty, limit } = res.locals.query as DueQuery;
    const userId = req.auth!.userId;
    const now = new Date();
    const filter = buildQuestionWhere({ topic, difficulty });

    const [dueCount, freshCount, dueRows] = await Promise.all([
      prisma.flashcardProgress.count({ where: { userId, nextReviewAt: { lte: now }, question: filter } }),
      prisma.question.count({ where: { ...filter, progress: { none: { userId } } } }),
      prisma.flashcardProgress.findMany({
        where: { userId, nextReviewAt: { lte: now }, question: filter },
        orderBy: { nextReviewAt: 'asc' },
        take: limit,
        include: { question: { select: questionSelect } },
      }),
    ]);

    const items: FlashcardDeck['items'] = dueRows.map((p) => ({
      question: toQuestionDto(p.question),
      status: p.status as CardStatus,
    }));

    if (items.length < limit) {
      const fresh = await prisma.question.findMany({
        where: { ...filter, progress: { none: { userId } } },
        select: questionSelect,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        take: limit - items.length,
      });
      items.push(...fresh.map((q) => ({ question: toQuestionDto(q), status: 'NEW' as CardStatus })));
    }

    const body: FlashcardDeck = { items, counts: { due: dueCount, fresh: freshCount } };
    res.json(body);
  }),
);

/** Kartaga javob: "Bildim"/"Bilmadim" (yoki 0-5 baho) -> SM-2 yangi muddatni hisoblaydi va saqlaydi. */
flashcardsRouter.post(
  '/:questionId/review',
  validateBody(reviewSchema),
  asyncHandler(async (req, res) => {
    const userId = req.auth!.userId;
    const { questionId } = req.params;
    const { knew, quality } = req.body as z.infer<typeof reviewSchema>;

    const question = await prisma.question.findFirst({ where: { id: questionId, ...PUBLISHED }, select: { id: true } });
    if (!question) throw notFound('Savol topilmadi');

    const q = quality ?? qualityFromKnew(Boolean(knew));
    const prev = await prisma.flashcardProgress.findUnique({ where: { userId_questionId: { userId, questionId } } });
    const next = sm2(
      { repetitions: prev?.repetitions ?? 0, intervalDays: prev?.intervalDays ?? 0, easeFactor: prev?.easeFactor ?? 2.5 },
      q,
    );

    const data = {
      status: next.status,
      repetitions: next.repetitions,
      intervalDays: next.intervalDays,
      easeFactor: next.easeFactor,
      nextReviewAt: next.nextReviewAt,
      lastReviewedAt: new Date(),
    };
    // Progress va urinish bir tranzaksiyada: yarim yozilgan holat qolmasin
    await prisma.$transaction([
      prisma.flashcardProgress.upsert({
        where: { userId_questionId: { userId, questionId } },
        create: { userId, questionId, ...data },
        update: data,
      }),
      prisma.attempt.create({ data: { userId, questionId, mode: 'FLASHCARD', isCorrect: q >= 3 } }),
    ]);

    const body: ReviewResult = {
      status: next.status,
      intervalDays: next.intervalDays,
      nextReviewAt: next.nextReviewAt.toISOString(),
    };
    res.json(body);
  }),
);

export type { Difficulty };
