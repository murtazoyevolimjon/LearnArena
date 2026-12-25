import { z } from 'zod';

// ---------- Enumlar (Prisma enumlari bilan bir xil bo'lishi shart) ----------
export const Role = { USER: 'USER', ADMIN: 'ADMIN' } as const;
export type Role = (typeof Role)[keyof typeof Role];

export const Difficulty = { JUNIOR: 'JUNIOR', MIDDLE: 'MIDDLE', SENIOR: 'SENIOR' } as const;
export type Difficulty = (typeof Difficulty)[keyof typeof Difficulty];

/** Kod qaysi kanal orqali yuboriladi */
export type CodeChannel = 'EMAIL' | 'TELEGRAM';
/** Kod uzunligi: ikkala kanalga ham 6 xonali */
export const CODE_LENGTH: Record<CodeChannel, number> = { EMAIL: 6, TELEGRAM: 6 };

// ---------- Auth sxemalari (klient va server bir xil tekshiradi) ----------
export const passwordSchema = z
  .string()
  .min(8, 'Parol kamida 8 belgidan iborat bo\'lishi kerak')
  .max(72, 'Parol 72 belgidan oshmasligi kerak') // bcrypt 72 baytdan keyingisini e'tiborsiz qoldiradi
  .regex(/[A-Za-z]/, 'Parolda kamida bitta harf bo\'lishi kerak')
  .regex(/\d/, 'Parolda kamida bitta raqam bo\'lishi kerak');

/**
 * Ko'rinadigan ism (noyob emas). Har qanday tildagi harflar, raqam, bo'shliq va _ . ' - ruxsat etiladi,
 * lekin "<", ">", "&" kabi belgilar yo'q: ism boshqalarga ko'rsatiladi, HTML qo'shib bo'lmasin.
 */
export const usernameSchema = z
  .string()
  .trim()
  .min(2, 'Ism kamida 2 belgi bo\'lsin')
  .max(30, 'Ism 30 belgidan oshmasin')
  .regex(/^[\p{L}\p{N} _.'’-]+$/u, 'Ismda faqat harf, raqam, bo\'shliq va _ . \' - ishlatiladi');

/** @handle: kichik lotin harf, raqam va _ (3-20 belgi). Avtomatik yaratiladi, keyin o'zgartirish mumkin. */
export const handleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,20}$/, 'Handle 3-20 belgi: kichik lotin harf, raqam va _');

const emailSchema =z.string().trim().toLowerCase().email('Email noto\'g\'ri');

/** Telegram username: 5-32 belgi, lotin harf/raqam/_ . "@" bo'lsa olib tashlanadi, kichik harfga o'tkaziladi. */
export const telegramUsernameSchema = z
  .string()
  .trim()
  .transform((s) => s.replace(/^@/, '').toLowerCase())
  .pipe(z.string().regex(/^[a-z0-9_]{5,32}$/, 'Telegram username noto\'g\'ri (5-32 belgi, lotin harf, raqam va _)'));

/**
 * Kirish identifikatori: email YOKI Telegram username. "@" ichida bo'lsa email, bo'lmasa username
 * (boshidagi "@" avval olib tashlanadi, shuning uchun email hech qachon "@" bilan boshlanmaydi).
 */
export const identifierSchema = z
  .string()
  .trim()
  .min(3, 'Email yoki Telegram username kiriting')
  .max(100)
  .transform((s) => s.replace(/^@/, '').toLowerCase())
  .refine(
    (s) => (s.includes('@') ? emailSchema.safeParse(s).success : telegramUsernameSchema.safeParse(s).success),
    'Email yoki Telegram username noto\'g\'ri',
  );

export const identifierChannel = (identifier: string): CodeChannel => (identifier.includes('@') ? 'EMAIL' : 'TELEGRAM');

/** Ro'yxatdan o'tish: aynan bittasi, email yoki telegram. */
export const registerSchema = z
  .object({
    email: emailSchema.optional(),
    telegram: telegramUsernameSchema.optional(),
    username: usernameSchema,
    password: passwordSchema,
  })
  .refine((v) => Boolean(v.email) !== Boolean(v.telegram), {
    message: 'Email yoki Telegram username dan faqat bittasini kiriting',
    path: ['email'],
  });
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  identifier: identifierSchema,
  password: z.string().min(1, 'Parolni kiriting').max(72),
});
export type LoginInput = z.infer<typeof loginSchema>;

// Yuborilgan kod: 6 xonali (email ham, Telegram ham)
export const verifyCodeSchema = z.object({
  identifier: identifierSchema,
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Kod 6 ta raqamdan iborat bo\'lishi kerak'),
});
export type VerifyCodeInput = z.infer<typeof verifyCodeSchema>;

export const resendCodeSchema = z.object({ identifier: identifierSchema });
export type ResendCodeInput = z.infer<typeof resendCodeSchema>;

export const updateProfileSchema = z
  .object({
    username: usernameSchema.optional(),
    handle: handleSchema.optional(),
    locale: z.enum(['uz', 'en']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Hech narsa o\'zgartirilmadi' });
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

// ---------- Kontent: mavzular, savollar, flashcard, test ----------
const difficultyEnum = z.enum(['JUNIOR', 'MIDDLE', 'SENIOR']);

/** Savollar ro'yxati so'rovi: filtr (mavzu, qiyinlik, teg), qidiruv, sahifalash. */
export const questionQuerySchema = z.object({
  topic: z.string().trim().min(1).max(60).optional(), // mavzu slug'i
  difficulty: difficultyEnum.optional(),
  tags: z
    .string()
    .optional()
    .transform((s) => (s ? s.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 10) : undefined)),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type QuestionQuery = z.infer<typeof questionQuerySchema>;

export const dueQuerySchema = z.object({
  topic: z.string().trim().min(1).max(60).optional(),
  difficulty: difficultyEnum.optional(),
  // Foydalanuvchi bir mashg'ulotda nechta karta ko'rishini o'zi tanlaydi (10-100)
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

/** "Bildim / Bilmadim" (knew) yoki aniq sifat bahosi (0-5, SM-2). */
export const reviewSchema = z
  .object({ knew: z.boolean().optional(), quality: z.number().int().min(0).max(5).optional() })
  .refine((v) => v.knew !== undefined || v.quality !== undefined, { message: 'knew yoki quality kerak' });

export const practiceSessionSchema = z.object({
  topic: z.string().trim().min(1).max(60).optional(),
  difficulty: difficultyEnum.optional(),
  count: z.number().int().min(1).max(20).default(10),
});

export const practiceAnswerSchema = z.object({
  questionId: z.string().min(1).max(40),
  choiceIndex: z.number().int().min(0).max(9),
  timeMs: z.number().int().min(0).max(3_600_000).optional(),
});

// ---------- Admin: savollarni boshqarish va import ----------
export type QuestionStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';

/** Qo'lda savol qo'shish/tahrirlash. Javob ixtiyoriy: bo'sh bo'lsa savol qoralama bo'lib qoladi (yoki AI yozadi). */
export const adminQuestionBase = z.object({
  topic: z.string().trim().min(1, 'Mavzuni tanlang').max(60), // mavzu slug'i
  text: z.string().trim().min(8, 'Savol kamida 8 belgi bo\'lsin').max(2000, 'Savol juda uzun'),
  answer: z.string().trim().max(5000, 'Javob juda uzun').default(''),
  explanation: z.string().trim().max(3000).nullish().transform((v) => v || null),
  codeSnippet: z.string().max(5000).nullish().transform((v) => (v && v.trim() ? v : null)),
  difficulty: difficultyEnum.default('JUNIOR'),
  tags: z
    .array(z.string().trim().toLowerCase().min(1).max(30))
    .max(10)
    .default([]),
  // Test uchun variantlar (ixtiyoriy): bo'lsa kamida 2 ta va to'g'ri indeks kerak
  options: z.array(z.string().trim().min(1, 'Variant bo\'sh bo\'lmasin').max(300)).max(6).nullish(),
  correctIndex: z.number().int().min(0).nullish(),
  status: z.enum(['DRAFT', 'PUBLISHED']).default('DRAFT'),
});
export const adminQuestionCreateSchema = adminQuestionBase;
export const adminQuestionPatchSchema = adminQuestionBase.partial();
export type AdminQuestionInput = z.infer<typeof adminQuestionCreateSchema>;

export const adminQuestionQuerySchema = z.object({
  status: z.enum(['DRAFT', 'PUBLISHED', 'ARCHIVED']).optional(),
  topic: z.string().trim().min(1).max(60).optional(),
  importId: z.string().trim().min(1).max(40).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const publishImportSchema = z.object({ ids: z.array(z.string().min(1).max(40)).max(500).optional() });

export const aiSuggestSchema = z.object({
  text: z.string().trim().min(8).max(2000),
  codeSnippet: z.string().max(5000).nullish(),
});

export interface AdminQuestionDto {
  id: string;
  topic: { slug: string; name: string };
  text: string;
  answer: string;
  explanation: string | null;
  codeSnippet: string | null;
  difficulty: Difficulty;
  tags: string[];
  status: QuestionStatus;
  aiGenerated: boolean;
  options: string[] | null;
  correctIndex: number | null;
  importId: string | null;
  createdAt: string;
}

export type ImportStatus = 'UPLOADED' | 'EXTRACTING' | 'PROCESSING' | 'REVIEW' | 'PUBLISHED' | 'FAILED';

export interface AdminImportDto {
  id: string;
  filename: string;
  status: ImportStatus;
  topic: { slug: string; name: string } | null;
  pageCount: number;
  chunkCount: number;
  processedChunks: number;
  questionsFound: number;
  duplicatesSkipped: number;
  useAi: boolean;
  generateAnswers: boolean;
  error: string | null;
  createdAt: string;
  /** Faqat bitta importni o'qishda: hali nashr qilinmagan qoralamalar va ulardan javobsizlari */
  drafts?: { total: number; withoutAnswer: number };
}

/** AI taklif qilgan javob (qo'lda savol qo'shishda "AI javob yozsin" tugmasi uchun). */
export interface AiSuggestion {
  answer: string;
  explanation: string;
  options: string[] | null;
  correctIndex: number | null;
  difficulty: Difficulty;
  tags: string[];
}

export interface AiStatus {
  enabled: boolean;
  model: string | null;
}

export interface TopicDto {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  icon: string | null;
  counts: Record<Difficulty, number>;
  total: number;
}

export interface QuestionDto {
  id: string;
  topic: { slug: string; name: string };
  text: string;
  answer: string;
  explanation: string | null;
  codeSnippet: string | null;
  difficulty: Difficulty;
  tags: string[];
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export type CardStatus = 'NEW' | 'LEARNING' | 'REVIEW' | 'MASTERED';

export interface FlashcardDto {
  question: QuestionDto;
  status: CardStatus;
}

export interface FlashcardDeck {
  items: FlashcardDto[];
  /** Qancha karta takrorlash muddati kelgan / hali ko'rilmagan */
  counts: { due: number; fresh: number };
}

export interface ReviewResult {
  status: CardStatus;
  intervalDays: number;
  nextReviewAt: string;
}

/** Test savoli: to'g'ri javob YUBORILMAYDI (faqat serverda tekshiriladi). */
export interface PracticeQuestionDto {
  id: string;
  topic: { slug: string; name: string };
  text: string;
  codeSnippet: string | null;
  difficulty: Difficulty;
  options: string[];
}

export interface PracticeAnswerResult {
  correct: boolean;
  correctIndex: number;
  answer: string;
  explanation: string | null;
}

export interface DashboardDto {
  practice: { attempts: number; correct: number; accuracy: number };
  flashcards: { total: number; dueNow: number; byStatus: Record<CardStatus, number> };
  streakDays: number;
  topics: { slug: string; name: string; total: number; attempts: number; correct: number; learned: number }[];
}

// ---------- DTO turlari ----------
export interface UserDto {
  id: string;
  email: string | null;
  telegramUsername: string | null;
  username: string;
  handle: string;
  role: Role;
  locale: string;
  createdAt: string;
}

export interface AuthResponse {
  accessToken: string;
  user: UserDto;
}

/** login javobi: tasdiqlangan hisob uchun sessiya, tasdiqlanmagan uchun "kodni kiriting". */
export type LoginResponse = AuthResponse | CodeRequiredResponse;

/** register (va tasdiqlanmagan hisob bilan login) shuni qaytaradi: tokenlar faqat kod tasdiqlangandan keyin beriladi. */
export interface CodeRequiredResponse {
  codeRequired: true;
  /** verify/resend ga qaytarib yuboriladigan normallashtirilgan identifikator */
  identifier: string;
  channel: CodeChannel;
  codeLength: number;
  /**
   * Faqat Telegram hisobi botga hali ulanmagan bo'lsa: foydalanuvchi shu havolani ochib "Start"
   * bosishi kerak, shundan keyin bot kodni yuboradi.
   */
  telegramLink?: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}
