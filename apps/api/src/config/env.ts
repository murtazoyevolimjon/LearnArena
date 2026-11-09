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
  ANTHROPIC_API_KEY: z.string().optional(),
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
