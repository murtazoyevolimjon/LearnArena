import type { CardStatus } from '@learnarena/shared';

export interface CardState {
  repetitions: number; // ketma-ket to'g'ri takrorlashlar soni
  intervalDays: number; // keyingi takrorlashgacha kunlar
  easeFactor: number; // "yengillik" koeffitsienti (boshlang'ich 2.5)
}

export interface SchedulingResult extends CardState {
  status: CardStatus;
  nextReviewAt: Date;
}

const MIN_EASE = 1.3;
const RELEARN_MINUTES = 10; // bilmagan karta 10 daqiqadan keyin qaytadi (ertasigacha kutmaydi)
const MASTERED_AFTER_DAYS = 21;

/** "Bildim" -> 4 ("biroz o'ylab esladim"), "Bilmadim" -> 1. Aniq baho (0-5) berilsa o'sha ishlatiladi. */
export const qualityFromKnew = (knew: boolean) => (knew ? 4 : 1);

/**
 * SuperMemo-2: sifat bahosi (0-5) asosida keyingi takrorlash muddatini hisoblaydi.
 *  - baho < 3 (esdan chiqqan): zanjir uziladi, karta yaqin orada (10 daqiqa) qayta ko'rsatiladi
 *  - baho >= 3: interval 1 kun -> 6 kun -> oldingi interval * easeFactor
 *  - easeFactor har javobdan keyin moslanadi, 1.3 dan pastga tushmaydi
 */
export function sm2(prev: CardState, quality: number, now = new Date()): SchedulingResult {
  const q = Math.max(0, Math.min(5, Math.round(quality)));

  let { repetitions, intervalDays } = prev;
  const ease = Math.max(MIN_EASE, prev.easeFactor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));

  if (q < 3) {
    // Eski easeFactor saqlanadi: bitta xato kartani abadiy "qiyin" qilib qo'ymasin (klassik SM-2 ham shunday)
    return {
      repetitions: 0,
      intervalDays: 0,
      easeFactor: prev.easeFactor,
      status: 'LEARNING',
      nextReviewAt: new Date(now.getTime() + RELEARN_MINUTES * 60_000),
    };
  }

  repetitions += 1;
  if (repetitions === 1) intervalDays = 1;
  else if (repetitions === 2) intervalDays = 6;
  else intervalDays = Math.round(Math.max(1, intervalDays) * ease);

  return {
    repetitions,
    intervalDays,
    easeFactor: Math.round(ease * 100) / 100,
    status: statusFor(repetitions, intervalDays),
    nextReviewAt: new Date(now.getTime() + intervalDays * 86_400_000),
  };
}

/** Karta holati: 1-takrorlash "o'rganilmoqda", keyin "takrorlash", interval 21 kundan oshsa "o'zlashtirilgan". */
export function statusFor(repetitions: number, intervalDays: number): CardStatus {
  if (repetitions === 0) return 'LEARNING';
  if (intervalDays >= MASTERED_AFTER_DAYS) return 'MASTERED';
  return repetitions >= 2 ? 'REVIEW' : 'LEARNING';
}
