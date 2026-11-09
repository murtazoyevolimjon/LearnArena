import { zodToJsonSchema } from 'zod-to-json-schema';
import { loginSchema, registerSchema, updateProfileSchema } from '@learnarena/shared';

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
        summary: 'Ro\'yxatdan o\'tish',
        requestBody: jsonBody('RegisterInput'),
        responses: { ...authOk('Yaratildi', '201'), 400: errorResponses[400], 409: { description: 'Email yoki nom band' } },
      },
    },
    '/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Kirish',
        requestBody: jsonBody('LoginInput'),
        responses: { ...authOk('Muvaffaqiyatli'), 400: errorResponses[400], 401: errorResponses[401], 403: { description: 'Hisob bloklangan' } },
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
