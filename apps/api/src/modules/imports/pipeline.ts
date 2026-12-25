import { Prisma } from '@prisma/client';
import type { Difficulty } from '@learnarena/shared';
import { logger } from '../../config/logger';
import { AppError } from '../../common/errors';
import { prisma } from '../../infra/prisma';
import { aiEnabled, classifyTopics, extractQuestions, generateAnswers, type ExtractedQuestion } from '../ai/ai';
import { buildChoices, hashQuestion, stripNumbering } from '../content/rules';
import { heuristicParse, type ParsedQuestion } from './heuristic';

/** Import jarayonidagi bitta nomzod savol (hali bazaga yozilmagan). */
export interface Candidate {
  text: string;
  answer: string; // '' = javob yo'q
  explanation: string | null;
  codeSnippet: string | null;
  choices: { options: string[]; correctIndex: number } | null;
  difficulty: Difficulty | null;
  tags: string[];
}

const MIN_Q = 8;
const MAX_Q = 2000;
const GEN_BATCH = 12; // bitta AI so'rovida nechta savolga javob yozdiriladi
const CLASSIFY_BATCH = 40; // bitta AI so'rovida nechta savol mavzuga ajratiladi (javob qisqa: faqat slug)

const letter = (i: number) => String.fromCharCode(65 + i);

/**
 * Parser/AI natijasini yagona shaklga keltiradi. Variantlar bor, lekin to'g'ri javob ma'lum bo'lmasa,
 * variantlar savol matniga qo'shiladi (ma'lumot yo'qolmasin, AI esa ularni ko'rib to'g'ri javobni topadi).
 */
export const fromAi = (q: ExtractedQuestion): ParsedQuestion => ({
  question: q.question,
  answer: q.answer,
  explanation: q.explanation,
  codeSnippet: q.code_snippet,
  options: q.options,
  correctIndex: q.correct_index,
  difficulty: q.difficulty,
  tags: q.tags,
});

export function toCandidate(p: ParsedQuestion): Candidate | null {
  const question = stripNumbering((p.question ?? '').trim());
  const options = (p.options ?? []).map((o) => o.trim()).filter(Boolean);
  const correctIndex = p.correctIndex;
  let text = question;
  let answer = (p.answer ?? '').trim();
  let choices: Candidate['choices'] = null;

  const distinct = new Set(options.map((o) => o.toLowerCase())).size === options.length;
  if (options.length >= 2 && options.length <= 6 && distinct && correctIndex != null && correctIndex >= 0 && correctIndex < options.length) {
    choices = { options, correctIndex };
    if (!answer) answer = options[correctIndex]!;
  } else if (options.length) {
    text = `${question}\n${options.map((o, i) => `${letter(i)}) ${o}`).join('\n')}`;
  }

  if (text.length < MIN_Q) return null;
  return {
    text: text.slice(0, MAX_Q),
    answer: answer.slice(0, 5000),
    explanation: p.explanation?.trim() || null,
    codeSnippet: p.codeSnippet?.trim() || null,
    choices,
    difficulty: p.difficulty ?? null,
    tags: (p.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 5),
  };
}

/** Bir xil savollarni (fayl ichida va bazada mavjudlarini) olib tashlaydi. */
export async function dedupe(cands: Candidate[]): Promise<{ fresh: (Candidate & { hash: string })[]; duplicates: number }> {
  const seen = new Set<string>();
  const unique: (Candidate & { hash: string })[] = [];
  for (const c of cands) {
    const hash = hashQuestion(c.text);
    if (!seen.has(hash)) {
      seen.add(hash);
      unique.push({ ...c, hash });
    }
  }
  const existing = unique.length
    ? await prisma.question.findMany({ where: { contentHash: { in: unique.map((u) => u.hash) } }, select: { contentHash: true } })
    : [];
  const have = new Set(existing.map((e) => e.contentHash));
  const fresh = unique.filter((u) => !have.has(u.hash));
  return { fresh, duplicates: cands.length - fresh.length };
}

const errMsg = (err: unknown) => (err instanceof AppError ? err.message : err instanceof Error ? err.message : String(err));

/**
 * Savollarni AI yordamida mavjud mavzularga ajratadi. `assigned`: savol id -> mavzu id (faqat AI aniqlaganlari).
 * Aniqlanmaganlar bilan nima qilishni chaqiruvchi hal qiladi (yangi import: standart mavzu, qayta ajratish: joyida qoladi).
 */
export async function assignTopics(items: { id: string; text: string }[], userId: string) {
  const topics = await prisma.topic.findMany({
    orderBy: [{ order: 'asc' }, { name: 'asc' }],
    select: { id: true, slug: true, name: true, description: true },
  });
  const idBySlug = new Map(topics.map((t) => [t.slug, t.id]));
  const assigned = new Map<string, string>();
  const problems: string[] = [];

  if (!aiEnabled()) {
    problems.push('AI sozlanmagan: mavzularni avtomatik aniqlab bo\'lmadi.');
    return { assigned, problems, topics };
  }
  /** Bitta o'tish. Muvaffaqiyatli paketda model javobda tashlab ketgan savollarni qaytaradi. */
  const pass = async (list: { id: string; text: string }[], label: string) => {
    const skipped: { id: string; text: string }[] = [];
    for (let i = 0; i < list.length; i += CLASSIFY_BATCH) {
      const batch = list.slice(i, i + CLASSIFY_BATCH);
      try {
        const got = await classifyTopics(batch.map((b) => ({ id: b.id, question: b.text })), topics, userId);
        for (const [id, slug] of got) {
          const topicId = idBySlug.get(slug);
          if (topicId) assigned.set(id, topicId);
        }
        skipped.push(...batch.filter((b) => !assigned.has(b.id)));
      } catch (err) {
        problems.push(`${label} (${i + 1}-${i + batch.length}): ${errMsg(err)}`);
        if (err instanceof AppError && err.code === 'AI_AUTH') break;
      }
    }
    return skipped;
  };

  // Model ba'zan uzun ro'yxatdan bir-ikkita savolni tashlab ketadi: ularni bir marta qayta so'raymiz.
  // Xato bergan paketlar (limit, tarmoq) qayta urinilmaydi: AI qatlami ularni o'zi allaqachon qayta urinib ko'rgan.
  const skipped = await pass(items, 'Mavzuga ajratish');
  if (skipped.length) await pass(skipped, 'Mavzuga ajratish, qayta urinish');
  return { assigned, problems, topics };
}

/**
 * Importning asosiy jarayoni: bo'laklarni ketma-ket qayta ishlaydi, savollarni QORALAMA (DRAFT) sifatida saqlaydi,
 * so'ng (so'ralgan bo'lsa) javobsizlarga AI javob yozadi. Hech narsa admin tasdiqlamaguncha foydalanuvchiga ko'rinmaydi.
 */
export async function runImport(importId: string, chunks: string[], userId: string): Promise<void> {
  const imp = await prisma.pdfImport.findUniqueOrThrow({ where: { id: importId } });
  const useAi = imp.useAi && aiEnabled();
  const problems: string[] = [];
  const all: Candidate[] = [];
  let processed = 0;

  for (let i = 0; i < chunks.length; i++) {
    try {
      if (useAi) {
        for (const q of await extractQuestions(chunks[i]!, userId)) {
          const c = toCandidate(fromAi(q));
          if (c) all.push(c);
        }
      } else {
        for (const q of heuristicParse(chunks[i]!)) {
          const c = toCandidate(q);
          if (c) all.push(c);
        }
      }
    } catch (err) {
      problems.push(`${i + 1}-bo'lak: ${errMsg(err)}`);
      // Kalit noto'g'ri bo'lsa qolgan bo'laklarni urinib o'tirmaymiz
      if (err instanceof AppError && err.code === 'AI_AUTH') break;
    }
    processed = i + 1;
    // Progress faqat AI rejimida yoziladi (har bo'lak soniyalar oladi, admin kutib turadi).
    // Oddiy parser bir zumda tugaydi: har bo'lakka alohida UPDATE yuborish (40 tagacha) faqat sekinlashtiradi.
    if (useAi) await prisma.pdfImport.update({ where: { id: importId }, data: { processedChunks: processed } });
  }

  const { fresh, duplicates } = await dedupe(all);

  // Mavzu tanlanmagan (avtomatik rejim): har savolni AI mos mavzuga joylaydi
  let topicFor = (_index: number): string => imp.topicId!;
  if (!imp.topicId && fresh.length) {
    const { assigned, problems: topicProblems, topics } = await assignTopics(fresh.map((c, i) => ({ id: String(i), text: c.text })), userId);
    problems.push(...topicProblems);
    const fallback = topics[0];
    if (!fallback) throw new Error('Bazada birorta ham mavzu yo\'q');
    const missing = fresh.length - assigned.size;
    if (missing) problems.push(`${missing} ta savolning mavzusi aniqlanmadi, ular «${fallback.name}» ga qo'yildi.`);
    topicFor = (index) => assigned.get(String(index)) ?? fallback.id;
  }

  if (fresh.length) {
    await prisma.question.createMany({
      data: fresh.map((c, index) => ({
        topicId: topicFor(index),
        type: c.choices ? ('MCQ' as const) : ('OPEN' as const),
        text: c.text,
        answer: c.answer,
        explanation: c.explanation,
        codeSnippet: c.codeSnippet,
        difficulty: imp.defaultDifficulty ?? c.difficulty ?? ('JUNIOR' as const),
        lang: 'uz',
        tags: c.tags,
        status: 'DRAFT' as const,
        choices: c.choices ?? undefined,
        contentHash: c.hash,
        importId,
        createdById: imp.adminId,
      })),
    });
  }

  // Natija, progress va yakuniy holat bitta UPDATE bilan yoziladi
  const error = problems.length ? problems.join(' | ').slice(0, 1000) : null;
  const nothing = fresh.length === 0 && duplicates === 0;
  const fill = !nothing && imp.generateAnswers && aiEnabled();
  await prisma.pdfImport.update({
    where: { id: importId },
    data: {
      processedChunks: processed,
      questionsFound: fresh.length,
      duplicatesSkipped: duplicates,
      error: nothing ? (error ?? 'Fayldan savol ajratib bo\'lmadi. Savollar raqamlangan (1. 2. 3.) bo\'lsa yaxshi.') : error,
      // AI javob yozadigan bo'lsa holat PROCESSING bo'lib qoladi, uni fillMissingAnswers yakunlaydi
      ...(nothing ? { status: 'FAILED' as const } : fill ? {} : { status: 'REVIEW' as const }),
    },
  });

  if (fill) await fillMissingAnswers(importId, userId);
}

interface AnswerRow {
  id: string;
  answer: string;
  explanation: string | null;
  tags: string[];
  difficulty: Difficulty | null; // null = savolning o'z qiyinligi qoladi
  choices: Candidate['choices']; // null = variantlar va tur o'zgarmaydi
}

/**
 * Bir paket javobni BITTA UPDATE bilan yozadi (har savolga alohida so'rov emas) va yozilgan qatorlar sonini qaytaradi.
 * `answer = ''` sharti: AI ishlayotgan paytda admin javobni o'zi yozib qo'ygan bo'lsa, u ustidan yozilmaydi.
 */
async function saveAnswers(importId: string, rows: AnswerRow[]): Promise<number> {
  if (rows.length === 0) return 0;
  const values = rows.map(
    (r) =>
      Prisma.sql`(${r.id}::text, ${r.answer}::text, ${r.explanation}::text, ${r.tags}::text[], ${r.difficulty}::text, ${r.choices ? JSON.stringify(r.choices) : null}::jsonb)`,
  );
  // Xom SQL'da @updatedAt ishlamaydi, shuning uchun "updatedAt" qo'lda (UTC) yoziladi
  return prisma.$executeRaw(Prisma.sql`
    UPDATE "Question" AS q SET
      "answer" = v.answer,
      "explanation" = v.explanation,
      "tags" = v.tags,
      "difficulty" = COALESCE(v.difficulty::"Difficulty", q."difficulty"),
      "choices" = COALESCE(v.choices, q."choices"),
      "type" = CASE WHEN v.choices IS NULL THEN q."type" ELSE 'MCQ'::"QType" END,
      "aiGenerated" = true,
      "updatedAt" = now() AT TIME ZONE 'UTC'
    FROM (VALUES ${Prisma.join(values)}) AS v(id, answer, explanation, tags, difficulty, choices)
    WHERE q."id" = v.id AND q."importId" = ${importId} AND q."status" = 'DRAFT' AND q."answer" = ''`);
}

/**
 * Importdagi javobsiz qoralamalar uchun AI javob, tushuntirish va test variantlarini yozadi.
 * Yozilgan javoblar `aiGenerated` deb belgilanadi: admin ko'rib chiqishi kerak.
 */
export async function fillMissingAnswers(importId: string, userId: string): Promise<{ filled: number; failed: number }> {
  const imp = await prisma.pdfImport.findUniqueOrThrow({ where: { id: importId } });
  await prisma.pdfImport.update({ where: { id: importId }, data: { status: 'PROCESSING' } });

  const drafts = await prisma.question.findMany({
    where: { importId, status: 'DRAFT', answer: '' },
    select: { id: true, text: true, codeSnippet: true, explanation: true, tags: true, choices: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });

  let filled = 0;
  const problems: string[] = [];
  try {
    for (let i = 0; i < drafts.length; i += GEN_BATCH) {
      const batch = drafts.slice(i, i + GEN_BATCH);
      try {
        const gen = await generateAnswers(batch.map((d) => ({ id: d.id, question: d.text, code: d.codeSnippet })), userId);
        const rows = batch.flatMap((d): AnswerRow[] => {
          const g = gen.get(d.id);
          if (!g || !g.answer.trim()) return [];
          return [
            {
              id: d.id,
              answer: g.answer.trim().slice(0, 5000),
              explanation: d.explanation ?? (g.explanation.trim() || null),
              tags: d.tags.length ? d.tags : g.tags.map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 5),
              difficulty: imp.defaultDifficulty ? null : g.difficulty,
              choices: d.choices ? null : buildChoices(g.correct_option, g.wrong_options),
            },
          ];
        });
        filled += await saveAnswers(importId, rows);
      } catch (err) {
        problems.push(`Javob yozish (${i + 1}-${i + batch.length}): ${errMsg(err)}`);
        if (err instanceof AppError && err.code === 'AI_AUTH') break;
      }
    }
  } finally {
    const previous = imp.error ? `${imp.error} | ` : '';
    await prisma.pdfImport.update({
      where: { id: importId },
      data: { status: 'REVIEW', error: problems.length ? `${previous}${problems.join(' | ')}`.slice(0, 1000) : imp.error },
    });
  }
  return { filled, failed: drafts.length - filled };
}

/**
 * Importdagi qoralamalarni AI yordamida mavzularga qayta ajratadi (masalan, hammasi bitta mavzuga yuklangan bo'lsa).
 * AI aniqlay olmagan savollar joyida qoladi. Nashr qilingan savollarga tegilmaydi.
 */
export async function reclassifyTopics(importId: string, userId: string): Promise<{ moved: number; unresolved: number }> {
  const imp = await prisma.pdfImport.findUniqueOrThrow({ where: { id: importId } });
  await prisma.pdfImport.update({ where: { id: importId }, data: { status: 'PROCESSING' } });

  let moved = 0;
  let unresolved = 0;
  let classified = false;
  const problems: string[] = [];
  try {
    const drafts = await prisma.question.findMany({
      where: { importId, status: 'DRAFT' },
      select: { id: true, text: true, topicId: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const result = await assignTopics(drafts.map((d) => ({ id: d.id, text: d.text })), userId);
    problems.push(...result.problems);

    // Har savolga alohida UPDATE emas: yangi mavzu bo'yicha guruhlab, mavzu boshiga bitta so'rov
    const idsByTopic = new Map<string, string[]>();
    for (const d of drafts) {
      const topicId = result.assigned.get(d.id);
      if (!topicId || topicId === d.topicId) continue;
      idsByTopic.set(topicId, [...(idsByTopic.get(topicId) ?? []), d.id]);
      moved++;
    }
    if (idsByTopic.size) {
      await prisma.$transaction(
        [...idsByTopic].map(([topicId, ids]) =>
          prisma.question.updateMany({ where: { id: { in: ids }, importId, status: 'DRAFT' }, data: { topicId } }),
        ),
      );
    }
    unresolved = drafts.length - result.assigned.size;
    if (unresolved) problems.push(`${unresolved} ta savolning mavzusi aniqlanmadi, ular joyida qoldi.`);
    classified = result.assigned.size > 0;
  } catch (err) {
    problems.push(`Mavzuga ajratish: ${errMsg(err)}`);
  } finally {
    const previous = imp.error ? `${imp.error} | ` : '';
    await prisma.pdfImport.update({
      where: { id: importId },
      data: {
        status: 'REVIEW',
        error: problems.length ? `${previous}${problems.join(' | ')}`.slice(0, 1000) : imp.error,
        // Endi savollar bir nechta mavzuda: import "bitta mavzuga" bog'liq emas
        ...(classified ? { topicId: null } : {}),
      },
    });
  }
  return { moved, unresolved };
}

/** Fon jarayonini xavfsiz ishga tushiradi: kutilmagan xato bo'lsa import FAILED holatiga o'tadi, server qulamaydi. */
export function startInBackground(importId: string, job: () => Promise<unknown>): void {
  void job().catch(async (err) => {
    logger.error({ err: errMsg(err), importId }, 'Import jarayonida xato');
    await prisma.pdfImport
      .update({ where: { id: importId }, data: { status: 'FAILED', error: `Kutilmagan xato: ${errMsg(err)}`.slice(0, 500) } })
      .catch(() => undefined);
  });
}

/** Server qayta ishga tushganda fon jarayoni yo'qolgan importlarni "tugamadi" deb belgilaydi. */
export async function failStuckImports(): Promise<number> {
  const res = await prisma.pdfImport.updateMany({
    where: { status: { in: ['UPLOADED', 'EXTRACTING', 'PROCESSING'] } },
    data: { status: 'FAILED', error: 'Server qayta ishga tushdi, jarayon to\'xtadi. Faylni qayta yuklang.' },
  });
  return res.count;
}
