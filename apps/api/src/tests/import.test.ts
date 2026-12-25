import JSZip from 'jszip';
import { describe, expect, it, vi } from 'vitest';
import { AppError } from '../common/errors';
import { buildChoices, hashQuestion, stripNumbering, validateQuestionRules } from '../modules/content/rules';
import { CHUNK_CHARS, chunkText, MAX_CHUNKS } from '../modules/imports/chunk';
import { cleanText, detectKind, extractFromFile } from '../modules/imports/extract';
import { heuristicParse } from '../modules/imports/heuristic';
import { toCandidate } from '../modules/imports/pipeline';
import { safeFilename } from '../modules/admin/imports';

// ---------- Haqiqiy fayllarni yasash (kutubxonalar haqiqatan ishlashini tekshirish uchun) ----------

/** Eng oddiy, to'g'ri tuzilgan matnli PDF: har satr alohida y koordinatada. */
function makePdf(lines: string[]): Buffer {
  const esc = (s: string) => s.replace(/[\\()]/g, '\\$&');
  const content = `BT /F1 12 Tf 50 750 Td 16 TL ${lines.map((l) => `(${esc(l)}) Tj T*`).join(' ')} ET`;
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  pdf += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}

/** Minimal .docx (zip): mammoth o'qiy oladigan eng kichik tuzilma. */
async function makeDocx(paragraphs: string[]): Promise<Buffer> {
  const zip = new JSZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  const body = paragraphs.map((p) => `<w:p><w:r><w:t>${p}</w:t></w:r></w:p>`).join('');
  zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`);
  return zip.generateAsync({ type: 'nodebuffer' });
}

describe('Fayldan matn olish', () => {
  it('haqiqiy PDF dan matn va bet sonini oladi', async () => {
    const r = await extractFromFile(makePdf(['1. HTTP nima?', 'Javob: Protokol', '2. REST nima?']), 'savollar.pdf');
    expect(r.kind).toBe('pdf');
    expect(r.pageCount).toBe(1);
    expect(r.text).toContain('HTTP nima?');
    expect(r.text).toContain('REST nima?');
  });

  it('haqiqiy DOCX dan matn oladi', async () => {
    const r = await extractFromFile(await makeDocx(['1. SQL nima?', 'Javob: So\'rov tili']), 'savollar.docx');
    expect(r.kind).toBe('docx');
    expect(r.text).toContain('SQL nima?');
    expect(r.text).toContain('So\'rov tili');
  });

  it('TXT faylni o\'qiydi (o\'zbekcha harflar bilan)', async () => {
    const r = await extractFromFile(Buffer.from('1. O\'zgaruvchi nima?\nJavob: Qiymat saqlovchi joy', 'utf8'), 'a.txt');
    expect(r.kind).toBe('text');
    expect(r.text).toContain('O\'zgaruvchi');
  });

  it('SECURITY: fayl turi nomidan emas, mazmunidan aniqlanadi', () => {
    // .pdf deb nomlangan, lekin ichida EXE (MZ) bo'lgan fayl
    expect(() => detectKind(Buffer.from('MZ\x90\x00\x03\x00\x00\x00binary'), 'savollar.pdf')).toThrow(/Faqat PDF, DOCX yoki TXT/);
    // .txt deb nomlangan, lekin NUL baytli ikkilik fayl
    expect(() => detectKind(Buffer.from([0x41, 0x00, 0x42, 0x00]), 'a.txt')).toThrow(AppError);
    // zip (xlsx/jar), docx emas
    expect(() => detectKind(Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0]), 'jadval.xlsx')).toThrow(/Faqat PDF/);
    // PDF mazmuni kengaytmadan qat'i nazar PDF
    expect(detectKind(Buffer.from('%PDF-1.7 ...'), 'nom.bin')).toBe('pdf');
  });

  it('eski .doc (OLE) uchun tushunarli xabar beradi', () => {
    expect(() => detectKind(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1]), 'eski.doc')).toThrow(/\.docx/);
  });

  it('buzuq PDF va matnsiz fayl uchun tushunarli 400 beradi', async () => {
    await expect(extractFromFile(Buffer.from('%PDF-1.4 buzuq'), 'x.pdf')).rejects.toMatchObject({ status: 400 });
    await expect(extractFromFile(Buffer.from('qisqa'), 'x.txt')).rejects.toThrow(/matn topilmadi/);
  });

  it('cleanText satr oxirlarini bir xillaydi', () => {
    expect(cleanText('a\r\n\r\n\r\n\r\nb  \r\nc')).toBe('a\n\nb\nc');
  });
});

describe('Matnni bo\'laklash', () => {
  it('qisqa matn bitta bo\'lak', () => {
    expect(chunkText('qisqa matn')).toEqual(['qisqa matn']);
  });

  it('uzun matnni satr chegarasida bo\'ladi va bo\'laklar hajmdan oshmaydi', () => {
    const text = Array.from({ length: 400 }, (_, i) => `${i + 1}. Savol raqami ${i + 1} haqida uzunroq matn yoziladi?`).join('\n');
    const chunks = chunkText(text, 1000, 100);
    expect(chunks.length).toBeGreaterThan(5);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(1000 + 100); // hajm + overlap
    // Hech qaysi satr o'rtasidan kesilmagan
    const allLines = new Set(text.split('\n'));
    for (const c of chunks) for (const l of c.split('\n')) expect(allLines.has(l)).toBe(true);
  });

  it('hamma savol kamida bitta bo\'lakda to\'liq mavjud (yo\'qolmaydi)', () => {
    const lines = Array.from({ length: 300 }, (_, i) => `${i + 1}. Savol ${i + 1}?`);
    const chunks = chunkText(lines.join('\n'), 800, 80);
    for (const l of lines) expect(chunks.some((c) => c.includes(l))).toBe(true);
  });

  it('satrsiz juda uzun matnni ham bo\'ladi', () => {
    const chunks = chunkText('x'.repeat(CHUNK_CHARS * 3 + 10));
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(CHUNK_CHARS + 400);
  });

  it('juda katta fayl uchun xato beradi (xarajatni cheklash)', () => {
    expect(() => chunkText('a\n'.repeat(CHUNK_CHARS * (MAX_CHUNKS + 5)))).toThrow(/juda katta/);
  });
});

describe('AI\'siz parser (heuristic)', () => {
  it('raqamlangan savollar va "Javob:" qatorlarini ajratadi', () => {
    const r = heuristicParse(`1. HTTP nima?
Javob: Ilova qatlami protokoli.
Izoh: Brauzer va server o'rtasida.

2) REST nima?
Javob: Arxitektura uslubi,
resurslarga asoslangan.

3. SQL nima?`);
    expect(r).toHaveLength(3);
    expect(r[0]).toMatchObject({ question: 'HTTP nima?', answer: 'Ilova qatlami protokoli.', explanation: 'Brauzer va server o\'rtasida.' });
    expect(r[1]!.answer).toBe('Arxitektura uslubi, resurslarga asoslangan.'); // ko'p qatorli javob
    expect(r[2]!.answer).toBeNull(); // javobsiz savol ham olinadi
  });

  it('variantlar va "Javob: B" dan to\'g\'ri indeksni topadi', () => {
    const [q] = heuristicParse(`1. Qaysi biri JS freymvorki?
A) Django
B) React
C) Laravel
D) Flask
Javob: B

2. Boshqa savol uchun matn?
A) bir
B) ikki
Javob: A`);
    expect(q).toMatchObject({ options: ['Django', 'React', 'Laravel', 'Flask'], correctIndex: 1, answer: 'React' });
  });

  it('kod bloklarini (```) savol matnidan ajratadi', () => {
    const r = heuristicParse('1. Bu kod nima qaytaradi?\n```js\nconsole.log(1+1)\n```\nJavob: 2\n\n2. Ikkinchi savol matni?\nJavob: x');
    expect(r[0]!.codeSnippet).toBe('console.log(1+1)');
    expect(r[0]!.question).toBe('Bu kod nima qaytaradi?');
  });

  it('raqamsiz matnda "?" bilan tugagan qatorlarni savol deb oladi', () => {
    const r = heuristicParse('Kirish matni.\nClosure nima?\nHoisting nima haqida?\nOddiy gap.');
    expect(r.map((x) => x.question)).toEqual(['Closure nima?', 'Hoisting nima haqida?']);
  });

  it('juda qisqa va bo\'sh bloklarni tashlab yuboradi', () => {
    expect(heuristicParse('1. Hm\n2. Ok\n3. Yetarlicha uzun savol?')).toHaveLength(1);
  });
});

describe('Nomzod savol (toCandidate) va qoidalar', () => {
  const base = { answer: null, explanation: null, codeSnippet: null, options: null, correctIndex: null, difficulty: null, tags: [] as string[] };

  it('raqamlashni olib tashlaydi, javobsizni bo\'sh javob bilan qaytaradi', () => {
    expect(toCandidate({ ...base, question: '12. Closure nima?' })).toMatchObject({ text: 'Closure nima?', answer: '', choices: null });
  });

  it('to\'g\'ri indeksli variantlar test variantiga aylanadi va javob avtomatik to\'ladi', () => {
    const c = toCandidate({ ...base, question: 'Qaysi biri to\'g\'ri?', options: ['a', 'b', 'c'], correctIndex: 2 });
    expect(c).toMatchObject({ answer: 'c', choices: { options: ['a', 'b', 'c'], correctIndex: 2 } });
  });

  it('to\'g\'ri javob noma\'lum bo\'lsa variantlar savol matniga qo\'shiladi (ma\'lumot yo\'qolmaydi)', () => {
    const c = toCandidate({ ...base, question: 'Qaysi biri to\'g\'ri?', options: ['bir', 'ikki'] });
    expect(c!.choices).toBeNull();
    expect(c!.text).toBe('Qaysi biri to\'g\'ri?\nA) bir\nB) ikki');
  });

  it('takrorlangan yoki yaroqsiz variantlar rad etiladi', () => {
    expect(toCandidate({ ...base, question: 'Savol matni?', options: ['a', 'A'], correctIndex: 0 })!.choices).toBeNull();
    expect(toCandidate({ ...base, question: 'Savol matni?', options: ['a', 'b'], correctIndex: 5 })!.choices).toBeNull();
  });

  it('juda qisqa savolni rad etadi', () => {
    expect(toCandidate({ ...base, question: '1. Hm' })).toBeNull();
  });

  it('stripNumbering va hashQuestion', () => {
    expect(stripNumbering('Savol 3: Nima?')).toBe('Nima?');
    expect(stripNumbering('4) Nima?')).toBe('Nima?');
    expect(hashQuestion('  Closure   NIMA? ')).toBe(hashQuestion('closure nima?')); // katta-kichik harf va bo'shliqqa befarq
  });

  it('buildChoices: 4 variant yasaydi, indeks to\'g\'ri, takrorlarni olib tashlaydi', () => {
    for (let i = 0; i < 20; i++) {
      const c = buildChoices('To\'g\'ri', ['x', 'y', 'z'])!;
      expect(c.options).toHaveLength(4);
      expect(c.options[c.correctIndex]).toBe('To\'g\'ri');
    }
    expect(buildChoices('a', ['A', 'b', 'c'])).toBeNull(); // 'A' to'g'ri javobning takrori
    expect(buildChoices('a', ['b', 'b', 'c'])).toBeNull(); // yetarlicha noyob noto'g'ri variant yo'q
    expect(buildChoices('', ['b', 'c', 'd'])).toBeNull();
  });

  it('validateQuestionRules: nashr uchun javob shart, variantlar tekshiriladi', () => {
    const ok = { text: 'Savol matni?', answer: 'Javob', status: 'PUBLISHED' as const };
    expect(validateQuestionRules(ok)).toBeNull();
    expect(validateQuestionRules({ ...ok, answer: '  ' })).toMatch(/javob kerak/);
    expect(validateQuestionRules({ ...ok, answer: '', status: 'DRAFT' })).toBeNull(); // qoralama javobsiz bo'lishi mumkin
    expect(validateQuestionRules({ ...ok, options: ['a'], correctIndex: 0 })).toMatch(/2 dan 6/);
    expect(validateQuestionRules({ ...ok, options: ['a', 'a'], correctIndex: 0 })).toMatch(/takrorlanmasligi/);
    expect(validateQuestionRules({ ...ok, options: ['a', 'b'], correctIndex: null })).toMatch(/To'g'ri variantni/);
    expect(validateQuestionRules({ ...ok, options: ['a', 'b'], correctIndex: 2 })).toMatch(/To'g'ri variantni/);
    expect(validateQuestionRules({ ...ok, correctIndex: 1 })).toMatch(/faqat variantlar bilan/);
  });

  it('safeFilename yo\'l qismlari va boshqaruv belgilarini olib tashlaydi', () => {
    expect(safeFilename('..\\..\\windows\\savollar.pdf')).toBe('savollar.pdf');
    expect(safeFilename('/etc/passwd')).toBe('passwd');
    expect(safeFilename('a\u0000b\nc.docx')).toBe('abc.docx');
    expect(safeFilename('x'.repeat(500)).length).toBe(200);
  });
});

// vi import'i ishlatilmasa ham tip tekshiruvi uchun
void vi;
