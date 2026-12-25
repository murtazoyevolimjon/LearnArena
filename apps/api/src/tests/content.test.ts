import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { questionQuerySchema, reviewSchema } from '@learnarena/shared';
import { questions, topics } from '../../prisma/seed-data';
import { buildQuestionWhere, choicesSchema } from '../modules/content/mappers';
import { qualityFromKnew, sm2, statusFor, type CardState } from '../modules/flashcards/sm2';
import { shuffle } from '../modules/practice/routes';
import { computeStreak } from '../modules/progress/routes';

const NOW = new Date('2026-11-10T10:00:00Z');
const fresh: CardState = { repetitions: 0, intervalDays: 0, easeFactor: 2.5 };
const days = (d: Date) => Math.round((d.getTime() - NOW.getTime()) / 86_400_000);

describe('SM-2 (flashcard takrorlash)', () => {
  it('yangi kartaga "Bildim": ertaga takrorlanadi, keyingisi 6 kundan keyin', () => {
    const r1 = sm2(fresh, qualityFromKnew(true), NOW);
    expect(r1).toMatchObject({ repetitions: 1, intervalDays: 1, status: 'LEARNING' });
    expect(days(r1.nextReviewAt)).toBe(1);

    const r2 = sm2(r1, qualityFromKnew(true), NOW);
    expect(r2).toMatchObject({ repetitions: 2, intervalDays: 6, status: 'REVIEW' });
  });

  it('3-takrorlashdan interval oldingisi * easeFactor bo\'lib o\'sadi', () => {
    const r2 = { repetitions: 2, intervalDays: 6, easeFactor: 2.5 };
    const r3 = sm2(r2, 5, NOW); // mukammal javob: ease 2.6
    expect(r3.repetitions).toBe(3);
    expect(r3.easeFactor).toBe(2.6);
    expect(r3.intervalDays).toBe(Math.round(6 * 2.6)); // 16
  });

  it('"Bilmadim": zanjir uziladi va karta 10 daqiqadan keyin qaytadi (ertaga emas)', () => {
    const learned = { repetitions: 4, intervalDays: 30, easeFactor: 2.3 };
    const r = sm2(learned, qualityFromKnew(false), NOW);
    expect(r).toMatchObject({ repetitions: 0, intervalDays: 0, status: 'LEARNING', easeFactor: 2.3 });
    expect(r.nextReviewAt.getTime() - NOW.getTime()).toBe(10 * 60_000);
  });

  it('easeFactor 1.3 dan pastga tushmaydi', () => {
    let s: CardState = { repetitions: 2, intervalDays: 6, easeFactor: 1.35 };
    for (let i = 0; i < 10; i++) s = sm2(s, 3, NOW); // eng zaif "o'tish" bahosi ease'ni kamaytiradi
    expect(s.easeFactor).toBeGreaterThanOrEqual(1.3);
  });

  it('interval 21 kundan oshsa karta "o\'zlashtirilgan" bo\'ladi', () => {
    expect(statusFor(0, 0)).toBe('LEARNING');
    expect(statusFor(1, 1)).toBe('LEARNING');
    expect(statusFor(2, 6)).toBe('REVIEW');
    expect(statusFor(5, 21)).toBe('MASTERED');
  });

  it('chegaraviy baholar (0..5 dan tashqari) qirqiladi', () => {
    expect(sm2(fresh, 99, NOW).repetitions).toBe(1); // 5 sifatida
    expect(sm2(fresh, -4, NOW).repetitions).toBe(0); // 0 sifatida
  });

  it('review sxemasi knew yoki quality talab qiladi', () => {
    expect(reviewSchema.safeParse({}).success).toBe(false);
    expect(reviewSchema.safeParse({ knew: true }).success).toBe(true);
    expect(reviewSchema.safeParse({ quality: 6 }).success).toBe(false);
  });
});

describe('Streak', () => {
  it('ketma-ket kunlarni sanaydi', () => {
    expect(computeStreak(['2026-11-10', '2026-11-09', '2026-11-08'], '2026-11-10')).toBe(3);
  });
  it('bugun hali mashq qilinmagan bo\'lsa, kechagidan sanaydi (streak tirik)', () => {
    expect(computeStreak(['2026-11-09', '2026-11-08'], '2026-11-10')).toBe(2);
  });
  it('bir kunlik tanaffus streak\'ni uzadi', () => {
    expect(computeStreak(['2026-11-10', '2026-11-08'], '2026-11-10')).toBe(1);
    expect(computeStreak(['2026-11-07'], '2026-11-10')).toBe(0);
  });
  it('oy va yil chegarasida to\'g\'ri sanaydi', () => {
    expect(computeStreak(['2026-03-01', '2026-02-28', '2026-02-27'], '2026-03-01')).toBe(3);
  });
});

describe('Savollar filtri va so\'rov sxemasi', () => {
  it('faqat nashr qilingan savollarni so\'raydi', () => {
    expect(buildQuestionWhere({})).toEqual({ status: 'PUBLISHED' });
  });

  it('mavzu, qiyinlik, teg va qidiruvni birlashtiradi (qidiruv katta-kichik harfga befarq)', () => {
    const w = buildQuestionWhere({ topic: 'backend', difficulty: 'MIDDLE', tags: ['jwt'], q: 'token' });
    expect(w).toMatchObject({
      status: 'PUBLISHED',
      topic: { slug: 'backend' },
      difficulty: 'MIDDLE',
      tags: { hasSome: ['jwt'] },
    });
    expect(w.OR).toEqual([
      { text: { contains: 'token', mode: 'insensitive' } },
      { answer: { contains: 'token', mode: 'insensitive' } },
    ]);
  });

  it('query sxemasi: sahifalash standartlari, teglar massivga, noto\'g\'ri qiyinlik rad etiladi', () => {
    const ok = questionQuerySchema.parse({ tags: ' JWT, auth ,', page: '2' });
    expect(ok).toMatchObject({ tags: ['jwt', 'auth'], page: 2, limit: 20 });
    expect(questionQuerySchema.safeParse({ difficulty: 'EXPERT' }).success).toBe(false);
    expect(questionQuerySchema.safeParse({ limit: '500' }).success).toBe(false); // juda katta sahifa so'rab bo'lmaydi
  });
});

describe('Test savollari yordamchilari', () => {
  it('shuffle elementlarni yo\'qotmaydi va asl massivni o\'zgartirmaydi', () => {
    const src = [1, 2, 3, 4, 5, 6, 7, 8];
    const out = shuffle(src);
    expect([...out].sort()).toEqual(src);
    expect(src).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('choices sxemasi: correctIndex variantlar ichida bo\'lishi shart', () => {
    expect(choicesSchema.safeParse({ options: ['a', 'b'], correctIndex: 1 }).success).toBe(true);
    expect(choicesSchema.safeParse({ options: ['a', 'b'], correctIndex: 2 }).success).toBe(false);
    expect(choicesSchema.safeParse({ options: ['a'], correctIndex: 0 }).success).toBe(false);
  });
});

describe('Seed ma\'lumotlari', () => {
  it('50 ta savol va 8 ta mavzu bor', () => {
    expect(questions).toHaveLength(50);
    expect(topics).toHaveLength(8);
  });

  it('har bir savol to\'g\'ri tuzilgan: 4 ta noyob variant, to\'g\'ri indeks, mavjud mavzu', () => {
    const slugs = new Set<string>(topics.map((t) => t.slug));
    for (const q of questions) {
      expect(slugs.has(q.topic), `mavzu yo'q: ${q.q}`).toBe(true);
      expect(new Set(q.o).size, `variantlar takrorlangan: ${q.q}`).toBe(4);
      expect(q.o[q.c], `to'g'ri variant bo'sh: ${q.q}`).toBeTruthy();
      expect(q.q.length).toBeGreaterThan(10);
      expect(q.a.length).toBeGreaterThan(10);
      expect(q.e.length).toBeGreaterThan(10);
      expect(choicesSchema.safeParse({ options: q.o, correctIndex: q.c }).success).toBe(true);
    }
  });

  it('savollar matni takrorlanmaydi (contentHash noyob)', () => {
    const hashes = questions.map((q) => crypto.createHash('sha256').update(q.q.toLowerCase().replace(/\s+/g, ' ').trim()).digest('hex'));
    expect(new Set(hashes).size).toBe(questions.length);
  });

  it('to\'g\'ri javob o\'rinlari turlicha (doim bir xil indeksda emas)', () => {
    const used = new Set(questions.map((q) => q.c));
    expect(used.size).toBe(4);
  });

  it('har bir mavzuda kamida 5 ta savol, qiyinliklar aralash', () => {
    for (const t of topics) {
      const qs = questions.filter((q) => q.topic === t.slug);
      expect(qs.length, t.slug).toBeGreaterThanOrEqual(5);
    }
    expect(new Set(questions.map((q) => q.d)).size).toBe(3);
  });
});
