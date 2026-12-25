/**
 * AI'siz oddiy parser: raqamlangan savollarni ("1. ...", "2) ...") va "Javob:" qatorlarini topadi.
 * AI mavjud bo'lmaganda yoki foydalanuvchi AI'ni o'chirganda ishlatiladi. Murakkab/tartibsiz hujjatlar
 * uchun AI aniqroq, bu parser esa bepul va tez, lekin kamroq "aqlli".
 */
export interface ParsedQuestion {
  question: string;
  answer: string | null;
  explanation: string | null;
  codeSnippet: string | null;
  options: string[] | null;
  correctIndex: number | null;
  difficulty: 'JUNIOR' | 'MIDDLE' | 'SENIOR' | null; // parser taxmin qilmaydi
  tags: string[];
}

const START_NUMBERED = /^\s*(?:savol\s*)?(\d{1,4})\s*[.)\-:]\s+(\S.*)$/i;
const ANSWER_LINE = /^\s*(?:to['’ʻ`]?g['’ʻ`]?ri\s+javob|javob|answer|ans|correct)\s*[:\-–—]\s*(.*)$/i;
const EXPLAIN_LINE = /^\s*(?:izoh|tushuntirish|explanation)\s*[:\-–—]\s*(.*)$/i;
const OPTION_LINE = /^\s*\(?([A-Fa-f])[.)]\s+(\S.*)$/;
const LETTER_ONLY = /^\(?([A-Fa-f])\)?[.)]?\s*$/;
const FENCE = /^\s*```/;

const squash = (s: string) => s.replace(/\s+/g, ' ').trim();

function parseBlock(lines: string[], first: string): ParsedQuestion | null {
  const qLines: string[] = [first];
  const options: string[] = [];
  const answerLines: string[] = [];
  const explLines: string[] = [];
  const code: string[] = [];
  let section: 'q' | 'a' | 'e' = 'q';
  let inFence = false;

  for (const line of lines) {
    if (FENCE.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) {
      code.push(line);
      continue;
    }
    const a = ANSWER_LINE.exec(line);
    if (a) {
      section = 'a';
      if (a[1]) answerLines.push(a[1]);
      continue;
    }
    const e = EXPLAIN_LINE.exec(line);
    if (e) {
      section = 'e';
      if (e[1]) explLines.push(e[1]);
      continue;
    }
    if (!line.trim()) continue;
    if (section === 'q') {
      const o = OPTION_LINE.exec(line);
      if (o) options.push(squash(o[2]!));
      else if (options.length && !o) options[options.length - 1] += ' ' + squash(line); // variantning davomi
      else qLines.push(line);
    } else if (section === 'a') answerLines.push(line);
    else explLines.push(line);
  }

  const question = squash(qLines.join(' '));
  if (question.length < 8) return null;

  let answer = squash(answerLines.join(' ')) || null;
  let correctIndex: number | null = null;
  const useOptions = options.length >= 2 ? options : null;

  // "Javob: B" yoki "Javob: B) matn" -> variant indeksi
  if (useOptions && answer) {
    const m = LETTER_ONLY.exec(answer) ?? /^\(?([A-Fa-f])[.)]\s/.exec(answer);
    if (m) {
      const idx = m[1]!.toUpperCase().charCodeAt(0) - 65;
      if (idx >= 0 && idx < useOptions.length) {
        correctIndex = idx;
        answer = useOptions[idx]!;
      }
    }
  }

  return {
    question,
    answer,
    explanation: squash(explLines.join(' ')) || null,
    codeSnippet: code.length ? code.join('\n').trim() : null,
    options: useOptions,
    correctIndex,
    difficulty: null,
    tags: [],
  };
}

/** Matndan savollarni ajratadi. Raqamlangan savollar topilmasa, "?" bilan tugaydigan qatorlar savol deb olinadi. */
export function heuristicParse(text: string): ParsedQuestion[] {
  const lines = text.split('\n');
  const starts: number[] = [];
  lines.forEach((l, i) => {
    if (START_NUMBERED.test(l)) starts.push(i);
  });

  const out: ParsedQuestion[] = [];
  if (starts.length >= 2) {
    for (let s = 0; s < starts.length; s++) {
      const from = starts[s]!;
      const to = starts[s + 1] ?? lines.length;
      const first = START_NUMBERED.exec(lines[from]!)![2]!;
      const parsed = parseBlock(lines.slice(from + 1, to), first);
      if (parsed) out.push(parsed);
    }
    return out;
  }

  // Zaxira usul: har bir "?" bilan tugagan qator alohida savol
  for (const line of lines) {
    const t = squash(line);
    if (t.endsWith('?') && t.length >= 8) {
      out.push({ question: t, answer: null, explanation: null, codeSnippet: null, options: null, correctIndex: null, difficulty: null, tags: [] });
    }
  }
  return out;
}
