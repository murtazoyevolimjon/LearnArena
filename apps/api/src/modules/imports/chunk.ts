import { badRequest } from '../../common/errors';

export const CHUNK_CHARS = 6000; // ~2-3 ming token: modelga bitta so'rovda qulay hajm
export const OVERLAP_CHARS = 300; // bo'lak chegarasida kesilgan savol keyingi bo'lakda to'liq ko'rinsin
export const MAX_CHUNKS = 40; // xarajat va vaqtni cheklash: ~240 ming belgi

/**
 * Uzun matnni modelga yuborish uchun bo'laklarga ajratadi. Bo'laklar satr chegarasida kesiladi
 * (so'z yoki savolning o'rtasida emas). Keyingi bo'lak oldingisining oxirgi qismidan boshlanadi (overlap),
 * dublikatlar keyin contentHash bilan olib tashlanadi.
 */
export function chunkText(text: string, size = CHUNK_CHARS, overlap = OVERLAP_CHARS, maxChunks = MAX_CHUNKS): string[] {
  if (text.length <= size) return [text];

  // Juda uzun yagona satrlarni ham bo'lamiz (masalan, PDF'dan satrsiz chiqqan matn)
  const lines: string[] = [];
  for (const line of text.split('\n')) {
    if (line.length <= size) lines.push(line);
    else for (let i = 0; i < line.length; i += size) lines.push(line.slice(i, i + size));
  }

  const chunks: string[] = [];
  let current: string[] = [];
  let len = 0;
  for (const line of lines) {
    if (len + line.length + 1 > size && current.length) {
      chunks.push(current.join('\n'));
      // Overlap: oxirgi satrlardan eng ko'pi bilan ~overlap belgi qaytarib olamiz.
      // Oxirgi satrning o'zi overlap'dan uzun bo'lsa, uning faqat oxirgi qismi olinadi (bo'lak ikki baravar kattalashmasin).
      const tail: string[] = [];
      let tailLen = 0;
      for (let i = current.length - 1; i >= 0; i--) {
        const line = current[i]!;
        if (tailLen + line.length + 1 <= overlap) {
          tail.unshift(line);
          tailLen += line.length + 1;
        } else {
          if (tail.length === 0) {
            tail.unshift(line.slice(-overlap));
            tailLen = overlap + 1;
          }
          break;
        }
      }
      current = tail;
      len = tailLen;
    }
    current.push(line);
    len += line.length + 1;
  }
  if (current.length) chunks.push(current.join('\n'));

  if (chunks.length > maxChunks) {
    throw badRequest(`Fayl juda katta (${chunks.length} bo'lak). Eng ko'pi ${maxChunks} bo'lak: faylni qismlarga bo'lib yuklang.`);
  }
  return chunks;
}
