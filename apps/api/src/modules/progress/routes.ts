import { Router } from 'express';
import { Prisma } from '@prisma/client';
import type { CardStatus, DashboardDto } from '@learnarena/shared';
import { asyncHandler } from '../../common/http';
import { prisma } from '../../infra/prisma';
import { authenticate } from '../auth/middleware';
import { PUBLISHED } from '../content/mappers';

export const progressRouter = Router();
progressRouter.use(authenticate);

// Kunlar O'zbekiston vaqti bo'yicha hisoblanadi: UTC bilan yarim tunda streak noto'g'ri uzilardi
const TZ = 'Asia/Tashkent';
const todayIn = (tz: string, now = new Date()) => now.toLocaleDateString('en-CA', { timeZone: tz }); // YYYY-MM-DD

const shiftDay = (ymd: string, delta: number) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

/**
 * Ketma-ket faol kunlar soni. Bugun hali mashq qilinmagan bo'lsa, kechagi kundan sanaladi
 * (kun tugamaguncha streak "tirik" turadi).
 */
export function computeStreak(activeDays: string[], today: string): number {
  const set = new Set(activeDays);
  let cursor = set.has(today) ? today : shiftDay(today, -1);
  let streak = 0;
  while (set.has(cursor)) {
    streak++;
    cursor = shiftDay(cursor, -1);
  }
  return streak;
}

progressRouter.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const userId = req.auth!.userId;
    const now = new Date();

    const [topics, totals, cardGroups, dueNow, dayRows, topicAttempts, topicLearned] = await Promise.all([
      prisma.topic.findMany({
        orderBy: [{ order: 'asc' }, { name: 'asc' }],
        select: { id: true, slug: true, name: true, _count: { select: { questions: { where: PUBLISHED } } } },
      }),
      prisma.attempt.groupBy({ by: ['isCorrect'], where: { userId, mode: 'PRACTICE' }, _count: { _all: true } }),
      prisma.flashcardProgress.groupBy({ by: ['status'], where: { userId }, _count: { _all: true } }),
      prisma.flashcardProgress.count({ where: { userId, nextReviewAt: { lte: now } } }),
      prisma.$queryRaw<{ day: string }[]>(Prisma.sql`
        SELECT DISTINCT (("createdAt" AT TIME ZONE ${TZ})::date)::text AS day
        FROM "Attempt" WHERE "userId" = ${userId} AND "createdAt" > now() - interval '120 days'`),
      // Mavzu bo'yicha test natijalari (Attempt -> Question -> Topic)
      prisma.$queryRaw<{ topicId: string; attempts: number; correct: number }[]>(Prisma.sql`
        SELECT q."topicId", count(*)::int AS attempts, count(*) FILTER (WHERE a."isCorrect")::int AS correct
        FROM "Attempt" a JOIN "Question" q ON q.id = a."questionId"
        WHERE a."userId" = ${userId} AND a.mode = 'PRACTICE' GROUP BY q."topicId"`),
      // Mavzu bo'yicha o'rganilgan kartalar (takrorlash yoki o'zlashtirilgan bosqichiga yetganlar)
      prisma.$queryRaw<{ topicId: string; learned: number }[]>(Prisma.sql`
        SELECT q."topicId", count(*)::int AS learned
        FROM "FlashcardProgress" f JOIN "Question" q ON q.id = f."questionId"
        WHERE f."userId" = ${userId} AND f.status IN ('REVIEW', 'MASTERED') GROUP BY q."topicId"`),
    ]);

    const attempts = totals.reduce((s, g) => s + g._count._all, 0);
    const correct = totals.find((g) => g.isCorrect === true)?._count._all ?? 0;

    const byStatus: Record<CardStatus, number> = { NEW: 0, LEARNING: 0, REVIEW: 0, MASTERED: 0 };
    for (const g of cardGroups) byStatus[g.status as CardStatus] = g._count._all;

    const attemptsBy = new Map(topicAttempts.map((r) => [r.topicId, r]));
    const learnedBy = new Map(topicLearned.map((r) => [r.topicId, r.learned]));

    const body: DashboardDto = {
      practice: { attempts, correct, accuracy: attempts ? Math.round((correct / attempts) * 100) : 0 },
      flashcards: {
        total: Object.values(byStatus).reduce((a, b) => a + b, 0),
        dueNow,
        byStatus,
      },
      streakDays: computeStreak(dayRows.map((r) => r.day), todayIn(TZ, now)),
      topics: topics.map((t) => ({
        slug: t.slug,
        name: t.name,
        total: t._count.questions,
        attempts: attemptsBy.get(t.id)?.attempts ?? 0,
        correct: attemptsBy.get(t.id)?.correct ?? 0,
        learned: learnedBy.get(t.id) ?? 0,
      })),
    };
    res.json(body);
  }),
);
