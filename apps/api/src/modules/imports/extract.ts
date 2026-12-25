import { extractText as pdfExtractText, getDocumentProxy } from 'unpdf';
import mammoth from 'mammoth';
import { AppError, badRequest } from '../../common/errors';

export type FileKind = 'pdf' | 'docx' | 'text';

export interface Extracted {
  kind: FileKind;
  text: string;
  pageCount: number;
}

const MAX_PDF_PAGES = 300;
const MIN_TEXT_CHARS = 20;

const startsWith = (buf: Buffer, bytes: number[]) => bytes.every((b, i) => buf[i] === b);

/**
 * Fayl turini kengaytmadan emas, MAZMUNIDAN (magic bytes) aniqlaydi: "virus.exe" ni "savollar.pdf" deb
 * nomlab yuklab bo'lmasin. Eski .doc (OLE) qo'llab-quvvatlanmaydi: ishonchli matn olib bo'lmaydi.
 */
export function detectKind(buf: Buffer, filename: string): FileKind {
  if (startsWith(buf, [0x25, 0x50, 0x44, 0x46, 0x2d])) return 'pdf'; // %PDF-
  if (startsWith(buf, [0xd0, 0xcf, 0x11, 0xe0])) {
    throw badRequest('Eski .doc formati qo\'llab-quvvatlanmaydi. Faylni .docx yoki PDF qilib saqlab, qayta yuklang.');
  }
  if (startsWith(buf, [0x50, 0x4b, 0x03, 0x04])) {
    // ZIP: faqat .docx bo'lsa qabul qilamiz (xlsx, pptx, jar... emas)
    if (/\.docx$/i.test(filename)) return 'docx';
    throw badRequest('Faqat PDF, DOCX yoki TXT fayllar qabul qilinadi.');
  }
  // Matn fayli: NUL baytlari bo'lmasligi va kengaytma mos bo'lishi shart
  if (/\.(txt|md)$/i.test(filename) && !buf.subarray(0, 4096).includes(0)) return 'text';
  throw badRequest('Faqat PDF, DOCX yoki TXT fayllar qabul qilinadi.');
}

/** Matnni tozalaydi: satr oxirlarini bir xillaydi, ortiqcha bo'sh qatorlarni qisqartiradi. */
export function cleanText(raw: string): string {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractFromFile(buf: Buffer, filename: string): Promise<Extracted> {
  const kind = detectKind(buf, filename);
  let text = '';
  let pageCount = 0;

  try {
    if (kind === 'pdf') {
      const pdf = await getDocumentProxy(new Uint8Array(buf));
      pageCount = pdf.numPages;
      if (pageCount > MAX_PDF_PAGES) throw badRequest(`PDF juda katta (${pageCount} bet). Eng ko'pi ${MAX_PDF_PAGES} bet.`);
      const res = await pdfExtractText(pdf, { mergePages: true });
      text = res.text;
    } else if (kind === 'docx') {
      text = (await mammoth.extractRawText({ buffer: buf })).value;
      pageCount = 0; // docx'da bet soni aniq emas
    } else {
      text = buf.toString('utf8');
    }
  } catch (err) {
    if (err instanceof AppError) throw err;
    throw badRequest('Faylni o\'qib bo\'lmadi. U buzilgan yoki parol bilan himoyalangan bo\'lishi mumkin.');
  }

  text = cleanText(text);
  if (text.length < MIN_TEXT_CHARS) {
    throw badRequest(
      kind === 'pdf'
        ? 'PDF ichida matn topilmadi. Bu skaner qilingan (rasm) PDF bo\'lishi mumkin: hozircha faqat matnli PDF qo\'llab-quvvatlanadi.'
        : 'Faylda matn topilmadi.',
    );
  }
  return { kind, text, pageCount };
}
