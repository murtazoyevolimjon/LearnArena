import { Router } from 'express';
import { z } from 'zod';
import {
  practiceAnswerSchema,
  practiceSessionSchema,
  type Difficulty,
  type PracticeAnswerResult,
  type PracticeQuestionDto,
} from '@learnarena/shared';
import { notFound, AppError } from '../../common/errors';
import { shuffle } from '../../common/random';
import { asyncHandler, validateBody } from '../../common/http';
import { prisma } from '../../infra/prisma';
import { authenticate } from '../auth/middleware';
import { buildQuestionWhere, choicesSchema } from '../content/mappers';

export const practiceRouter = Router();
practiceRouter.use(authenticate);

export { shuffle };

/**
 * Yangi test: tasodifiy savollar. To'g'ri javob (correctIndex) mijozga YUBORILMAYDI,
 * u faqat /answer da, javob berilgandan keyin ochiladi (anti-cheat).
 */
practiceRouter.post(
  '/sessions',
  validateBody(practiceSessionSchema),
  asyncHandler(async (req, res) => {
    const { topic, difficulty, count } = req.body as z.infer<typeof practiceSessionSchema>;
    const where = { ...buildQuestionWhere({ topic, difficulty }), type: { in: ['MCQ', 'TRUE_FALSE'] as ('MCQ' | 'TRUE_FALSE')[] } };

    // Faqat id'larni olib aralashtiramiz, so'ng tanlanganlarni to'liq o'qiymiz (butun jadvalni yuklamaymiz)
    const ids = (await prisma.question.findMany({ where, select: { id: true }, take: 500 })).map((r) => r.id);
    const picked = shuffle(ids).slice(0, count);
    if (picked.length === 0) throw notFound('Bu filtr bo\'yicha test savollari topilmadi');

    const rows = await prisma.question.findMany({
      where: { id: { in: picked } },
      select: { id: true, text: true, codeSnippet: true, difficulty: true, choices: true, topic: { select: { slug: true, name: true } } },
    });
    const byId = new Map(rows.map((r) => [r.id, r]));

    const questions: PracticeQuestionDto[] = [];
    for (const id of picked) {
      const r = byId.get(id);
      const choices = choicesSchema.safeParse(r?.choices);
      if (!r || !choices.success) continue; // buzuq ma'lumotli savolni o'tkazib yuboramiz
      questions.push({
        id: r.id,
        topic: r.topic,
        text: r.text,
        codeSnippet: r.codeSnippet,
        difficulty: r.difficulty as Difficulty,
        options: choices.data.options, // faqat variant matnlari, correctIndex yo'q
      });
    }
    res.json({ questions });
  }),
);

/** Javobni serverda tekshiradi, urinishni saqlaydi va to'g'ri javob + tushuntirishni qaytaradi. */
practiceRouter.post(
  '/answer',
  validateBody(practiceAnswerSchema),
  asyncHandler(async (req, res) => {
    const { questionId, choiceIndex, timeMs } = req.body as z.infer<typeof practiceAnswerSchema>;

    const q = await prisma.question.findFirst({
      where: { id: questionId, status: 'PUBLISHED' },
      select: { id: true, answer: true, explanation: true, choices: true },
    });
    if (!q) throw notFound('Savol topilmadi');
    const choices = choicesSchema.safeParse(q.choices);
    if (!choices.success) throw new AppError(422, 'NOT_A_CHOICE_QUESTION', 'Bu savol test uchun mos emas');
    if (choiceIndex >= choices.data.options.length) throw new AppError(400, 'BAD_CHOICE', 'Variant raqami noto\'g\'ri');

    const correct = choiceIndex === choices.data.correctIndex;
    await prisma.attempt.create({
      data: {
        userId: req.auth!.userId,
        questionId,
        mode: 'PRACTICE',
        isCorrect: correct,
        userAnswer: choices.data.options[choiceIndex],
        timeMs,
      },
    });

    const body: PracticeAnswerResult = {
      correct,
      correctIndex: choices.data.correctIndex,
      answer: q.answer,
      explanation: q.explanation,
    };
    res.json(body);
  }),
);
