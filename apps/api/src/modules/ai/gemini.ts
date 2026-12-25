import { env, isTest } from '../../config/env';
import { logger } from '../../config/logger';
import { AppError } from '../../common/errors';

/**
 * Google Gemini (AI Studio) bilan ishlash. Rasmiy REST API to'g'ridan-to'g'ri chaqiriladi (qo'shimcha kutubxona kerak emas).
 * Kalit faqat serverda turadi va sarlavhada yuboriladi (URL'ga yozilmaydi: loglarga tushib qolmasin).
 */
const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const TIMEOUT_MS = 120_000;
// Bepul tarifda daqiqalik limit bor: 429/503 bo'lsa kutib, qayta urinamiz
const MAX_TRIES = 3;
const MAX_WAIT_MS = 60_000;

/** Gemini `responseSchema` (OpenAPI'ning kichik to'plami). */
export type GeminiSchema =
  | { type: 'STRING'; nullable?: boolean; enum?: string[] }
  | { type: 'INTEGER'; nullable?: boolean }
  | { type: 'ARRAY'; nullable?: boolean; items: GeminiSchema }
  | { type: 'OBJECT'; nullable?: boolean; properties: Record<string, GeminiSchema>; required: string[] };

export interface GeminiResult {
  /** JSON.parse qilingan javob (shakli chaqiruvchi tomonda Zod bilan tekshiriladi) */
  data: unknown;
  usage: { input_tokens: number; output_tokens: number };
}

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
  error?: { code?: number; message?: string; status?: string; details?: { '@type'?: string; retryDelay?: string; reason?: string }[] };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, isTest ? 0 : ms));

/** Xatodagi "retryDelay": "34s" qiymatini millisekundga aylantiradi; bo'lmasa urinish soniga qarab kutadi. */
function retryDelayMs(body: GeminiResponse, attempt: number): number {
  const raw = body.error?.details?.find((d) => d.retryDelay)?.retryDelay;
  const sec = raw ? Number.parseFloat(raw) : NaN;
  const ms = Number.isFinite(sec) ? sec * 1000 + 500 : 5000 * 2 ** attempt;
  return Math.min(ms, MAX_WAIT_MS);
}

function toAppError(status: number, body: GeminiResponse): AppError {
  const msg = body.error?.message ?? '';
  const badKey = status === 401 || status === 403 || /api key/i.test(msg) || body.error?.details?.some((d) => d.reason === 'API_KEY_INVALID');
  if (badKey) return new AppError(502, 'AI_AUTH', 'AI kaliti noto\'g\'ri yoki ruxsat yo\'q. GEMINI_API_KEY ni tekshiring.');
  if (status === 429) return new AppError(429, 'AI_RATE_LIMITED', 'AI so\'rovlar limiti to\'ldi (bepul tarifda limit past). Birozdan keyin urinib ko\'ring.');
  if (status === 404) return new AppError(502, 'AI_ERROR', `AI modeli topilmadi: "${env.GEMINI_MODEL}". GEMINI_MODEL ni tekshiring.`);
  logger.error({ status, message: msg.slice(0, 300) }, 'Gemini API xatosi');
  return new AppError(502, 'AI_ERROR', 'AI xizmati javob bermadi. Birozdan keyin urinib ko\'ring.');
}

/** Gemini'dan berilgan sxemadagi JSON javobni oladi. */
export async function geminiJson(opts: { system: string; user: string; schema: GeminiSchema }): Promise<GeminiResult> {
  const request = {
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: [{ role: 'user', parts: [{ text: opts.user }] }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: opts.schema, maxOutputTokens: 32768, temperature: 0.2 },
  };

  let body: GeminiResponse = {};
  for (let attempt = 0; ; attempt++) {
    let status: number;
    try {
      const res = await fetch(`${BASE}/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY! },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = res.status;
      body = (await res.json().catch(() => ({}))) as GeminiResponse;
    } catch (err) {
      // Tarmoq xatosi yoki timeout
      logger.error({ err: (err as Error).message }, 'Gemini API ga ulanib bo\'lmadi');
      throw new AppError(502, 'AI_ERROR', 'AI xizmatiga ulanib bo\'lmadi. Birozdan keyin urinib ko\'ring.');
    }
    if (status === 200) break;
    const retryable = status === 429 || status === 500 || status === 503;
    if (!retryable || attempt >= MAX_TRIES - 1) throw toAppError(status, body);
    await sleep(retryDelayMs(body, attempt));
  }

  const usage = {
    input_tokens: body.usageMetadata?.promptTokenCount ?? 0,
    // "O'ylash" tokenlari ham chiqish sifatida hisoblanadi
    output_tokens: (body.usageMetadata?.candidatesTokenCount ?? 0) + (body.usageMetadata?.thoughtsTokenCount ?? 0),
  };

  const cand = body.candidates?.[0];
  const reason = cand?.finishReason;
  if (body.promptFeedback?.blockReason || (reason && ['SAFETY', 'RECITATION', 'PROHIBITED_CONTENT', 'BLOCKLIST', 'SPII'].includes(reason))) {
    throw Object.assign(new AppError(422, 'AI_REFUSED', 'AI bu matnni qayta ishlashdan bosh tortdi.'), { usage });
  }
  if (reason === 'MAX_TOKENS') throw Object.assign(new AppError(502, 'AI_TRUNCATED', 'AI javobi uzilib qoldi (juda uzun).'), { usage });

  const text = (cand?.content?.parts ?? [])
    .filter((p) => !p.thought)
    .map((p) => p.text ?? '')
    .join('');
  let data: unknown = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null; // chaqiruvchi AI_BAD_OUTPUT beradi
  }
  return { data, usage };
}
