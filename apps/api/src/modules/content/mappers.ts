import type { Prisma } from '@prisma/client';
import type { Difficulty, QuestionDto, QuestionQuery } from '@learnarena/shared';
import { z } from 'zod';

/** Foydalanuvchiga faqat NASHR QILINGAN savollar ko'rinadi (qoralama va arxiv emas). */
export const PUBLISHED = { status: 'PUBLISHED' } as const;

export interface QuestionFilter {
  topic?: string;
  difficulty?: Difficulty;
  tags?: string[];
  q?: string;
}

/** Filtr (mavzu, qiyinlik, teg) va qidiruvdan Prisma `where` yasaydi. Qidiruv savol va javob matnida, katta-kichik harfga befarq. */
export function buildQuestionWhere(f: QuestionFilter): Prisma.QuestionWhereInput {
  const where: Prisma.QuestionWhereInput = { ...PUBLISHED };
  if (f.topic) where.topic = { slug: f.topic };
  if (f.difficulty) where.difficulty = f.difficulty;
  if (f.tags?.length) where.tags = { hasSome: f.tags };
  if (f.q) {
    where.OR = [
      { text: { contains: f.q, mode: 'insensitive' } },
      { answer: { contains: f.q, mode: 'insensitive' } },
    ];
  }
  return where;
}

export const questionSelect = {
  id: true,
  text: true,
  answer: true,
  explanation: true,
  codeSnippet: true,
  difficulty: true,
  tags: true,
  topic: { select: { slug: true, name: true } },
} satisfies Prisma.QuestionSelect;

export type QuestionRow = Prisma.QuestionGetPayload<{ select: typeof questionSelect }>;

export const toQuestionDto = (q: QuestionRow): QuestionDto => ({
  id: q.id,
  topic: q.topic,
  text: q.text,
  answer: q.answer,
  explanation: q.explanation,
  codeSnippet: q.codeSnippet,
  difficulty: q.difficulty as Difficulty,
  tags: q.tags,
});

/** MCQ/TF savolning `choices` JSON'i: 2-6 ta variant va to'g'ri javob indeksi. */
export const choicesSchema = z
  .object({ options: z.array(z.string().min(1)).min(2).max(6), correctIndex: z.number().int().min(0) })
  .refine((c) => c.correctIndex < c.options.length, 'correctIndex variantlar ichida bo\'lishi kerak');
export type Choices = z.infer<typeof choicesSchema>;

export type { QuestionQuery };
