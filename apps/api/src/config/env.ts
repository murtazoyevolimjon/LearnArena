import path from 'node:path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Monorepo: .env ildiz papkada turadi. Mavjud (OS darajasidagi) o'zgaruvchilar ustun turadi.
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
dotenv.config();

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1),
  // Ixtiyoriy: o'rnatilmasa rate limit xotirada ishlaydi (faqat bitta instansiya uchun)
  REDIS_URL: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET kamida 32 belgi bo\'lsin'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET kamida 32 belgi bo\'lsin'),
  ACCESS_TTL_MIN: z.coerce.number().int().positive().default(15),
  REFRESH_TTL_DAYS: z.coerce.number().int().positive().default(7),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:5173')
    .transform((s) =>
      s
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  // AI provayderi. Bo'sh bo'lsa: qaysi kalit berilgan bo'lsa o'sha (ikkalasi bo'lsa Claude).
  AI_PROVIDER: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['gemini', 'anthropic']).optional()),
  // Google Gemini (aistudio.google.com, bepul tarifi bor)
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-flash-latest'),
  ANTHROPIC_API_KEY: z.string().optional(),
  // Claude modeli. Arzonroq variant: claude-haiku-5-5 (taxminan 40 marta arzon), claude-sonnet-5-5.
  AI_MODEL: z.string().default('claude-opus-5-5'),
  // Email (SMTP). Gmail: smtp.gmail.com, 465, va "App password" (oddiy parol emas)
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.string().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().default('LearnArena <no-reply@learnarena.uz>'),
  // Telegram bot (@BotFather dan olinadi). Bo'sh bo'lsa Telegram orqali kirish o'chiq.
  TELEGRAM_BOT_TOKEN: z.string().optional(),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Konfiguratsiya xatosida jim turmaymiz: server ishga tushmasligi kerak.
  console.error('Env konfiguratsiyasi noto\'g\'ri:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
export const isTest = env.NODE_ENV === 'test';
