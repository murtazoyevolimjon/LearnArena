import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Haqiqiy Prisma o'rniga xotiradagi soxta nusxa
vi.mock('../infra/prisma', async () => {
  const { createFakePrisma } = await import('./fakePrisma');
  return { prisma: createFakePrisma() };
});

import { createApp } from '../app';
import { prisma } from '../infra/prisma';

const fake = prisma as unknown as ReturnType<typeof import('./fakePrisma').createFakePrisma>;
const app = createApp();

const creds = { email: 'ali@example.com', username: 'ali_dev', password: 'Parol1234' };
const api = '/api/v1';

const register = (overrides = {}) => request(app).post(`${api}/auth/register`).send({ ...creds, ...overrides });
const cookieOf = (res: request.Response) => (res.headers['set-cookie'] as unknown as string[] | undefined)?.[0];

beforeEach(() => fake.__reset());

describe('POST /auth/register', () => {
  it('foydalanuvchi yaratadi, access token qaytaradi va httpOnly refresh cookie o\'rnatadi', async () => {
    const res = await register();
    expect(res.status).toBe(201);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ email: creds.email, username: creds.username, role: 'USER' });
    expect(res.body.user.passwordHash).toBeUndefined(); // hash hech qachon qaytmaydi
    expect(cookieOf(res)).toMatch(/la_rt=.+HttpOnly/i);
    expect(fake.__db.users[0]!.passwordHash).not.toBe(creds.password); // hashlangan
  });

  it('email takrorlansa 409 beradi', async () => {
    await register();
    const res = await register({ username: 'boshqa_nom' });
    expect(res.status).toBe(409);
    expect(res.body.error.details).toEqual({ field: 'email' });
  });

  it('username takrorlansa 409 beradi', async () => {
    await register();
    const res = await register({ email: 'boshqa@example.com' });
    expect(res.status).toBe(409);
    expect(res.body.error.details).toEqual({ field: 'username' });
  });

  it('zaif parol va noto\'g\'ri email uchun 400 va maydon xatolarini qaytaradi', async () => {
    const res = await register({ password: 'qisqa', email: 'email-emas' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(res.body.error.details)).toEqual(expect.arrayContaining(['password', 'email']));
  });

  it('o\'zini ADMIN qilib ro\'yxatdan o\'tishga ruxsat bermaydi (mass assignment)', async () => {
    const res = await register({ role: 'ADMIN' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('USER');
  });
});

describe('POST /auth/login', () => {
  beforeEach(async () => {
    await register();
  });

  it('to\'g\'ri ma\'lumot bilan kiritadi (email katta-kichik harfga befarq)', async () => {
    const res = await request(app).post(`${api}/auth/login`).send({ email: 'ALI@Example.com', password: creds.password });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
  });

  it('noto\'g\'ri parol va mavjud bo\'lmagan email uchun bir xil xabar beradi', async () => {
    const wrongPass = await request(app).post(`${api}/auth/login`).send({ email: creds.email, password: 'Xato12345' });
    const noUser = await request(app).post(`${api}/auth/login`).send({ email: 'yoq@example.com', password: 'Xato12345' });
    expect(wrongPass.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(wrongPass.body).toEqual(noUser.body);
  });

  it('bloklangan foydalanuvchini 403 bilan rad etadi', async () => {
    fake.__db.users[0]!.isBlocked = true;
    const res = await request(app).post(`${api}/auth/login`).send({ email: creds.email, password: creds.password });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_BLOCKED');
  });
});

describe('GET/PATCH /me', () => {
  it('tokensiz 401, yaroqsiz token bilan TOKEN_INVALID beradi', async () => {
    expect((await request(app).get(`${api}/me`)).status).toBe(401);
    const bad = await request(app).get(`${api}/me`).set('Authorization', 'Bearer garbage');
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('TOKEN_INVALID');
  });

  it('token bilan profilni qaytaradi va yangilaydi', async () => {
    const { body } = await register();
    const auth = { Authorization: `Bearer ${body.accessToken}` };
    const me = await request(app).get(`${api}/me`).set(auth);
    expect(me.body.user.email).toBe(creds.email);

    const upd = await request(app).patch(`${api}/me`).set(auth).send({ username: 'yangi_nom', locale: 'en' });
    expect(upd.status).toBe(200);
    expect(upd.body.user).toMatchObject({ username: 'yangi_nom', locale: 'en' });
  });

  it('PATCH orqali rolni o\'zgartirib bo\'lmaydi', async () => {
    const { body } = await register();
    const res = await request(app)
      .patch(`${api}/me`)
      .set('Authorization', `Bearer ${body.accessToken}`)
      .send({ role: 'ADMIN' }); // sxemada yo'q va bo'sh o'zgarish sifatida rad etiladi
    expect(res.status).toBe(400);
    expect(fake.__db.users[0]!.role).toBe('USER');
  });

  it('token hali yaroqli bo\'lsa ham bloklangan foydalanuvchi darhol rad etiladi', async () => {
    const { body } = await register();
    fake.__db.users[0]!.isBlocked = true;
    const res = await request(app).get(`${api}/me`).set('Authorization', `Bearer ${body.accessToken}`);
    expect(res.status).toBe(403);
  });
});

describe('POST /auth/refresh (rotation)', () => {
  it('yangi access token va yangi refresh cookie beradi, eskisini bekor qiladi', async () => {
    const reg = await register();
    const oldCookie = cookieOf(reg)!;

    const res = await request(app).post(`${api}/auth/refresh`).set('Cookie', oldCookie);
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(cookieOf(res)).toBeTruthy();
    expect(cookieOf(res)!.split(';')[0]).not.toBe(oldCookie.split(';')[0]);
    expect(fake.__db.refreshTokens.filter((t) => t.revokedAt === null)).toHaveLength(1);
  });

  it('cookie yo\'q bo\'lsa 401', async () => {
    const res = await request(app).post(`${api}/auth/refresh`);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('REFRESH_INVALID');
  });

  it('eskirgan token qayta ishlatilsa (o\'g\'irlik) butun oila bekor qilinadi', async () => {
    const reg = await register();
    const stolen = cookieOf(reg)!;
    const rotated = await request(app).post(`${api}/auth/refresh`).set('Cookie', stolen);
    const legitCookie = cookieOf(rotated)!;

    // Aylantirish 1 daqiqa oldin bo'lgan deb ko'rsatamiz (grace oynasidan tashqarida)
    fake.__db.refreshTokens.find((t) => t.revokedAt)!.revokedAt = new Date(Date.now() - 60_000);

    const replay = await request(app).post(`${api}/auth/refresh`).set('Cookie', stolen);
    expect(replay.status).toBe(401);

    // Qonuniy foydalanuvchining yangi tokeni ham endi ishlamaydi
    const legit = await request(app).post(`${api}/auth/refresh`).set('Cookie', legitCookie);
    expect(legit.status).toBe(401);
  });

  it('grace oynasi ichidagi qayta urinish rad etiladi, lekin oilani bekor qilmaydi', async () => {
    const reg = await register();
    const first = cookieOf(reg)!;
    const rotated = await request(app).post(`${api}/auth/refresh`).set('Cookie', first);
    const newer = cookieOf(rotated)!;

    const dup = await request(app).post(`${api}/auth/refresh`).set('Cookie', first); // parallel tab
    expect(dup.status).toBe(401);

    const ok = await request(app).post(`${api}/auth/refresh`).set('Cookie', newer);
    expect(ok.status).toBe(200);
  });

  it('bloklangan foydalanuvchi refresh qila olmaydi', async () => {
    const reg = await register();
    fake.__db.users[0]!.isBlocked = true;
    const res = await request(app).post(`${api}/auth/refresh`).set('Cookie', cookieOf(reg)!);
    expect(res.status).toBe(401);
  });

  it('ruxsat etilmagan Origin dan kelgan refresh so\'rovini rad etadi (CSRF)', async () => {
    const reg = await register();
    const res = await request(app)
      .post(`${api}/auth/refresh`)
      .set('Origin', 'https://evil.example')
      .set('Cookie', cookieOf(reg)!);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('BAD_ORIGIN');
  });
});

describe('POST /auth/logout', () => {
  it('sessiyani bekor qiladi: shundan keyin refresh ishlamaydi', async () => {
    const reg = await register();
    const cookie = cookieOf(reg)!;
    const out = await request(app).post(`${api}/auth/logout`).set('Cookie', cookie);
    expect(out.status).toBe(204);
    const res = await request(app).post(`${api}/auth/refresh`).set('Cookie', cookie);
    expect(res.status).toBe(401);
  });
});

describe('Admin himoyasi', () => {
  it('tokensiz 401, oddiy foydalanuvchiga 403, adminga 200', async () => {
    expect((await request(app).get(`${api}/admin/ping`)).status).toBe(401);

    const { body } = await register();
    const asUser = await request(app).get(`${api}/admin/ping`).set('Authorization', `Bearer ${body.accessToken}`);
    expect(asUser.status).toBe(403);

    fake.__db.users[0]!.role = 'ADMIN'; // rol o'zgarishi darhol kuchga kiradi (tokenni yangilamasdan)
    const asAdmin = await request(app).get(`${api}/admin/ping`).set('Authorization', `Bearer ${body.accessToken}`);
    expect(asAdmin.status).toBe(200);
  });
});

describe('Umumiy', () => {
  it('health ishlaydi, noma\'lum yo\'l 404 JSON beradi, xavfsizlik sarlavhalari bor', async () => {
    const h = await request(app).get(`${api}/health`);
    expect(h.status).toBe(200);
    expect(h.headers['x-content-type-options']).toBe('nosniff');
    expect(h.headers['x-powered-by']).toBeUndefined();

    const nf = await request(app).get(`${api}/yoq`);
    expect(nf.status).toBe(404);
    expect(nf.body.error.code).toBe('NOT_FOUND');
  });

  it('buzuq JSON uchun 400 qaytaradi', async () => {
    const res = await request(app).post(`${api}/auth/login`).set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_JSON');
  });

  it('CORS: ruxsat etilmagan originga Access-Control-Allow-Origin bermaydi', async () => {
    const bad = await request(app).get(`${api}/health`).set('Origin', 'https://evil.example');
    expect(bad.headers['access-control-allow-origin']).toBeUndefined();
    const good = await request(app).get(`${api}/health`).set('Origin', 'http://localhost:5173');
    expect(good.headers['access-control-allow-origin']).toBe('http://localhost:5173');
  });
});
