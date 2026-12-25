import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  pdfImport: { findUniqueOrThrow: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  question: {
    findMany: vi.fn(),
    createMany: vi.fn(),
    update: vi.fn(),
    updateMany: vi.fn((a: { where: Record<string, any>; data: Record<string, any> }) => a),
  },
  topic: { findMany: vi.fn() },
  $transaction: vi.fn(async (ops: unknown[]) => ops),
  $executeRaw: vi.fn(async (_sql: { values: unknown[] }) => 0),
}));
vi.mock('../infra/prisma', () => ({ prisma: m }));

const ai = vi.hoisted(() => ({ aiEnabled: vi.fn(), extractQuestions: vi.fn(), generateAnswers: vi.fn(), classifyTopics: vi.fn() }));
vi.mock('../modules/ai/ai', () => ai);

import { AppError } from '../common/errors';
import { hashQuestion } from '../modules/content/rules';
import { failStuckImports, fillMissingAnswers, reclassifyTopics, runImport } from '../modules/imports/pipeline';

const TOPICS = [
  { id: 't-fe', slug: 'frontend', name: 'Frontend', description: null },
  { id: 't-be', slug: 'backend', name: 'Backend', description: null },
];

const importRow = (over = {}) => ({
  id: 'imp1',
  adminId: 'admin1',
  topicId: 'topic1',
  defaultDifficulty: null,
  useAi: false,
  generateAnswers: false,
  error: null,
  ...over,
});

/** question.findMany ikki xil maqsadda chaqiriladi: dublikat tekshiruvi va javobsiz qoralamalar */
function mockFindMany(existingHashes: string[] = [], drafts: unknown[] = []) {
  m.question.findMany.mockImplementation(async (args: { where: Record<string, unknown> }) =>
    'contentHash' in args.where ? existingHashes.map((contentHash) => ({ contentHash })) : drafts,
  );
}

/** Javoblarni yozgan bitta UPDATE'ning qatorlari (har qatorda 6 ta parametr, oxirida importId) */
const savedRows = (call = 0) => {
  const v = m.$executeRaw.mock.calls[call]![0].values;
  return Array.from({ length: (v.length - 1) / 6 }, (_, i) => {
    const [id, answer, explanation, tags, difficulty, choices] = v.slice(i * 6, i * 6 + 6);
    return { id, answer, explanation, tags, difficulty, choices: choices ? JSON.parse(choices as string) : null };
  });
};

const lastImportUpdate = () => m.pdfImport.update.mock.calls.map((c) => c[0].data);
const finalStatus = () => lastImportUpdate().filter((d) => d.status).at(-1)?.status;

beforeEach(() => {
  vi.clearAllMocks();
  ai.aiEnabled.mockReturnValue(false);
  m.question.findMany.mockReset();
  m.pdfImport.findUniqueOrThrow.mockResolvedValue(importRow());
  m.topic.findMany.mockResolvedValue(TOPICS);
});

describe('runImport: AI\'siz (heuristic)', () => {
  it('savollarni QORALAMA sifatida saqlaydi, javobi borini oladi, mavjud savolni dublikat deb o\'tkazadi', async () => {
    mockFindMany([hashQuestion('Mavjud savol?')]);
    await runImport('imp1', ['1. HTTP nima?\nJavob: Protokol\n2. REST nima?\n3. Mavjud savol?'], 'admin1');

    const data = m.question.createMany.mock.calls[0]![0].data as Record<string, unknown>[];
    expect(data.map((d) => d.text)).toEqual(['HTTP nima?', 'REST nima?']);
    expect(data.map((d) => d.answer)).toEqual(['Protokol', '']);
    for (const d of data) {
      expect(d).toMatchObject({ status: 'DRAFT', topicId: 'topic1', importId: 'imp1', createdById: 'admin1', type: 'OPEN' });
    }
    expect(lastImportUpdate()).toContainEqual(expect.objectContaining({ questionsFound: 2, duplicatesSkipped: 1 }));
    expect(finalStatus()).toBe('REVIEW');
    expect(ai.extractQuestions).not.toHaveBeenCalled();
  });

  it('fayl ichidagi takroriy savolni bir marta saqlaydi', async () => {
    mockFindMany();
    await runImport('imp1', ['1. HTTP nima?\n2. http   NIMA?\n3. Boshqa savol matni?'], 'admin1');
    expect(m.question.createMany.mock.calls[0]![0].data).toHaveLength(2);
    expect(lastImportUpdate()).toContainEqual(expect.objectContaining({ questionsFound: 2, duplicatesSkipped: 1 }));
  });

  it('tanlangan standart qiyinlikni qo\'llaydi', async () => {
    m.pdfImport.findUniqueOrThrow.mockResolvedValue(importRow({ defaultDifficulty: 'SENIOR' }));
    mockFindMany();
    await runImport('imp1', ['1. Birinchi savol matni?\n2. Ikkinchi savol matni?'], 'admin1');
    expect((m.question.createMany.mock.calls[0]![0].data as { difficulty: string }[]).every((d) => d.difficulty === 'SENIOR')).toBe(true);
  });

  it('savol topilmasa import FAILED bo\'ladi va tushunarli xato yoziladi', async () => {
    mockFindMany();
    await runImport('imp1', ['Bu yerda hech qanday savol yo\'q, faqat oddiy gaplar.'], 'admin1');
    expect(m.question.createMany).not.toHaveBeenCalled();
    expect(finalStatus()).toBe('FAILED');
    expect(lastImportUpdate().some((d) => /savol ajratib bo'lmadi/.test(d.error ?? ''))).toBe(true);
  });

  it('N+1 yo\'q: bo\'laklar soni qancha bo\'lsa ham import yozuvi BIR marta yangilanadi', async () => {
    mockFindMany();
    await runImport('imp1', ['1. Birinchi savol matni?\n2. Yana bitta savol matni?', 'bo\'sh bo\'lak', 'yana bo\'sh'], 'admin1');
    const updates = lastImportUpdate();
    expect(updates).toHaveLength(1);
    expect(updates[0]).toMatchObject({ processedChunks: 3, questionsFound: 2, status: 'REVIEW' });
  });
});

describe('runImport: AI bilan', () => {
  beforeEach(() => {
    ai.aiEnabled.mockReturnValue(true);
    m.pdfImport.findUniqueOrThrow.mockResolvedValue(importRow({ useAi: true, generateAnswers: true }));
  });

  const extracted = (question: string, answer: string | null = null) => ({
    question,
    answer,
    explanation: null,
    code_snippet: null,
    options: null,
    correct_index: null,
    difficulty: 'MIDDLE',
    tags: ['http'],
  });

  it('AI rejimida har bo\'lakdan keyin jarayon ko\'rsatkichini yangilaydi (admin kutayotganda ko\'radi)', async () => {
    m.pdfImport.findUniqueOrThrow.mockResolvedValue(importRow({ useAi: true, generateAnswers: false }));
    ai.extractQuestions.mockResolvedValue([]);
    mockFindMany();
    await runImport('imp1', ['birinchi bo\'lak', 'ikkinchi bo\'lak'], 'admin1');
    const progress = lastImportUpdate().filter((d) => 'processedChunks' in d).map((d) => d.processedChunks);
    expect(progress).toEqual([1, 2, 2]); // ikki bo'lak + yakuniy yozuv
  });

  it('AI ajratgan savollarni saqlaydi, javobsizlarga AI javob yozadi va "AI yozgan" deb belgilaydi', async () => {
    ai.extractQuestions.mockResolvedValue([extracted('HTTP nima?', 'Protokol'), extracted('REST nima?')]);
    mockFindMany([], [{ id: 'q-rest', text: 'REST nima?', codeSnippet: null, explanation: null, tags: ['http'], choices: null }]);
    ai.generateAnswers.mockResolvedValue(
      new Map([['q-rest', { id: 'q-rest', answer: 'Arxitektura uslubi.', explanation: 'Resurslarga asoslangan.', correct_option: 'Arxitektura uslubi', wrong_options: ['Dasturlash tili', 'Ma\'lumotlar bazasi', 'Operatsion tizim'], difficulty: 'SENIOR', tags: ['rest'] }]]),
    );

    await runImport('imp1', ['hujjat matni'], 'admin1');

    // Javobi hujjatda bor savol AI'siz saqlanadi, AI uni to'qimaydi
    const created = m.question.createMany.mock.calls[0]![0].data as { text: string; answer: string }[];
    expect(created.map((c) => [c.text, c.answer])).toEqual([['HTTP nima?', 'Protokol'], ['REST nima?', '']]);

    // Faqat javobsizga so'rov yuborilgan
    expect(ai.generateAnswers).toHaveBeenCalledTimes(1);
    expect(ai.generateAnswers.mock.calls[0]![0]).toEqual([{ id: 'q-rest', question: 'REST nima?', code: null }]);

    const [row] = savedRows();
    expect(row).toMatchObject({ id: 'q-rest', answer: 'Arxitektura uslubi.', explanation: 'Resurslarga asoslangan.', difficulty: 'SENIOR' });
    expect(row!.choices.options).toHaveLength(4);
    expect(row!.choices.options[row!.choices.correctIndex]).toBe('Arxitektura uslubi');
    expect(finalStatus()).toBe('REVIEW');
  });

  it('generateAnswers=false bo\'lsa AI javob yozmaydi (faqat ajratadi)', async () => {
    m.pdfImport.findUniqueOrThrow.mockResolvedValue(importRow({ useAi: true, generateAnswers: false }));
    ai.extractQuestions.mockResolvedValue([extracted('REST nima?')]);
    mockFindMany();
    await runImport('imp1', ['matn'], 'admin1');
    expect(ai.generateAnswers).not.toHaveBeenCalled();
    expect(finalStatus()).toBe('REVIEW');
  });

  it('useAi=false bo\'lsa AI kaliti bor bo\'lsa ham AI ishlatilmaydi', async () => {
    m.pdfImport.findUniqueOrThrow.mockResolvedValue(importRow({ useAi: false, generateAnswers: false }));
    mockFindMany();
    await runImport('imp1', ['1. Birinchi savol matni?\n2. Ikkinchi savol matni?'], 'admin1');
    expect(ai.extractQuestions).not.toHaveBeenCalled();
    expect(m.question.createMany).toHaveBeenCalled();
  });

  it('kalit noto\'g\'ri (AI_AUTH) bo\'lsa qolgan bo\'laklarni urinmaydi va import FAILED bo\'ladi', async () => {
    ai.extractQuestions.mockRejectedValue(new AppError(502, 'AI_AUTH', 'AI kaliti noto\'g\'ri'));
    mockFindMany();
    await runImport('imp1', ['bir', 'ikki', 'uch'], 'admin1');
    expect(ai.extractQuestions).toHaveBeenCalledTimes(1);
    expect(finalStatus()).toBe('FAILED');
    expect(lastImportUpdate().some((d) => /1-bo'lak: AI kaliti noto'g'ri/.test(d.error ?? ''))).toBe(true);
  });

  it('bitta bo\'lak xato bersa qolganlari davom etadi (qisman natija saqlanadi)', async () => {
    ai.extractQuestions
      .mockRejectedValueOnce(new AppError(502, 'AI_ERROR', 'AI xizmati javob bermadi'))
      .mockResolvedValueOnce([extracted('Ikkinchi bo\'lakdagi savol?')]);
    m.pdfImport.findUniqueOrThrow.mockResolvedValue(importRow({ useAi: true, generateAnswers: false }));
    mockFindMany();
    await runImport('imp1', ['bir', 'ikki'], 'admin1');
    expect(m.question.createMany.mock.calls[0]![0].data).toHaveLength(1);
    expect(lastImportUpdate().some((d) => /1-bo'lak/.test(d.error ?? ''))).toBe(true);
    expect(finalStatus()).toBe('REVIEW');
  });
});

describe('runImport: mavzu tanlanmagan (AI o\'zi mavzularga ajratadi)', () => {
  beforeEach(() => {
    ai.aiEnabled.mockReturnValue(true);
    m.pdfImport.findUniqueOrThrow.mockResolvedValue(importRow({ topicId: null }));
  });

  it('har savol AI tanlagan mavzuga tushadi; aniqlanmagani birinchi mavzuga qo\'yiladi va bu haqda yoziladi', async () => {
    mockFindMany();
    ai.classifyTopics.mockResolvedValue(new Map([['0', 'backend']]));
    await runImport('imp1', ['1. REST API nima degani?\n2. CSS flexbox nima uchun kerak?'], 'admin1');

    const [items, topics] = ai.classifyTopics.mock.calls[0]!;
    expect(items).toEqual([{ id: '0', question: 'REST API nima degani?' }, { id: '1', question: 'CSS flexbox nima uchun kerak?' }]);
    expect(topics).toEqual(TOPICS);
    // Model tashlab ketgan savol bir marta qayta so'raladi (faqat o'sha savol), keyin to'xtaydi
    expect(ai.classifyTopics).toHaveBeenCalledTimes(2);
    expect(ai.classifyTopics.mock.calls[1]![0]).toEqual([{ id: '1', question: 'CSS flexbox nima uchun kerak?' }]);

    const data = m.question.createMany.mock.calls[0]![0].data as { text: string; topicId: string }[];
    expect(data.map((d) => d.topicId)).toEqual(['t-be', 't-fe']);
    expect(lastImportUpdate().some((d) => /1 ta savolning mavzusi aniqlanmadi.*Frontend/.test(d.error ?? ''))).toBe(true);
    expect(finalStatus()).toBe('REVIEW');
  });

  it('savollar 40 tadan paketlab ajratiladi; bitta paket xato bersa import to\'xtamaydi', async () => {
    mockFindMany();
    const text = Array.from({ length: 45 }, (_, i) => `${i + 1}. Savol raqami ${i + 1} nima haqida?`).join('\n');
    ai.classifyTopics
      .mockRejectedValueOnce(new AppError(429, 'AI_RATE_LIMITED', 'AI limiti to\'ldi'))
      .mockResolvedValueOnce(new Map(Array.from({ length: 5 }, (_, i) => [String(40 + i), 'backend'] as const)));
    await runImport('imp1', [text], 'admin1');

    expect(ai.classifyTopics.mock.calls.map((c) => c[0].length)).toEqual([40, 5]); // xato paket qayta urinilmaydi
    const data = m.question.createMany.mock.calls[0]![0].data as { topicId: string }[];
    expect(data).toHaveLength(45);
    expect(data.slice(40).every((d) => d.topicId === 't-be')).toBe(true);
    expect(data.slice(0, 40).every((d) => d.topicId === 't-fe')).toBe(true); // xato paket: standart mavzu
    expect(lastImportUpdate().some((d) => /Mavzuga ajratish \(1-40\): AI limiti/.test(d.error ?? ''))).toBe(true);
    expect(finalStatus()).toBe('REVIEW');
  });

  it('mavzu tanlangan bo\'lsa AI mavzuga ajratmaydi', async () => {
    m.pdfImport.findUniqueOrThrow.mockResolvedValue(importRow({ topicId: 'topic1' }));
    mockFindMany();
    await runImport('imp1', ['1. Birinchi savol matni?\n2. Ikkinchi savol matni?'], 'admin1');
    expect(ai.classifyTopics).not.toHaveBeenCalled();
    expect(m.topic.findMany).not.toHaveBeenCalled();
  });
});

describe('reclassifyTopics (mavjud qoralamalarni qayta ajratish)', () => {
  const draft = (id: string, topicId = 't-be') => ({ id, text: `Savol ${id} matni?`, topicId });

  beforeEach(() => ai.aiEnabled.mockReturnValue(true));

  it('faqat mavzusi o\'zgarganlarni ko\'chiradi (mavzu boshiga bitta UPDATE), aniqlanmagani joyida qoladi', async () => {
    mockFindMany([], [draft('a'), draft('b'), draft('c'), draft('d')]);
    ai.classifyTopics.mockResolvedValue(new Map([['a', 'frontend'], ['b', 'backend'], ['d', 'frontend']]));

    expect(await reclassifyTopics('imp1', 'admin1')).toEqual({ moved: 2, unresolved: 1 });

    expect(ai.classifyTopics.mock.calls.map((c) => c[0].map((x: { id: string }) => x.id))).toEqual([['a', 'b', 'c', 'd'], ['c']]);
    expect(m.question.updateMany).toHaveBeenCalledTimes(1);
    expect(m.question.updateMany.mock.calls[0]![0]).toEqual({
      where: { id: { in: ['a', 'd'] }, importId: 'imp1', status: 'DRAFT' }, // faqat shu importning qoralamalari
      data: { topicId: 't-fe' },
    });
    const final = lastImportUpdate().at(-1)!;
    expect(final).toMatchObject({ status: 'REVIEW', topicId: null });
    expect(final.error).toMatch(/1 ta savolning mavzusi aniqlanmadi, ular joyida qoldi/);
  });

  it('AI xato bersa hech narsa ko\'chmaydi, import REVIEW holatiga qaytadi va xato yoziladi', async () => {
    mockFindMany([], [draft('a')]);
    ai.classifyTopics.mockRejectedValue(new AppError(502, 'AI_ERROR', 'AI xizmati javob bermadi'));
    expect(await reclassifyTopics('imp1', 'admin1')).toEqual({ moved: 0, unresolved: 1 });
    expect(m.question.updateMany).not.toHaveBeenCalled();
    const final = lastImportUpdate().at(-1)!;
    expect(final.status).toBe('REVIEW');
    expect(final).not.toHaveProperty('topicId'); // importning mavzusi o'zgarmaydi
    expect(final.error).toMatch(/Mavzuga ajratish \(1-1\): AI xizmati javob bermadi/);
  });
});

describe('fillMissingAnswers', () => {
  const drafts = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ id: `q${i}`, text: `Savol ${i}?`, codeSnippet: null, explanation: null, tags: [], choices: null }));

  it('javobsizlarni 12 tadan paketlab yuboradi (har savol uchun alohida so\'rov emas)', async () => {
    ai.generateAnswers.mockResolvedValue(new Map());
    mockFindMany([], drafts(30));
    await fillMissingAnswers('imp1', 'admin1');
    expect(ai.generateAnswers.mock.calls.map((c) => c[0].length)).toEqual([12, 12, 6]);
  });

  it('bitta paket xato bersa qolganlari davom etadi va natija holati REVIEW bo\'ladi', async () => {
    ai.generateAnswers.mockRejectedValueOnce(new AppError(502, 'AI_ERROR', 'xato')).mockResolvedValue(new Map());
    mockFindMany([], drafts(15));
    await fillMissingAnswers('imp1', 'admin1');
    expect(ai.generateAnswers).toHaveBeenCalledTimes(2);
    expect(finalStatus()).toBe('REVIEW');
    expect(lastImportUpdate().some((d) => /Javob yozish \(1-12\)/.test(d.error ?? ''))).toBe(true);
  });

  it('mavjud tushuntirish va teglarni ustidan yozmaydi, bo\'sh javobni o\'tkazib yuboradi', async () => {
    mockFindMany([], [
      { id: 'a', text: 'Birinchi savol?', codeSnippet: null, explanation: 'Mening izohim', tags: ['mening'], choices: null },
      { id: 'b', text: 'Ikkinchi savol?', codeSnippet: null, explanation: null, tags: [], choices: null },
    ]);
    ai.generateAnswers.mockResolvedValue(
      new Map([
        ['a', { id: 'a', answer: 'Javob A', explanation: 'AI izohi', correct_option: 'x', wrong_options: [], difficulty: 'JUNIOR', tags: ['ai'] }],
        ['b', { id: 'b', answer: '   ', explanation: 'x', correct_option: 'x', wrong_options: [], difficulty: 'JUNIOR', tags: [] }],
      ]),
    );
    await fillMissingAnswers('imp1', 'admin1');
    // 'b' bo'sh javob: yozilmadi. 'a' da 3 ta noto'g'ri variant yo'q: choices null (faqat flashcard)
    expect(savedRows()).toEqual([{ id: 'a', answer: 'Javob A', explanation: 'Mening izohim', tags: ['mening'], difficulty: 'JUNIOR', choices: null }]);
  });

  it('N+1 yo\'q: paketdagi barcha javoblar BITTA so\'rovda yoziladi, soni bazadan olinadi', async () => {
    mockFindMany([], drafts(15));
    ai.generateAnswers.mockImplementation(async (items: { id: string }[]) =>
      new Map(items.map((i) => [i.id, { id: i.id, answer: `Javob ${i.id}`, explanation: '', correct_option: 'x', wrong_options: [], difficulty: 'JUNIOR', tags: [] }])),
    );
    m.$executeRaw.mockResolvedValueOnce(11).mockResolvedValueOnce(3); // bittasiga admin shu orada o'zi javob yozgan
    expect(await fillMissingAnswers('imp1', 'admin1')).toEqual({ filled: 14, failed: 1 });
    expect(m.$executeRaw).toHaveBeenCalledTimes(2); // 15 ta savol = 2 paket = 2 so'rov
    expect(savedRows(0)).toHaveLength(12);
    expect(savedRows(1)).toHaveLength(3);
    expect(m.question.update).not.toHaveBeenCalled();
  });
});

describe('failStuckImports', () => {
  it('server qayta ishga tushganda tugallanmagan importlarni FAILED qiladi', async () => {
    m.pdfImport.updateMany.mockResolvedValue({ count: 2 });
    expect(await failStuckImports()).toBe(2);
    expect(m.pdfImport.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { status: { in: ['UPLOADED', 'EXTRACTING', 'PROCESSING'] } }, data: expect.objectContaining({ status: 'FAILED' }) }),
    );
  });
});
