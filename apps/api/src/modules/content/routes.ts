import { Router } from 'express';
import type { Difficulty, Paged, QuestionDto, QuestionQuery, TopicDto } from '@learnarena/shared';
import { questionQuerySchema } from '@learnarena/shared';
import { notFound } from '../../common/errors';
import { asyncHandler, validateQuery } from '../../common/http';
import { prisma } from '../../infra/prisma';
import { authenticate } from '../auth/middleware';
import { buildQuestionWhere, PUBLISHED, questionSelect, toQuestionDto } from './mappers';

export const contentRouter = Router();
// authenticate har yo'lga alohida qo'yiladi: bu router prefikssiz ulangani uchun
// router.use(authenticate) boshqa (noma'lum) yo'llarni ham 401 bilan yopib qo'ygan bo'lardi

const emptyCounts = (): Record<Difficulty, number> => ({ JUNIOR: 0, MIDDLE: 0, SENIOR: 0 });

// Mavzular ro'yxati: har mavzuda nechta savol bor (qiyinlik bo'yicha)
contentRouter.get(
  '/topics',
  authenticate,
  asyncHandler(async (_req, res) => {
    const [topics, groups] = await Promise.all([
      prisma.topic.findMany({ orderBy: [{ order: 'asc' }, { name: 'asc' }] }),
      // Bitta so'rov: mavzu va qiyinlik bo'yicha sanash (har mavzu uchun alohida so'rov emas)
      prisma.question.groupBy({ by: ['topicId', 'difficulty'], where: PUBLISHED, _count: { _all: true } }),
    ]);

    const countsByTopic = new Map<string, Record<Difficulty, number>>();
    for (const g of groups) {
      const c = countsByTopic.get(g.topicId) ?? emptyCounts();
      c[g.difficulty as Difficulty] = g._count._all;
      countsByTopic.set(g.topicId, c);
    }

    const items: TopicDto[] = topics.map((t) => {
      const counts = countsByTopic.get(t.id) ?? emptyCounts();
      return {
        id: t.id,
        slug: t.slug,
        name: t.name,
        description: t.description,
        icon: t.icon,
        counts,
        total: counts.JUNIOR + counts.MIDDLE + counts.SENIOR,
      };
    });
    res.json({ items });
  }),
);

// Savollar: filtr (topic, difficulty, tags), qidiruv (q), sahifalash
contentRouter.get(
  '/questions',
  authenticate,
  validateQuery(questionQuerySchema),
  asyncHandler(async (_req, res) => {
    const query = res.locals.query as QuestionQuery;
    const where = buildQuestionWhere(query);
    const [total, rows] = await Promise.all([
      prisma.question.count({ where }),
      prisma.question.findMany({
        where,
        select: questionSelect,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], // barqaror tartib: sahifalashda qatorlar sakramaydi
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
    ]);
    const body: Paged<QuestionDto> = { items: rows.map(toQuestionDto), total, page: query.page, limit: query.limit };
    res.json(body);
  }),
);

contentRouter.get(
  '/questions/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    const q = await prisma.question.findFirst({ where: { id: req.params.id, ...PUBLISHED }, select: questionSelect });
    if (!q) throw notFound('Savol topilmadi');
    res.json({ question: toQuestionDto(q) });
  }),
);
