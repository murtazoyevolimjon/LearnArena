import crypto from 'node:crypto';

/**
 * Ismdan @handle asosini yasaydi: lotinga o'tkazadi (diakritiklarsiz), o'zbek apostrofini olib tashlaydi
 * (G'ulom -> gulom), boshqa belgilarni "_" ga almashtiradi. Hech narsa qolmasa (masalan, faqat kirill
 * harflar) "user" ishlatiladi. Uzunligi 15 dan oshmaydi: oxiriga "_NNNN" qo'shish uchun joy qoladi (jami <= 20).
 */
export function baseHandle(name: string): string {
  const s = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’`ʻʼ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 15)
    .replace(/_+$/g, '');
  return s.length >= 3 ? s : 'user';
}

/**
 * i-urinish uchun nomzod: 0-urinishda toza asos (olimjon), keyingilarida tasodifiy 4 xonali son
 * (olimjon_4821). Bandligini baza noyoblik cheklovi aniqlaydi, chaqiruvchi qayta urinadi.
 */
export function handleCandidate(name: string, attempt: number): string {
  const base = baseHandle(name);
  return attempt === 0 ? base : `${base}_${crypto.randomInt(1000, 10_000)}`;
}
