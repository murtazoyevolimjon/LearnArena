import { zodToJsonSchema } from 'zod-to-json-schema';
import { loginSchema, registerSchema, resendCodeSchema, updateProfileSchema, verifyCodeSchema } from '@learnarena/shared';

// Zod sxemalardan JSON Schema olamiz: validatsiya va hujjat bir manbadan chiqadi.
const schemaOf = (s: Parameters<typeof zodToJsonSchema>[0]) => {
  const { $schema: _omit, ...rest } = zodToJsonSchema(s, { target: 'openApi3' }) as Record<string, unknown>;
  return rest;
};

const jsonBody = (schemaRef: string) => ({
  required: true,
  content: { 'application/json': { schema: { $ref: `#/components/schemas/${schemaRef}` } } },
});

const errorResponses = {
  400: { description: 'Validatsiya xatosi', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
  401: { description: 'Avtorizatsiya xatosi', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
};

const authOk = (description: string, status = '200') => ({
  [status]: {
    description: `${description}. Refresh token httpOnly cookie sifatida o'rnatiladi.`,
    content: { 'application/json': { schema: { $ref: '#/components/schemas/AuthResponse' } } },
  },
});

const codeSent = (description: string, status = '200') => ({
  [status]: {
    description,
    content: {
      'application/json': {
        schema: {
          type: 'object',
          properties: {
            codeRequired: { type: 'boolean', example: true },
            identifier: { type: 'string', description: 'verify/resend ga qaytarib yuboriladi' },
            channel: { type: 'string', enum: ['EMAIL', 'TELEGRAM'] },
            codeLength: { type: 'integer', description: 'Hozir har ikki kanalda 6' },
            telegramLink: {
              type: 'string',
              description: 'Faqat Telegram hisobi botga ulanmagan bo\'lsa: havolani ochib Start bosish kerak',
            },
          },
        },
      },
    },
  },
});

export const openApiSpec = {
  openapi: '3.0.3',
  info: { title: 'LearnArena API', version: '0.1.0', description: 'Intervyu/imtihon tayyorgarligi platformasi API\'si' },
  servers: [{ url: '/api/v1' }],
  tags: [{ name: 'Auth' }, { name: 'Me' }, { name: 'Admin' }, { name: 'System' }],
  paths: {
    '/health': { get: { tags: ['System'], summary: 'Sog\'liq tekshiruvi', responses: { 200: { description: 'OK' } } } },
    '/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Ro\'yxatdan o\'tish, 1-qadam. `email` YOKI `telegram` (bittasi). Emailga 6 xonali kod; Telegramda botga ulash havolasi, keyin bot 6 xonali kodni yuboradi.',
        requestBody: jsonBody('RegisterInput'),
        responses: { ...codeSent('Kod yuborildi', '202'), 400: errorResponses[400], 409: { description: 'Email band' } },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary:
          'Kirish. `identifier` = email yoki Telegram username. Tasdiqlangan hisob uchun darhol tokenlar beriladi (kod so\'ralmaydi). ' +
          'Hisob hali tasdiqlanmagan bo\'lsa `codeRequired: true` qaytadi va kod yuboriladi.',
        requestBody: jsonBody('LoginInput'),
        responses: { ...authOk('Kirildi (yoki tasdiqlanmagan hisob uchun `codeRequired`)'), 400: errorResponses[400], 401: errorResponses[401], 403: { description: 'Hisob bloklangan' } },
      },
    },
    '/auth/verify': {
      post: {
        tags: ['Auth'],
        summary: 'Kodni tasdiqlash, 2-qadam (kirish va ro\'yxatdan o\'tish uchun umumiy). Tokenlar shu yerda beriladi.',
        requestBody: jsonBody('VerifyCodeInput'),
        responses: { ...authOk('Kod to\'g\'ri'), 401: { description: 'INVALID_CODE: kod noto\'g\'ri, muddati tugagan yoki urinishlar tugagan' } },
      },
    },
    '/auth/resend': {
      post: {
        tags: ['Auth'],
        summary: 'Kodni qayta yuborish (60 soniyada bir marta). Email mavjudligi oshkor qilinmaydi.',
        requestBody: jsonBody('ResendCodeInput'),
        responses: { 204: { description: 'So\'rov qabul qilindi' } },
      },
    },
    '/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Access tokenni yangilash (cookie\'dagi refresh token bilan, aylantiriladi)',
        responses: { ...authOk('Yangilandi'), 401: errorResponses[401] },
      },
    },
    '/auth/logout': { post: { tags: ['Auth'], summary: 'Chiqish', responses: { 204: { description: 'Chiqildi' } } } },
    '/me': {
      get: {
        tags: ['Me'],
        summary: 'Joriy foydalanuvchi',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'OK' }, 401: errorResponses[401] },
      },
      patch: {
        tags: ['Me'],
        summary: 'Profilni yangilash',
        security: [{ bearerAuth: [] }],
        requestBody: jsonBody('UpdateProfileInput'),
        responses: { 200: { description: 'OK' }, 400: errorResponses[400], 409: { description: 'Nom band' } },
      },
    },
    '/admin/ping': {
      get: {
        tags: ['Admin'],
        summary: 'Admin himoyasini tekshirish',
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: 'OK' }, 403: { description: 'Admin emas' } },
      },
    },
  },
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      RegisterInput: schemaOf(registerSchema),
      LoginInput: schemaOf(loginSchema),
      VerifyCodeInput: schemaOf(verifyCodeSchema),
      ResendCodeInput: schemaOf(resendCodeSchema),
      UpdateProfileInput: schemaOf(updateProfileSchema),
      Error: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: { code: { type: 'string' }, message: { type: 'string' }, details: {} },
          },
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          email: { type: 'string' },
          username: { type: 'string' },
          role: { type: 'string', enum: ['USER', 'ADMIN'] },
          locale: { type: 'string' },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      AuthResponse: {
        type: 'object',
        properties: { accessToken: { type: 'string' }, user: { $ref: '#/components/schemas/User' } },
      },
    },
  },
};
