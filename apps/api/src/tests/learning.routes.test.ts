import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Bu fayl uchun oddiy vi.fn() asosidagi Prisma: har bir test kerakli javoblarni o'zi beradi.
const m = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  question: { findMany: vi.fn(), findFirst: vi.fn(), count: vi.fn(), groupBy: vi.fn() },
  attempt: { create: vi.fn() },
  flashcardProgress: { findUnique: vi.fn(), findMany: vi.fn(), count: vi.fn(), upsert: vi.fn() },
  $transaction: vi.fn(async (ops: Promise<unknown>[]) => Promise.all(ops)),
}));
vi.mock('../infra/prisma', () => ({ prisma: m }));

import { createApp } from '../app';
import { signAccessToken } from '../modules/auth/tokens';

const app = createApp();
const api = '/api/v1';
const auth = { Authorization: `Bearer ${signAccessToken({ sub: 'u1', role: 'USER' })}` };

const choiceRow = {
  id: 'q1',
  text: 'Savol?',
  codeSnippet: null,
  difficulty: 'JUNIOR',
  topic: { slug: 'backend', name: 'Backend' },
  answer: 'Javob matni',
  explanation: 'Tushuntirish',
  choices: { options: ['A', 'B', 'C', 'D'], correctIndex: 2 },
};

beforeEach(() => {
  vi.clearAllMocks();
  m.user.findUnique.mockResolvedValue({ id: 'u1', role: 'USER', isBlocked: false }); // authenticate uchun
});

describe('Autentifikatsiya talabi', () => {
  it.each([
    ['get', '/topics'],
    ['get', '/questions'],
    ['get', '/flashcards/due'],
    ['post', '/practice/sessions'],
    ['get', '/progress/dashboard'],
  ] as const)('%s %s tokensiz 401 beradi', async (method, path) => {
    const res = await request(app)[method](`${api}${path}`);
    expect(res.status).toBe(401);
  });
});

describe('POST /practice/sessions', () => {
  it('SECURITY: test savollarida to\'g\'ri javob (correctIndex/answer/explanation) mijozga yuborilmaydi', async () => {
    m.question.findMany
      .mockResolvedValueOnce([{ id: 'q1' }]) // id'lar
      .mockResolvedValueOnce([choiceRow]); // tanlangan savollar
    const res = await request(app).post(`${api}/practice/sessions`).set(auth).send({ count: 5 });
    expect(res.status).toBe(200);
    expect(res.body.questions).toHaveLength(1);
    expect(res.body.questions[0].options).toEqual(['A', 'B', 'C', 'D']);

    const raw = JSON.stringify(res.body);
    expect(raw).not.toContain('correctIndex');
    expect(raw).not.toContain('Javob matni');
    expect(raw).not.toContain('Tushuntirish');
  });

  it('savol topilmasa 404, count chegaradan oshsa 400', async () => {
    m.question.findMany.mockResolvedValueOnce([]);
    expect((await request(app).post(`${api}/practice/sessions`).set(auth).send({})).status).toBe(404);
    expect((await request(app).post(`${api}/practice/sessions`).set(auth).send({ count: 500 })).status).toBe(400);
  });

  it('buzuq `choices` li savolni jimgina o\'tkazib yuboradi', async () => {
    m.question.findMany
      .mockResolvedValueOnce([{ id: 'q1' }])
      .mockResolvedValueOnce([{ ...choiceRow, choices: { options: ['faqat bitta'], correctIndex: 0 } }]);
    const res = await request(app).post(`${api}/practice/sessions`).set(auth).send({});
    expect(res.status).toBe(200);
    expect(res.body.questions).toHaveLength(0);
  });
});

describe('POST /practice/answer', () => {
  it('to\'g\'ri javobni tekshiradi, urinishni saqlaydi va javob + tushuntirishni ochadi', async () => {
    m.question.findFirst.mockResolvedValue(choiceRow);
    const res = await request(app).post(`${api}/practice/answer`).set(auth).send({ questionId: 'q1', choiceIndex: 2, timeMs: 4200 });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ correct: true, correctIndex: 2, answer: 'Javob matni', explanation: 'Tushuntirish' });
    expect(m.attempt.create).toHaveBeenCalledWith({
      data: { userId: 'u1', questionId: 'q1', mode: 'PRACTICE', isCorrect: true, userAnswer: 'C', timeMs: 4200 },
    });
  });

  it('noto\'g\'ri javobda correct=false va to\'g\'ri indeksni qaytaradi', async () => {
    m.question.findFirst.mockResolvedValue(choiceRow);
    const res = await request(app).post(`${api}/practice/answer`).set(auth).send({ questionId: 'q1', choiceIndex: 0 });
    expect(res.body).toMatchObject({ correct: false, correctIndex: 2 });
    expect(m.attempt.create).toHaveBeenCalledWith({ data: expect.objectContaining({ isCorrect: false, userAnswer: 'A' }) });
  });

  it('mavjud bo\'lmagan variant raqami (4) 400, yo\'q savol 404 beradi va hech narsa saqlanmaydi', async () => {
    m.question.findFirst.mockResolvedValue(choiceRow);
    const bad = await request(app).post(`${api}/practice/answer`).set(auth).send({ questionId: 'q1', choiceIndex: 4 });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('BAD_CHOICE');

    m.question.findFirst.mockResolvedValue(null);
    expect((await request(app).post(`${api}/practice/answer`).set(auth).send({ questionId: 'yoq', choiceIndex: 0 })).status).toBe(404);
    expect(m.attempt.create).not.toHaveBeenCalled();
  });

  it('manfiy yoki kasr indeks validatsiyadan o\'tmaydi', async () => {
    expect((await request(app).post(`${api}/practice/answer`).set(auth).send({ questionId: 'q1', choiceIndex: -1 })).status).toBe(400);
    expect((await request(app).post(`${api}/practice/answer`).set(auth).send({ questionId: 'q1', choiceIndex: 1.5 })).status).toBe(400);
  });
});

describe('GET /flashcards/due (foydalanuvchi tanlagan mavzu, daraja va kartalar soni)', () => {
  const fresh = (id: string) => ({ id, text: `Savol ${id}?`, answer: 'Javob', explanation: null, codeSnippet: null, difficulty: 'MIDDLE', tags: [], topic: { slug: 'backend', name: 'Backend' } });

  beforeEach(() => {
    m.flashcardProgress.count.mockResolvedValue(1);
    m.question.count.mockResolvedValue(40);
  });

  it('filtr va tanlangan son qo\'llanadi: avval muddati kelganlar, qolgan joy yangi kartalar bilan to\'ladi', async () => {
    m.flashcardProgress.findMany.mockResolvedValue([{ status: 'REVIEW', question: fresh('due1') }]);
    m.question.findMany.mockResolvedValue([fresh('n1'), fresh('n2')]);

    const res = await request(app).get(`${api}/flashcards/due?topic=backend&difficulty=MIDDLE&limit=100`).set(auth);
    expect(res.status).toBe(200);
    expect(res.body.counts).toEqual({ due: 1, fresh: 40 });
    expect(res.body.items.map((i: { question: { id: string }; status: string }) => [i.question.id, i.status])).toEqual([['due1', 'REVIEW'], ['n1', 'NEW'], ['n2', 'NEW']]);

    const filter = { status: 'PUBLISHED', topic: { slug: 'backend' }, difficulty: 'MIDDLE' };
    expect(m.flashcardProgress.findMany.mock.calls[0]![0]).toMatchObject({ where: { userId: 'u1', question: filter }, take: 100 });
    expect(m.question.findMany.mock.calls[0]![0]).toMatchObject({ where: { ...filter, progress: { none: { userId: 'u1' } } }, take: 99 });
  });

  it('son 1-100 oralig\'ida bo\'lishi shart, berilmasa 20', async () => {
    m.flashcardProgress.findMany.mockResolvedValue([]);
    m.question.findMany.mockResolvedValue([]);
    expect((await request(app).get(`${api}/flashcards/due?limit=101`).set(auth)).status).toBe(400);
    expect((await request(app).get(`${api}/flashcards/due?difficulty=EXPERT`).set(auth)).status).toBe(400);
    expect((await request(app).get(`${api}/flashcards/due`).set(auth)).status).toBe(200);
    expect(m.flashcardProgress.findMany.mock.calls[0]![0].take).toBe(20);
  });
});

describe('POST /flashcards/:id/review', () => {
  const review = (body: object) => request(app).post(`${api}/flashcards/q1/review`).set(auth).send(body);

  it('birinchi "Bildim": 1 kunlik interval, progress va urinish bitta tranzaksiyada saqlanadi', async () => {
    m.question.findFirst.mockResolvedValue({ id: 'q1' });
    m.flashcardProgress.findUnique.mockResolvedValue(null);
    const res = await review({ knew: true });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'LEARNING', intervalDays: 1 });
    expect(m.$transaction).toHaveBeenCalledTimes(1);
    expect(m.flashcardProgress.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId_questionId: { userId: 'u1', questionId: 'q1' } },
        create: expect.objectContaining({ userId: 'u1', questionId: 'q1', repetitions: 1, intervalDays: 1 }),
      }),
    );
    expect(m.attempt.create).toHaveBeenCalledWith({
      data: { userId: 'u1', questionId: 'q1', mode: 'FLASHCARD', isCorrect: true },
    });
  });

  it('ikkinchi muvaffaqiyatli takrorlash 6 kunlik interval beradi', async () => {
    m.question.findFirst.mockResolvedValue({ id: 'q1' });
    m.flashcardProgress.findUnique.mockResolvedValue({ repetitions: 1, intervalDays: 1, easeFactor: 2.5 });
    const res = await review({ knew: true });
    expect(res.body).toMatchObject({ status: 'REVIEW', intervalDays: 6 });
  });

  it('"Bilmadim" kartani tez orada qaytaradi va urinishni noto\'g\'ri deb yozadi', async () => {
    m.question.findFirst.mockResolvedValue({ id: 'q1' });
    m.flashcardProgress.findUnique.mockResolvedValue({ repetitions: 3, intervalDays: 15, easeFactor: 2.4 });
    const res = await review({ knew: false });
    expect(res.body).toMatchObject({ status: 'LEARNING', intervalDays: 0 });
    expect(new Date(res.body.nextReviewAt).getTime() - Date.now()).toBeLessThan(11 * 60_000);
    expect(m.attempt.create).toHaveBeenCalledWith({ data: expect.objectContaining({ isCorrect: false }) });
  });

  it('bo\'sh tana 400, mavjud bo\'lmagan savol 404', async () => {
    expect((await review({})).status).toBe(400);
    m.question.findFirst.mockResolvedValue(null);
    expect((await review({ knew: true })).status).toBe(404);
    expect(m.flashcardProgress.upsert).not.toHaveBeenCalled();
  });
});

describe('GET /questions', () => {
  it('filtrni Prisma\'ga uzatadi va sahifalangan natija qaytaradi', async () => {
    m.question.count.mockResolvedValue(45);
    m.question.findMany.mockResolvedValue([]);
    const res = await request(app).get(`${api}/questions?topic=backend&difficulty=MIDDLE&q=jwt&page=3&limit=10`).set(auth);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ items: [], total: 45, page: 3, limit: 10 });
    expect(m.question.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 20,
        take: 10,
        where: expect.objectContaining({ status: 'PUBLISHED', topic: { slug: 'backend' }, difficulty: 'MIDDLE' }),
      }),
    );
  });

  it('noto\'g\'ri parametr (limit=1000) 400 beradi', async () => {
    expect((await request(app).get(`${api}/questions?limit=1000`).set(auth)).status).toBe(400);
  });
});
