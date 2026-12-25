import { beforeEach, describe, expect, it, vi } from 'vitest';

// Haqiqiy .env'ga bog'liq bo'lmaslik uchun konfiguratsiya to'liq soxtalashtiriladi; tarmoqqa chiqilmaydi (fetch mock)
const cfg = vi.hoisted(() => ({
  env: {
    AI_PROVIDER: undefined as 'gemini' | 'anthropic' | undefined,
    GEMINI_API_KEY: 'test-gemini-key' as string | undefined,
    GEMINI_MODEL: 'gemini-flash-latest',
    ANTHROPIC_API_KEY: undefined as string | undefined,
    AI_MODEL: 'claude-opus-5-5',
  },
  isTest: true,
  isProd: false,
}));
vi.mock('../config/env', () => cfg);

const m = vi.hoisted(() => ({ aiUsageLog: { create: vi.fn(async () => ({})) } }));
vi.mock('../infra/prisma', () => ({ prisma: m }));

import { aiEnabled, aiModel, aiProvider, classifyTopics, extractQuestions, generateAnswers } from '../modules/ai/ai';

const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

const reply = (status: number, body: unknown) => ({ status, json: async () => body });
const ok = (data: unknown, finishReason = 'STOP') =>
  reply(200, {
    candidates: [{ content: { parts: [{ text: 'ichki fikr', thought: true }, { text: JSON.stringify(data) }] }, finishReason }],
    usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 40, thoughtsTokenCount: 10 },
  });

const question = {
  question: 'HTTP nima?',
  answer: null,
  explanation: null,
  code_snippet: null,
  options: null,
  correct_index: null,
  difficulty: 'JUNIOR',
  tags: ['http'],
};

beforeEach(() => {
  fetchMock.mockReset();
  m.aiUsageLog.create.mockClear();
  Object.assign(cfg.env, { AI_PROVIDER: undefined, GEMINI_API_KEY: 'test-gemini-key', ANTHROPIC_API_KEY: undefined });
});

describe('AI provayderini tanlash', () => {
  it('faqat Gemini kaliti bo\'lsa Gemini ishlatiladi', () => {
    expect(aiProvider()).toBe('gemini');
    expect(aiEnabled()).toBe(true);
    expect(aiModel()).toBe('gemini-flash-latest');
  });

  it('hech qanday kalit bo\'lmasa AI o\'chiq', () => {
    cfg.env.GEMINI_API_KEY = undefined;
    expect(aiProvider()).toBeNull();
    expect(aiEnabled()).toBe(false);
  });

  it('ikkala kalit bo\'lsa Claude, AI_PROVIDER=gemini bo\'lsa Gemini', () => {
    cfg.env.ANTHROPIC_API_KEY = 'sk-test';
    expect(aiProvider()).toBe('anthropic');
    expect(aiModel()).toBe('claude-opus-5-5');
    cfg.env.AI_PROVIDER = 'gemini';
    expect(aiProvider()).toBe('gemini');
  });

  it('AI_PROVIDER tanlangan, lekin uning kaliti yo\'q bo\'lsa AI o\'chiq (boshqasiga jimgina o\'tmaydi)', () => {
    cfg.env.AI_PROVIDER = 'anthropic';
    expect(aiEnabled()).toBe(false);
  });
});

describe('Gemini orqali chaqiruv', () => {
  it('savollarni ajratadi: kalit sarlavhada ketadi (URL\'da emas), JSON sxema so\'raladi, sarf yoziladi', async () => {
    fetchMock.mockResolvedValue(ok({ questions: [question] }));
    const out = await extractQuestions('1. HTTP nima?', 'admin1');
    expect(out).toEqual([question]);

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent');
    expect(url).not.toContain('test-gemini-key');
    expect(init.headers['x-goog-api-key']).toBe('test-gemini-key');
    const body = JSON.parse(init.body);
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseSchema.properties.questions.type).toBe('ARRAY');
    expect(body.contents[0].parts[0].text).toContain('<document>');

    // "O'ylash" tokenlari chiqishga qo'shiladi
    expect(m.aiUsageLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ userId: 'admin1', feature: 'import_extract', model: 'gemini-flash-latest', inputTokens: 100, outputTokens: 50 }),
    });
  });

  it('javob yozadi va faqat so\'ralgan id\'larni qaytaradi', async () => {
    const item = { answer: 'Protokol.', explanation: 'Veb asosi.', correct_option: 'Protokol', wrong_options: ['Til', 'Baza', 'Brauzer'], difficulty: 'JUNIOR', tags: ['http'] };
    fetchMock.mockResolvedValue(ok({ items: [{ id: 'q1', ...item }, { id: 'begona', ...item }] }));
    const out = await generateAnswers([{ id: 'q1', question: 'HTTP nima?' }], 'admin1');
    expect([...out.keys()]).toEqual(['q1']);
    expect(out.get('q1')!.answer).toBe('Protokol.');
  });

  it('savollarni mavzularga ajratadi: slug\'lar enum bilan cheklanadi, begona id va noma\'lum slug tashlab yuboriladi', async () => {
    const topics = [
      { slug: 'frontend', name: 'Frontend', description: 'Brauzer tomoni' },
      { slug: 'backend', name: 'Backend' },
    ];
    fetchMock.mockResolvedValue(ok({ items: [{ id: 'q1', topic: 'backend' }, { id: 'q2', topic: 'astronomiya' }, { id: 'begona', topic: 'frontend' }] }));
    const out = await classifyTopics([{ id: 'q1', question: 'REST nima?' }, { id: 'q2', question: 'x'.repeat(900) }], topics, 'admin1');
    expect([...out]).toEqual([['q1', 'backend']]);

    const body = JSON.parse(fetchMock.mock.calls[0]![1].body);
    expect(body.generationConfig.responseSchema.properties.items.items.properties.topic.enum).toEqual(['frontend', 'backend']);
    const prompt = body.contents[0].parts[0].text as string;
    expect(prompt).toContain('"slug":"frontend"');
    expect(prompt).toContain('Brauzer tomoni');
    expect(prompt).not.toContain('x'.repeat(501)); // uzun savol kesiladi
    expect(m.aiUsageLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ feature: 'import_classify' }) });
  });

  it('savol yoki mavzu bo\'lmasa AI chaqirilmaydi', async () => {
    expect((await classifyTopics([], [{ slug: 'backend', name: 'Backend' }], 'admin1')).size).toBe(0);
    expect((await classifyTopics([{ id: 'q1', question: 'REST nima?' }], [], 'admin1')).size).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('429 bo\'lsa kutib qayta urinadi va muvaffaqiyatli tugaydi', async () => {
    fetchMock
      .mockResolvedValueOnce(reply(429, { error: { code: 429, status: 'RESOURCE_EXHAUSTED', details: [{ retryDelay: '2s' }] } }))
      .mockResolvedValueOnce(ok({ questions: [] }));
    expect(await extractQuestions('matn', 'admin1')).toEqual([]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('limit tugagan bo\'lsa 3 urinishdan keyin AI_RATE_LIMITED', async () => {
    fetchMock.mockResolvedValue(reply(429, { error: { code: 429, status: 'RESOURCE_EXHAUSTED' } }));
    await expect(extractQuestions('matn', 'admin1')).rejects.toMatchObject({ code: 'AI_RATE_LIMITED', status: 429 });
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('noto\'g\'ri kalit: qayta urinmaydi, AI_AUTH beradi va kalitni xabarda ko\'rsatmaydi', async () => {
    fetchMock.mockResolvedValue(reply(400, { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } }));
    const err = await extractQuestions('matn', 'admin1').catch((e) => e);
    expect(err).toMatchObject({ code: 'AI_AUTH' });
    expect(err.message).not.toContain('test-gemini-key');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('xavfsizlik filtri to\'xtatsa AI_REFUSED, javob uzilsa AI_TRUNCATED (sarf baribir yoziladi)', async () => {
    fetchMock.mockResolvedValueOnce(ok({ questions: [] }, 'SAFETY'));
    await expect(extractQuestions('matn', 'admin1')).rejects.toMatchObject({ code: 'AI_REFUSED' });
    fetchMock.mockResolvedValueOnce(ok({ questions: [] }, 'MAX_TOKENS'));
    await expect(extractQuestions('matn', 'admin1')).rejects.toMatchObject({ code: 'AI_TRUNCATED' });
    expect(m.aiUsageLog.create).toHaveBeenCalledTimes(2);
  });

  it('kutilgan shaklda bo\'lmagan javob AI_BAD_OUTPUT', async () => {
    fetchMock.mockResolvedValueOnce(ok({ questions: [{ question: 'yarim' }] }));
    await expect(extractQuestions('matn', 'admin1')).rejects.toMatchObject({ code: 'AI_BAD_OUTPUT' });
    fetchMock.mockResolvedValueOnce(reply(200, { candidates: [{ content: { parts: [{ text: 'JSON emas' }] }, finishReason: 'STOP' }] }));
    await expect(extractQuestions('matn', 'admin1')).rejects.toMatchObject({ code: 'AI_BAD_OUTPUT' });
  });

  it('tarmoq xatosi AI_ERROR ga aylanadi', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNRESET'));
    await expect(extractQuestions('matn', 'admin1')).rejects.toMatchObject({ code: 'AI_ERROR' });
  });
});
