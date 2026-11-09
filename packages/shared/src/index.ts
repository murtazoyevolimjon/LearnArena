import { z } from 'zod';

// ---------- Enumlar (Prisma enumlari bilan bir xil bo'lishi shart) ----------
export const Role = { USER: 'USER', ADMIN: 'ADMIN' } as const;
export type Role = (typeof Role)[keyof typeof Role];

export const Difficulty = { JUNIOR: 'JUNIOR', MIDDLE: 'MIDDLE', SENIOR: 'SENIOR' } as const;
export type Difficulty = (typeof Difficulty)[keyof typeof Difficulty];

// ---------- Auth sxemalari (klient va server bir xil tekshiradi) ----------
const passwordSchema = z
  .string()
  .min(8, 'Parol kamida 8 belgidan iborat bo\'lishi kerak')
  .max(72, 'Parol 72 belgidan oshmasligi kerak') // bcrypt 72 baytdan keyingisini e'tiborsiz qoldiradi
  .regex(/[A-Za-z]/, 'Parolda kamida bitta harf bo\'lishi kerak')
  .regex(/\d/, 'Parolda kamida bitta raqam bo\'lishi kerak');

export const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email noto\'g\'ri'),
  username: z
    .string()
    .trim()
    .min(3, 'Foydalanuvchi nomi kamida 3 belgi')
    .max(24, 'Foydalanuvchi nomi 24 belgidan oshmasin')
    .regex(/^[a-zA-Z0-9_]+$/, 'Faqat lotin harflari, raqam va _ ishlatiladi'),
  password: passwordSchema,
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Email noto\'g\'ri'),
  password: z.string().min(1, 'Parolni kiriting').max(72),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const updateProfileSchema = z
  .object({
    username: registerSchema.shape.username.optional(),
    locale: z.enum(['uz', 'en']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Hech narsa o\'zgartirilmadi' });
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

// ---------- DTO turlari ----------
export interface UserDto {
  id: string;
  email: string;
  username: string;
  role: Role;
  locale: string;
  createdAt: string;
}

export interface AuthResponse {
  accessToken: string;
  user: UserDto;
}

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown };
}
