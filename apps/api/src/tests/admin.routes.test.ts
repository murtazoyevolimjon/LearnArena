import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  topic: { findUnique: vi.fn(), findMany: vi.fn() },
  question: {
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn(),
    deleteMany: vi.fn(),
    delete: vi.fn(),
  },
  pdfImport: { create: vi.fn(), findMany: vi.fn(), findUnique: vi.fn(), update: vi.fn(), updateMany: vi.fn(), delete: vi.fn() },
  auditLog: { create: vi.fn() },
  $transaction: vi.fn(async (ops: unknown[]) => Promise.all(ops)),
}));
vi.mock('../infra/prisma', () => ({ prisma: m }));

const ai = vi.hoisted(() => ({ aiEnabled: vi.fn(), aiModel: vi.fn(() => 'test-model'), generateAnswers: vi.fn(), extractQuestions: vi.fn() }));
vi.mock('../modules/ai/ai', () => ai);

const pipe = vi.hoisted(() => ({
  runImport: vi.fn(async () => undefined),
  fillMissingAnswers: vi.fn(async () => ({ filled: 0, failed: 0 })),
  reclassifyTopics: vi.fn(async () => ({ moved: 0, unresolved: 0 })),
  startInBackground: vi.fn((_id: string, job: () => Promise<unknown>) => void job()),
  failStuckImports: vi.fn(),
}));
vi.mock('../modules/imports/pipeline', () => pipe);

import { createApp } from '../app';
import { signAccessToken } from '../modules/auth/tokens';
import { hashQuestion } from '../modules/content/rules';

const app = createApp();
const api = '/api/v1/admin';
const tokenFor = (role: 'ADMIN' | 'USER') => ({ Authorization: `Bearer ${signAccessToken({ sub: 'a1', role })}` });
const admin = tokenFor('ADMIN');

const qRow = (over = {}) => ({
  id: 'q1',
  text: 'Closure nima?',
  answer: 'Javob',
  explanation: null,
  codeSnippet: null,
  difficulty: 'JUNIOR',
  tags: [],
  status: 'DRAFT',
  aiGenerated: false,
  choices: null,
  importId: null,
  createdAt: new Date('2026-11-10T10:00:00Z'),
  topic: { slug: 'frontend', name: 'Frontend' },
  contentHash: hashQuestion('Closure nima?'),
  ...over,
});

const valid = { topic: 'frontend', text: 'Closure nima?', answer: 'Javob', difficulty: 'JUNIOR', status: 'PUBLISHED' };

beforeEach(() => {
  vi.clearAllMocks();
  m.user.findUnique.mockResolvedValue({ id: 'a1', role: 'ADMIN', isBlocked: false });
  m.topic.findUnique.mockResolvedValue({ id: 't1', slug: 'frontend', name: 'Frontend' });
  m.question.findFirst.mockResolvedValue(null);
  ai.aiEnabled.mockReturnValue(true);
});

describe('Admin himoyasi', () => {
  const routes = [
    ['get', '/questions'],
    ['post', '/questions'],
    ['patch', '/questions/q1'],
    ['delete', '/questions/q1'],
    ['get', '/imports'],
    ['post', '/imports'],
    ['post', '/imports/i1/publish'],
    ['post', '/imports/i1/fill-answers'],
    ['post', '/imports/i1/classify'],
    ['delete', '/imports/i1'],
    ['post', '/ai/suggest'],
    ['get', '/ai/status'],
  ] as const;

  it.each(routes)('%s %s tokensiz 401 beradi', async (method, path) => {
    expect((await request(app)[method](`${api}${path}`)).status).toBe(401);
  });

  it.each(routes)('%s %s oddiy foydalanuvchiga 403 beradi va hech narsa o\'zgarmaydi', async (method, path) => {
    m.user.findUnique.mockResolvedValue({ id: 'u9', role: 'USER', isBlocked: false });
    const res = await request(app)[method](`${api}${path}`).set(tokenFor('USER')).send({});
    expect(res.status).toBe(403);
    expect(m.question.create).not.toHaveBeenCalled();
    expect(m.question.delete).not.toHaveBeenCalled();
    expect(m.pdfImport.create).not.toHaveBeenCalled();
  });
});

describe('POST /admin/questions (qo\'lda qo\'shish)', () => {
  it('javobli savolni nashr qiladi va audit logga yozadi', async () => {
    m.question.create.mockResolvedValue(qRow({ status: 'PUBLISHED' }));
    const res = await request(app).post(`${api}/questions`).set(admin).send({ ...valid, tags: ['JS', ' react '] });
    expect(res.status).toBe(201);
    expect(res.body.question).toMatchObject({ id: 'q1', status: 'PUBLISHED', options: null });

    const data = m.question.create.mock.calls[0]![0].data;
    expect(data).toMatchObject({ topicId: 't1', type: 'OPEN', status: 'PUBLISHED', createdById: 'a1', tags: ['js', 'react'], contentHash: hashQuestion('Closure nima?') });
    expect(m.auditLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ adminId: 'a1', action: 'question.create', entity: 'Question', entityId: 'q1' }),
    });
  });

  it('JAVOB IXTIYORIY: javobsiz savol qoralama bo\'lib saqlanadi', async () => {
    m.question.create.mockResolvedValue(qRow({ answer: '' }));
    const res = await request(app).post(`${api}/questions`).set(admin).send({ topic: 'frontend', text: 'Hoisting nima?' });
    expect(res.status).toBe(201);
    expect(m.question.create.mock.calls[0]![0].data).toMatchObject({ answer: '', status: 'DRAFT' });
  });

  it('javobsiz savolni nashr qilib bo\'lmaydi (o\'quvchiga bo\'sh karta chiqmasin)', async () => {
    const res = await request(app).post(`${api}/questions`).set(admin).send({ ...valid, answer: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.message).toMatch(/javob kerak/);
    expect(m.question.create).not.toHaveBeenCalled();
  });

  it('test variantlari bilan saqlanadi (MCQ)', async () => {
    m.question.create.mockResolvedValue(qRow({ choices: { options: ['a', 'b', 'c', 'd'], correctIndex: 1 } }));
    const res = await request(app).post(`${api}/questions`).set(admin).send({ ...valid, options: ['a', 'b', 'c', 'd'], correctIndex: 1 });
    expect(res.status).toBe(201);
    expect(m.question.create.mock.calls[0]![0].data).toMatchObject({ type: 'MCQ', choices: { options: ['a', 'b', 'c', 'd'], correctIndex: 1 } });
    expect(res.body.question).toMatchObject({ options: ['a', 'b', 'c', 'd'], correctIndex: 1 });
  });

  it('noto\'g\'ri variantlar (indekssiz, takror, bitta) 400 beradi', async () => {
    for (const bad of [{ options: ['a', 'b'] }, { options: ['a', 'a'], correctIndex: 0 }, { options: ['a'], correctIndex: 0 }, { options: ['a', 'b'], correctIndex: 5 }]) {
      expect((await request(app).post(`${api}/questions`).set(admin).send({ ...valid, ...bad })).status).toBe(400);
    }
    expect(m.question.create).not.toHaveBeenCalled();
  });

  it('dublikat savol 409 beradi va mavjud savol id\'sini qaytaradi', async () => {
    m.question.findFirst.mockResolvedValue({ id: 'old1' });
    const res = await request(app).post(`${api}/questions`).set(admin).send(valid);
    expect(res.status).toBe(409);
    expect(res.body.error.details).toEqual({ id: 'old1' });
  });

  it('mavjud bo\'lmagan mavzu va qisqa savol 400 beradi', async () => {
    m.topic.findUnique.mockResolvedValue(null);
    expect((await request(app).post(`${api}/questions`).set(admin).send(valid)).status).toBe(400);
    expect((await request(app).post(`${api}/questions`).set(admin).send({ ...valid, text: 'qisqa' })).status).toBe(400);
  });

  it('SECURITY: mijoz yuborgan createdById, status=ARCHIVED kabi ortiqcha maydonlar e\'tiborsiz qoldiriladi', async () => {
    m.question.create.mockResolvedValue(qRow());
    await request(app).post(`${api}/questions`).set(admin).send({ ...valid, createdById: 'hujumchi', importId: 'x', aiGenerated: true });
    const data = m.question.create.mock.calls[0]![0].data;
    expect(data.createdById).toBe('a1');
    expect(data.importId).toBeUndefined();
    expect(data.aiGenerated).toBeUndefined();
  });
});

describe('PATCH /admin/questions/:id', () => {
  it('admin javobni o\'zi tahrirlasa "AI yozgan" belgisi olinadi', async () => {
    m.question.findUnique.mockResolvedValue(qRow({ answer: 'AI javobi', aiGenerated: true }));
    m.question.update.mockResolvedValue(qRow({ answer: 'Tuzatilgan javob' }));
    const res = await request(app).patch(`${api}/questions/q1`).set(admin).send({ answer: 'Tuzatilgan javob' });
    expect(res.status).toBe(200);
    expect(m.question.update.mock.calls[0]![0].data).toMatchObject({ answer: 'Tuzatilgan javob', aiGenerated: false });
  });

  it('javobsiz qoralamani nashr qilib bo\'lmaydi, javob bilan birga bo\'ladi', async () => {
    m.question.findUnique.mockResolvedValue(qRow({ answer: '' }));
    expect((await request(app).patch(`${api}/questions/q1`).set(admin).send({ status: 'PUBLISHED' })).status).toBe(400);

    m.question.update.mockResolvedValue(qRow({ status: 'PUBLISHED' }));
    expect((await request(app).patch(`${api}/questions/q1`).set(admin).send({ status: 'PUBLISHED', answer: 'Endi bor' })).status).toBe(200);
  });

  it('variantlarni olib tashlash choices ni tozalaydi va OPEN turiga qaytaradi', async () => {
    m.question.findUnique.mockResolvedValue(qRow({ choices: { options: ['a', 'b'], correctIndex: 0 } }));
    m.question.update.mockResolvedValue(qRow());
    await request(app).patch(`${api}/questions/q1`).set(admin).send({ options: null });
    const data = m.question.update.mock.calls[0]![0].data;
    expect(data.type).toBe('OPEN');
    expect(String(data.choices)).toContain('DbNull');
  });

  it('matn o\'zgarib boshqa savolning dublikati bo\'lib qolsa 409', async () => {
    m.question.findUnique.mockResolvedValue(qRow());
    m.question.findFirst.mockResolvedValue({ id: 'other' });
    const res = await request(app).patch(`${api}/questions/q1`).set(admin).send({ text: 'Boshqa savol matni?' });
    expect(res.status).toBe(409);
    expect(m.question.update).not.toHaveBeenCalled();
  });

  it('bo\'sh o\'zgarish 400, mavjud bo\'lmagan savol 404', async () => {
    m.question.findUnique.mockResolvedValue(qRow());
    expect((await request(app).patch(`${api}/questions/q1`).set(admin).send({})).status).toBe(400);
    m.question.findUnique.mockResolvedValue(null);
    expect((await request(app).patch(`${api}/questions/yoq`).set(admin).send({ answer: 'x' })).status).toBe(404);
  });
});

describe('DELETE /admin/questions/:id', () => {
  it('o\'chiradi va audit logga yozadi', async () => {
    m.question.findUnique.mockResolvedValue({ id: 'q1', text: 'Closure nima?' });
    const res = await request(app).delete(`${api}/questions/q1`).set(admin);
    expect(res.status).toBe(204);
    expect(m.question.delete).toHaveBeenCalledWith({ where: { id: 'q1' } });
    expect(m.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'question.delete', entityId: 'q1' }) });
  });
  it('mavjud bo\'lmasa 404', async () => {
    m.question.findUnique.mockResolvedValue(null);
    expect((await request(app).delete(`${api}/questions/yoq`).set(admin)).status).toBe(404);
  });
});

describe('AI', () => {
  it('GET /ai/status: kalit bor/yo\'qligini ko\'rsatadi (kalitning o\'zini emas)', async () => {
    const on = await request(app).get(`${api}/ai/status`).set(admin);
    expect(on.body.enabled).toBe(true);
    expect(JSON.stringify(on.body)).not.toMatch(/sk-ant/);
    ai.aiEnabled.mockReturnValue(false);
    expect((await request(app).get(`${api}/ai/status`).set(admin)).body).toEqual({ enabled: false, model: null });
  });

  it('POST /ai/suggest: AI sozlanmagan bo\'lsa 503', async () => {
    ai.aiEnabled.mockReturnValue(false);
    const res = await request(app).post(`${api}/ai/suggest`).set(admin).send({ text: 'Closure nima?' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('AI_NOT_CONFIGURED');
    expect(ai.generateAnswers).not.toHaveBeenCalled();
  });

  it('POST /ai/suggest: javob, 4 ta variant va to\'g\'ri indeks qaytaradi, hech narsa saqlamaydi', async () => {
    ai.generateAnswers.mockResolvedValue(
      new Map([['q', { id: 'q', answer: ' Yopilma. ', explanation: 'Izoh', correct_option: 'Yopilma', wrong_options: ['A', 'B', 'C'], difficulty: 'MIDDLE', tags: [' JS '] }]]),
    );
    const res = await request(app).post(`${api}/ai/suggest`).set(admin).send({ text: 'Closure nima?', codeSnippet: 'let a = 1' });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ answer: 'Yopilma.', explanation: 'Izoh', difficulty: 'MIDDLE', tags: ['js'] });
    expect(res.body.options).toHaveLength(4);
    expect(res.body.options[res.body.correctIndex]).toBe('Yopilma');
    expect(ai.generateAnswers.mock.calls[0]![0]).toEqual([{ id: 'q', question: 'Closure nima?', code: 'let a = 1' }]);
    expect(m.question.create).not.toHaveBeenCalled();
  });

  it('POST /ai/suggest: qisqa matn 400', async () => {
    expect((await request(app).post(`${api}/ai/suggest`).set(admin).send({ text: 'qisqa' })).status).toBe(400);
  });
});

describe('POST /admin/imports (fayl yuklash)', () => {
  const importRow = { id: 'imp1', adminId: 'a1', filename: 'savollar.txt', status: 'PROCESSING', pageCount: 0, chunkCount: 1, processedChunks: 0, topicId: 't1', questionsFound: 0, duplicatesSkipped: 0, useAi: true, generateAnswers: true, error: null, createdAt: new Date() };
  const txt = Buffer.from('1. Closure nima?\nJavob: Yopilma\n2. Hoisting nima?', 'utf8');

  it('TXT faylni qabul qiladi (202), importni yaratadi va fon jarayonini ishga tushiradi', async () => {
    m.pdfImport.create.mockResolvedValue(importRow);
    const res = await request(app).post(`${api}/imports`).set(admin).field('topic', 'frontend').field('generateAnswers', 'false').attach('file', txt, 'savollar.txt');
    expect(res.status).toBe(202);
    expect(res.body.import).toMatchObject({ id: 'imp1', status: 'PROCESSING', topic: { slug: 'frontend' } });

    expect(m.pdfImport.create.mock.calls[0]![0].data).toMatchObject({ adminId: 'a1', filename: 'savollar.txt', storagePath: 'memory', topicId: 't1', useAi: true, generateAnswers: false });
    expect(pipe.runImport).toHaveBeenCalledWith('imp1', [expect.stringContaining('Closure nima?')], 'a1');
    expect(m.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'import.create' }) });
  });

  it('SECURITY: .exe (MZ) faylni .pdf nomi bilan yuklab bo\'lmaydi', async () => {
    const res = await request(app).post(`${api}/imports`).set(admin).field('topic', 'frontend').attach('file', Buffer.from('MZ\x90\x00binary exe'), 'savollar.pdf');
    expect(res.status).toBe(400);
    expect(m.pdfImport.create).not.toHaveBeenCalled();
    expect(pipe.runImport).not.toHaveBeenCalled();
  });

  it('fayl yo\'q yoki mavzu noma\'lum bo\'lsa 400', async () => {
    expect((await request(app).post(`${api}/imports`).set(admin).field('topic', 'frontend')).status).toBe(400);
    m.topic.findUnique.mockResolvedValue(null);
    expect((await request(app).post(`${api}/imports`).set(admin).field('topic', 'yoq').attach('file', txt, 'a.txt')).status).toBe(400);
    expect(m.pdfImport.create).not.toHaveBeenCalled();
  });

  it('mavzu berilmasa: AI bor bo\'lsa avtomatik rejim (topicId null), AI yo\'q bo\'lsa 400', async () => {
    m.pdfImport.create.mockResolvedValue({ ...importRow, topicId: null });
    const res = await request(app).post(`${api}/imports`).set(admin).field('topic', '').attach('file', txt, 'a.txt');
    expect(res.status).toBe(202);
    expect(res.body.import.topic).toBeNull();
    expect(m.pdfImport.create.mock.calls[0]![0].data).toMatchObject({ topicId: null });
    expect(m.topic.findUnique).not.toHaveBeenCalled();
    expect(pipe.runImport).toHaveBeenCalledTimes(1);

    vi.clearAllMocks();
    m.user.findUnique.mockResolvedValue({ id: 'a1', role: 'ADMIN', isBlocked: false });
    ai.aiEnabled.mockReturnValue(false);
    const off = await request(app).post(`${api}/imports`).set(admin).attach('file', txt, 'a.txt');
    expect(off.status).toBe(400);
    expect(off.body.error.details.topic[0]).toMatch(/Mavzuni tanlang/);
    expect(m.pdfImport.create).not.toHaveBeenCalled();
  });

  it('10 MB dan katta fayl 413 beradi', async () => {
    const big = Buffer.alloc(10 * 1024 * 1024 + 1024, 'a');
    const res = await request(app).post(`${api}/imports`).set(admin).field('topic', 'frontend').attach('file', big, 'katta.txt');
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('TOO_LARGE');
  });

  it('bir nechta fayl yuborib bo\'lmaydi', async () => {
    const res = await request(app).post(`${api}/imports`).set(admin).field('topic', 'frontend').attach('file', txt, 'a.txt').attach('file', txt, 'b.txt');
    expect(res.status).toBe(400);
  });
});

describe('Import: nashr va o\'chirish', () => {
  const imp = { id: 'imp1', status: 'REVIEW', topicId: 't1' };

  it('faqat javobi bor qoralamalarni nashr qiladi', async () => {
    m.pdfImport.findUnique.mockResolvedValue(imp);
    m.question.updateMany.mockResolvedValue({ count: 7 });
    m.question.count.mockResolvedValue(0);
    const res = await request(app).post(`${api}/imports/imp1/publish`).set(admin).send({});
    expect(res.status).toBe(200);
    expect(res.body.published).toBe(7);
    expect(m.question.updateMany).toHaveBeenCalledWith({
      where: { importId: 'imp1', status: 'DRAFT', answer: { not: '' } },
      data: { status: 'PUBLISHED' },
    });
    expect(m.pdfImport.update).toHaveBeenCalledWith({ where: { id: 'imp1' }, data: { status: 'PUBLISHED' } }); // qoralama qolmadi
  });

  it('tanlangan id\'lar bo\'yicha nashr qilganda faqat shu importnikini o\'zgartiradi', async () => {
    m.pdfImport.findUnique.mockResolvedValue(imp);
    m.question.updateMany.mockResolvedValue({ count: 1 });
    m.question.count.mockResolvedValue(3);
    await request(app).post(`${api}/imports/imp1/publish`).set(admin).send({ ids: ['q1'] });
    expect(m.question.updateMany.mock.calls[0]![0].where).toMatchObject({ importId: 'imp1', id: { in: ['q1'] } });
    expect(m.pdfImport.update).not.toHaveBeenCalled(); // hali qoralamalar bor
  });

  it('qayta ishlanayotgan importni nashr/o\'chirib bo\'lmaydi (409)', async () => {
    m.pdfImport.findUnique.mockResolvedValue({ ...imp, status: 'PROCESSING' });
    expect((await request(app).post(`${api}/imports/imp1/publish`).set(admin).send({})).status).toBe(409);
    expect((await request(app).delete(`${api}/imports/imp1`).set(admin)).status).toBe(409);
  });

  it('o\'chirishda faqat qoralamalar o\'chadi, nashr qilinganlar saqlanadi', async () => {
    m.pdfImport.findUnique.mockResolvedValue(imp);
    m.question.deleteMany.mockResolvedValue({ count: 4 });
    const res = await request(app).delete(`${api}/imports/imp1`).set(admin);
    expect(res.status).toBe(204);
    expect(m.question.deleteMany).toHaveBeenCalledWith({ where: { importId: 'imp1', status: 'DRAFT' } });
    expect(m.question.updateMany).toHaveBeenCalledWith({ where: { importId: 'imp1' }, data: { importId: null } });
  });

  it('fill-answers: AI sozlanmagan bo\'lsa 503, bor bo\'lsa fon jarayonini ishga tushiradi', async () => {
    m.pdfImport.findUnique.mockResolvedValue(imp);
    ai.aiEnabled.mockReturnValue(false);
    expect((await request(app).post(`${api}/imports/imp1/fill-answers`).set(admin)).status).toBe(503);

    ai.aiEnabled.mockReturnValue(true);
    m.topic.findMany.mockResolvedValue([{ id: 't1', slug: 'frontend', name: 'Frontend' }]);
    m.pdfImport.updateMany.mockResolvedValue({ count: 1 });
    m.pdfImport.findUnique.mockResolvedValue({ ...imp, filename: 'f.pdf', pageCount: 1, chunkCount: 1, processedChunks: 1, questionsFound: 3, duplicatesSkipped: 0, useAi: true, generateAnswers: true, error: null, createdAt: new Date() });
    const res = await request(app).post(`${api}/imports/imp1/fill-answers`).set(admin);
    expect(res.status).toBe(202);
    expect(res.body.import.status).toBe('PROCESSING');
    expect(pipe.fillMissingAnswers).toHaveBeenCalledWith('imp1', 'a1');
  });

  it('fill-answers: ikki marta bosilsa ikkinchisi 409 oladi va AI qayta ishga tushmaydi', async () => {
    m.pdfImport.findUnique.mockResolvedValue(imp); // ikkala so'rov ham eski REVIEW holatini o'qigan
    m.pdfImport.updateMany.mockResolvedValue({ count: 0 });
    expect((await request(app).post(`${api}/imports/imp1/fill-answers`).set(admin)).status).toBe(409);
    expect(pipe.fillMissingAnswers).not.toHaveBeenCalled();
  });

  describe('classify (qoralamalarni AI mavzularga qayta ajratadi)', () => {
    const full = { ...imp, filename: 'f.txt', pageCount: 0, chunkCount: 1, processedChunks: 1, questionsFound: 3, duplicatesSkipped: 0, useAi: true, generateAnswers: true, error: null, createdAt: new Date() };

    beforeEach(() => {
      m.pdfImport.findUnique.mockResolvedValue(full);
      m.topic.findMany.mockResolvedValue([{ id: 't1', slug: 'frontend', name: 'Frontend' }]);
      m.question.count.mockResolvedValue(3);
      m.pdfImport.updateMany.mockResolvedValue({ count: 1 });
    });

    it('importni band qiladi va fon jarayonini ishga tushiradi (202)', async () => {
      const res = await request(app).post(`${api}/imports/imp1/classify`).set(admin);
      expect(res.status).toBe(202);
      expect(res.body.import.status).toBe('PROCESSING');
      expect(m.pdfImport.updateMany).toHaveBeenCalledWith({ where: { id: 'imp1', status: { not: 'PROCESSING' } }, data: { status: 'PROCESSING' } });
      expect(pipe.reclassifyTopics).toHaveBeenCalledWith('imp1', 'a1');
      expect(m.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'import.classify' }) });
    });

    it('allaqachon ishlayotgan bo\'lsa (ikki marta bosilgan) 409 va ikkinchi jarayon boshlanmaydi', async () => {
      m.pdfImport.updateMany.mockResolvedValue({ count: 0 });
      expect((await request(app).post(`${api}/imports/imp1/classify`).set(admin)).status).toBe(409);
      expect(pipe.reclassifyTopics).not.toHaveBeenCalled();
    });

    it('qoralama yo\'q bo\'lsa 400, AI sozlanmagan bo\'lsa 503', async () => {
      m.question.count.mockResolvedValue(0);
      expect((await request(app).post(`${api}/imports/imp1/classify`).set(admin)).status).toBe(400);
      ai.aiEnabled.mockReturnValue(false);
      expect((await request(app).post(`${api}/imports/imp1/classify`).set(admin)).status).toBe(503);
      expect(pipe.reclassifyTopics).not.toHaveBeenCalled();
    });
  });
});

describe('GET /admin/questions', () => {
  it('qoralamalarni ham ko\'rsatadi va importId bo\'yicha asl tartibda qaytaradi', async () => {
    m.question.count.mockResolvedValue(1);
    m.question.findMany.mockResolvedValue([qRow({ answer: '' })]);
    const res = await request(app).get(`${api}/questions?importId=imp1&status=DRAFT`).set(admin);
    expect(res.status).toBe(200);
    expect(res.body.items[0]).toMatchObject({ status: 'DRAFT', answer: '', aiGenerated: false });
    expect(m.question.findMany.mock.calls[0]![0]).toMatchObject({
      where: { status: 'DRAFT', importId: 'imp1' },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  });
});
