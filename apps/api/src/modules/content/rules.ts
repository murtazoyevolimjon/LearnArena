import crypto from 'node:crypto';
import { shuffle } from '../../common/random';
import type { Choices } from './mappers';

/** Dublikatni aniqlash uchun matnni normallashtiradi (seed ham xuddi shu qoidadan foydalanadi). */
export const normalizeForHash = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

export const hashQuestion = (text: string) => crypto.createHash('sha256').update(normalizeForHash(text)).digest('hex');

/** "12. Savol", "Savol 3: ...", "Q4) ..." kabi boshidagi raqamlashni olib tashlaydi. */
export const stripNumbering = (text: string) => text.replace(/^\s*(?:savol|question|q)?\s*\d{1,4}\s*[.)\-:]\s+/i, '').trim();

/**
 * Test uchun variantlar yasaydi: to'g'ri javob + noto'g'ri variantlar, aralashtirilgan.
 * Kamida 3 ta ketma-ket, takrorlanmaydigan, bo'sh bo'lmagan noto'g'ri variant bo'lmasa null (savol faqat flashcard bo'ladi).
 */
export function buildChoices(correct: string, wrong: string[]): Choices | null {
  const right = correct.trim();
  if (!right) return null;
  const seen = new Set([right.toLowerCase()]);
  const distinctWrong: string[] = [];
  for (const w of wrong) {
    const t = w.trim();
    if (t && !seen.has(t.toLowerCase())) {
      seen.add(t.toLowerCase());
      distinctWrong.push(t);
    }
  }
  if (distinctWrong.length < 3) return null;

  const options = shuffle([right, ...distinctWrong.slice(0, 3)]);
  return { options, correctIndex: options.indexOf(right) };
}

export interface RuleInput {
  text: string;
  answer: string;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  options?: string[] | null;
  correctIndex?: number | null;
}

/** Qo'lda yoki import orqali kiritilgan savol uchun biznes qoidalari. Xato bo'lsa matn, aks holda null. */
export function validateQuestionRules(q: RuleInput): string | null {
  if (q.status === 'PUBLISHED' && !q.answer.trim()) {
    return 'Nashr qilish uchun javob kerak. Javobni yozing yoki "AI javob yozsin" tugmasini bosing, yoki qoralama (draft) sifatida saqlang.';
  }
  if (q.options && q.options.length) {
    if (q.options.length < 2 || q.options.length > 6) return 'Variantlar soni 2 dan 6 gacha bo\'lishi kerak.';
    if (new Set(q.options.map((o) => o.trim().toLowerCase())).size !== q.options.length) return 'Variantlar takrorlanmasligi kerak.';
    if (q.correctIndex == null || q.correctIndex < 0 || q.correctIndex >= q.options.length) return 'To\'g\'ri variantni belgilang.';
  } else if (q.correctIndex != null) {
    return 'To\'g\'ri variant faqat variantlar bilan birga beriladi.';
  }
  return null;
}
