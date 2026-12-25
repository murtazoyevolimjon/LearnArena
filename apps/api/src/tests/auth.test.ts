import crypto from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Haqiqiy Prisma o'rniga xotiradagi soxta nusxa
vi.mock('../infra/prisma', async () => {
  const { createFakePrisma } = await import('./fakePrisma');
  return { prisma: createFakePrisma() };
});

import { createApp } from '../app';
import { outbox } from '../infra/mailer';
import { prisma } from '../infra/prisma';
import { telegramOutbox } from '../infra/telegram';
import { baseHandle } from '../modules/auth/handle';
import { handleUpdate } from '../modules/telegram/bot';

const fake = prisma as unknown as ReturnType<typeof import('./fakePrisma').createFakePrisma>;
const app = createApp();

const creds = { email: 'ali@example.com', username: 'ali_dev', password: 'Parol1234' };
const tg = { telegram: '@Ali_TG', username: 'ali_dev', password: 'Parol1234' }; // Telegram username'i: ali_tg
const api = '/api/v1';

const register = (overrides = {}) => request(app).post(`${api}/auth/register`).send({ ...creds, ...overrides });
const login = (overrides = {}) =>
  request(app).post(`${api}/auth/login`).send({ identifier: creds.email, password: creds.password, ...overrides });
const verify = (code: string, identifier = creds.email) => request(app).post(`${api}/auth/verify`).send({ identifier, code });
const cookieOf = (res: request.Response) => (res.headers['set-cookie'] as unknown as string[] | undefined)?.[0];

/** Oxirgi yuborilgan xatdan 6 xonali kodni oladi */
const lastEmailCode = () => {
  const m = outbox[outbox.length - 1]?.text.match(/\b(\d{6})\b/);
  if (!m) throw new Error('Xatda kod topilmadi');
  return m[1]!;
};

/** To'liq oqim: ro'yxatdan o'tish -> kod -> tokenlar. Ko'p testlar uchun qulaylik. */
async function signup(overrides = {}) {
  const reg = await register(overrides);
  expect(reg.status).toBe(202);
  const res = await verify(lastEmailCode(), (overrides as { email?: string }).email ?? creds.email);
  expect(res.status).toBe(200);
  return res;
}

/** Kod yuborilgandan keyin cooldown (60s) o'tgan deb ko'rsatadi */
const expireCooldown = () => fake.__db.codes.forEach((c) => (c.createdAt = new Date(Date.now() - 61_000)));

// ---- Telegram yordamchilari ----
const tgRegister = (overrides = {}) =>
  request(app).post(`${api}/auth/register`).send({ ...tg, ...overrides });
const tokenOf = (link: string) => new URL(link).searchParams.get('start')!;

/** Foydalanuvchi botda "Start" bosganini simulyatsiya qiladi */
const pressStart = (token: string, opts: { username?: string | null; chatId?: number; type?: string } = {}) => {
  const chatId = opts.chatId ?? 777;
  return handleUpdate({
    update_id: 1,
    message: {
      text: `/start ${token}`,
      chat: { id: chatId, type: opts.type ?? 'private' },
      from: { id: chatId, ...(opts.username === null ? {} : { username: opts.username ?? 'Ali_TG' }) },
    },
  });
};
const lastTelegramCode = () => {
  const m = [...telegramOutbox].reverse().find((x) => /kodi: \d{6}\b/.test(x.text))?.text.match(/kodi: (\d{6})\b/);
  if (!m) throw new Error('Telegramda kod topilmadi');
  return m[1]!;
};

/** To'liq Telegram oqimi: ro'yxat -> Start -> kod -> tokenlar */
async function tgSignup(chatId = 777) {
  const reg = await tgRegister();
  expect(reg.status).toBe(202);
  await pressStart(tokenOf(reg.body.telegramLink), { chatId });
  const res = await verify(lastTelegramCode(), 'ali_tg');
  expect(res.status).toBe(200);
  return res;
}

beforeEach(() => {
  fake.__reset();
  outbox.length = 0;
  telegramOutbox.length = 0;
});

describe('POST /auth/register: email (1-qadam)', () => {
  it('hisob yaratadi, emailga kod yuboradi, lekin token va cookie BERMAYDI', async () => {
    const res = await register();
    expect(res.status).toBe(202);
    expect(res.body).toEqual({ codeRequired: true, identifier: creds.email, channel: 'EMAIL', codeLength: 6 });
    expect(res.body.accessToken).toBeUndefined();
    expect(cookieOf(res)).toBeUndefined();

    expect(outbox).toHaveLength(1);
    expect(outbox[0]!.to).toBe(creds.email);
    expect(fake.__db.users[0]!.verifiedAt).toBeNull(); // hali tasdiqlanmagan
    expect(fake.__db.users[0]!.passwordHash).not.toBe(creds.password); // hashlangan
  });

  it('kodning o\'zi DB\'da saqlanmaydi, faqat hash', async () => {
    await register();
    const code = lastEmailCode();
    const rec = fake.__db.codes[0]!;
    expect(rec.codeHash).not.toContain(code);
    expect(rec.codeHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('tasdiqlangan email takrorlansa 409 beradi', async () => {
    await signup();
    const res = await register({ username: 'boshqa_nom' });
    expect(res.status).toBe(409);
    expect(res.body.error.details).toEqual({ field: 'email' });
  });

  it('ko\'rinadigan ism takrorlanishi mumkin: bir xil ism bilan boshqa email ro\'yxatdan o\'tadi', async () => {
    await signup();
    const res = await register({ email: 'boshqa@example.com' }); // username o'sha: ali_dev
    expect(res.status).toBe(202);
    expect(fake.__db.users.filter((u) => u.username === creds.username)).toHaveLength(2);
  });

  it('ism harflar, bo\'shliq va apostrofni qabul qiladi, lekin HTML belgilarini rad etadi', async () => {
    expect((await register({ username: 'Olimjon Otabekovich' })).status).toBe(202);
    expect((await register({ email: 'b@example.com', username: 'G\'ulom' })).status).toBe(202);
    expect((await register({ email: 'c@example.com', username: '<script>x</script>' })).status).toBe(400);
  });

  it('tasdiqlanmagan email qayta ro\'yxatdan o\'tishi mumkin (identifikatorni "egallab qo\'yish" mumkin emas)', async () => {
    await register(); // tasdiqlanmadi
    const again = await register({ username: 'yangi_nom', password: 'Boshqa1234' });
    expect(again.status).toBe(202);
    expect(fake.__db.users).toHaveLength(1);
    expect(fake.__db.users[0]!.username).toBe('yangi_nom');
  });

  it('zaif parol va noto\'g\'ri email uchun 400 va maydon xatolarini qaytaradi', async () => {
    const res = await register({ password: 'qisqa', email: 'email-emas' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(Object.keys(res.body.error.details)).toEqual(expect.arrayContaining(['password', 'email']));
    expect(outbox).toHaveLength(0);
  });

  it('email ham, telegram ham kiritilsa yoki ikkalasi ham bo\'lmasa 400', async () => {
    expect((await register({ telegram: 'ali_tg' })).status).toBe(400);
    expect((await register({ email: undefined })).status).toBe(400);
  });

  it('o\'zini ADMIN qilib ro\'yxatdan o\'tishga ruxsat bermaydi (mass assignment)', async () => {
    const res = await signup({ role: 'ADMIN' });
    expect(res.body.user.role).toBe('USER');
  });

  it('xat yuborib bo\'lmasa 502 DELIVERY_FAILED beradi', async () => {
    const mailer = await import('../infra/mailer');
    const spy = vi.spyOn(mailer, 'sendMail').mockRejectedValueOnce(new Error('smtp down'));
    const res = await register();
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('DELIVERY_FAILED');
    spy.mockRestore();
  });
});

describe('POST /auth/verify (2-qadam)', () => {
  it('to\'g\'ri kod hisobni tasdiqlaydi, access token beradi va httpOnly refresh cookie o\'rnatadi', async () => {
    await register();
    const res = await verify(lastEmailCode());
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ email: creds.email, username: creds.username, role: 'USER' });
    expect(res.body.user.passwordHash).toBeUndefined(); // hash hech qachon qaytmaydi
    expect(cookieOf(res)).toMatch(/la_rt=.+HttpOnly/i);
    expect(fake.__db.users[0]!.verifiedAt).toBeInstanceOf(Date);
  });

  it('noto\'g\'ri kod 401 INVALID_CODE beradi va urinishni hisoblaydi', async () => {
    await register();
    const right = lastEmailCode();
    const wrong = right === '000000' ? '111111' : '000000';
    const res = await verify(wrong);
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CODE');
    expect(fake.__db.codes[0]!.attempts).toBe(1);
  });

  it('5 ta noto\'g\'ri urinishdan keyin to\'g\'ri kod ham ishlamaydi (brute-force himoyasi)', async () => {
    await register();
    const right = lastEmailCode();
    const wrong = right === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect((await verify(wrong)).status).toBe(401);
    expect((await verify(right)).status).toBe(401);
  });

  it('muddati tugagan kod ishlamaydi', async () => {
    await register();
    fake.__db.codes[0]!.expiresAt = new Date(Date.now() - 1000);
    expect((await verify(lastEmailCode())).status).toBe(401);
  });

  it('kod faqat bir marta ishlaydi', async () => {
    await register();
    const code = lastEmailCode();
    expect((await verify(code)).status).toBe(200);
    expect((await verify(code)).status).toBe(401);
  });

  it('mavjud bo\'lmagan identifikator uchun ham xuddi shu xato (ro\'yxat oshkor bo\'lmaydi)', async () => {
    await register();
    const res = await verify(lastEmailCode(), 'yoq@example.com');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CODE');
  });

  it('boshqa foydalanuvchining kodi bilan kirib bo\'lmaydi', async () => {
    await signup(); // ali
    await register({ email: 'vali@example.com', username: 'vali_dev' });
    const valiCode = lastEmailCode();
    const res = await verify(valiCode, creds.email); // Vali kodini Ali identifikatori bilan ishlatish
    expect(res.status).toBe(401);
  });

  it('format noto\'g\'ri kod (harf, 5 xona) 400 beradi', async () => {
    expect((await verify('12345')).status).toBe(400);
    expect((await verify('abcdef')).status).toBe(400);
  });

  it('bloklangan foydalanuvchi kod bilan ham kira olmaydi', async () => {
    await register();
    fake.__db.users[0]!.isBlocked = true;
    const res = await verify(lastEmailCode());
    expect(res.status).toBe(403);
  });
});

describe('POST /auth/login (tasdiqlangan hisob: faqat parol)', () => {
  beforeEach(async () => {
    await signup();
    expireCooldown();
    outbox.length = 0;
  });

  it('to\'g\'ri parol bilan darhol token va cookie beradi, KOD YUBORMAYDI', async () => {
    const res = await login({ identifier: 'ALI@Example.com' }); // email katta-kichik harfga befarq
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ email: creds.email, role: 'USER' });
    expect(res.body.refreshToken).toBeUndefined(); // refresh faqat cookie'da
    expect(res.body.codeRequired).toBeUndefined();
    expect(cookieOf(res)).toMatch(/la_rt=.+HttpOnly/i);
    expect(outbox).toHaveLength(0);
  });

  it('noto\'g\'ri parol yoki yo\'q email uchun bir xil xabar beradi va KOD YUBORMAYDI', async () => {
    const wrongPass = await login({ password: 'Xato12345' });
    const noUser = await login({ identifier: 'yoq@example.com', password: 'Xato12345' });
    expect(wrongPass.status).toBe(401);
    expect(noUser.status).toBe(401);
    expect(wrongPass.body).toEqual(noUser.body);
    expect(outbox).toHaveLength(0);
  });

  it('bloklangan foydalanuvchiga 403 beradi va kod yubormaydi', async () => {
    fake.__db.users[0]!.isBlocked = true;
    const res = await login();
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_BLOCKED');
    expect(outbox).toHaveLength(0);
  });

});

describe('POST /auth/login (hali tasdiqlanmagan hisob: kod so\'raladi)', () => {
  beforeEach(async () => {
    await register(); // kod kiritilmagan
    expireCooldown();
    outbox.length = 0;
  });

  it('SECURITY: parol to\'g\'ri bo\'lsa ham token BERMAYDI, emailga kod yuboradi', async () => {
    const res = await login();
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ codeRequired: true, identifier: creds.email, channel: 'EMAIL', codeLength: 6 });
    expect(cookieOf(res)).toBeUndefined();
    expect(outbox).toHaveLength(1);
  });

  it('kod kiritilgach hisob tasdiqlanadi va keyingi kirishda kod so\'ralmaydi', async () => {
    await login();
    expect((await verify(lastEmailCode())).status).toBe(200);
    outbox.length = 0;
    const res = await login();
    expect(res.body.accessToken).toBeTruthy();
    expect(outbox).toHaveLength(0);
  });

  it('1 daqiqa ichida qayta login qilinsa spam yubormaydi, avvalgi kod amal qiladi', async () => {
    await login();
    const code = lastEmailCode();
    await login(); // sahifa yangilandi
    expect(outbox).toHaveLength(1);
    expect((await verify(code)).status).toBe(200);
  });

  it('yangi kod so\'ralganda eskisi bekor bo\'ladi', async () => {
    await login();
    const oldCode = lastEmailCode();
    expireCooldown();
    await login();
    const newCode = lastEmailCode();
    expect(newCode).not.toBe(oldCode);
    expect((await verify(oldCode)).status).toBe(401);
    expect((await verify(newCode)).status).toBe(200);
  });
});

describe('POST /auth/resend', () => {
  it('cooldowndan keyin yangi kod yuboradi, eskisi yaroqsiz bo\'ladi', async () => {
    await register();
    const first = lastEmailCode();
    expireCooldown();
    const res = await request(app).post(`${api}/auth/resend`).send({ identifier: creds.email });
    expect(res.status).toBe(204);
    expect(outbox).toHaveLength(2);
    expect((await verify(first)).status).toBe(401);
    expect((await verify(lastEmailCode())).status).toBe(200);
  });

  it('cooldown ichida yangi xat yubormaydi', async () => {
    await register();
    await request(app).post(`${api}/auth/resend`).send({ identifier: creds.email });
    expect(outbox).toHaveLength(1);
  });

  it('mavjud bo\'lmagan identifikator uchun ham 204 qaytaradi va hech narsa yubormaydi', async () => {
    const res = await request(app).post(`${api}/auth/resend`).send({ identifier: 'yoq@example.com' });
    expect(res.status).toBe(204);
    expect(outbox).toHaveLength(0);
  });
});

describe('Telegram orqali ro\'yxatdan o\'tish va kirish', () => {
  it('ro\'yxatdan o\'tishda botga ulash havolasini qaytaradi, kod hali yuborilmaydi', async () => {
    const res = await tgRegister();
    expect(res.status).toBe(202);
    expect(res.body).toMatchObject({ codeRequired: true, identifier: 'ali_tg', channel: 'TELEGRAM', codeLength: 6 });
    expect(res.body.telegramLink).toMatch(/^https:\/\/t\.me\/LearnArenaTestBot\?start=[\w-]{32}$/);
    expect(res.body.accessToken).toBeUndefined();
    expect(telegramOutbox).toHaveLength(0); // chat ID hali yo'q, yuborib bo'lmaydi
    expect(outbox).toHaveLength(0);
    expect(fake.__db.users[0]).toMatchObject({ telegramUsername: 'ali_tg', email: null, telegramId: null });
  });

  it('"start" bosilganda bot hisobni ulaydi va 6 xonali kodni Telegramga yuboradi', async () => {
    const reg = await tgRegister();
    await pressStart(tokenOf(reg.body.telegramLink), { chatId: 555 });

    expect(fake.__db.users[0]!.telegramId).toBe('555');
    const codeMsg = telegramOutbox.find((m) => /kodi: \d{6}\b/.test(m.text))!;
    expect(codeMsg.chatId).toBe('555');
    expect(fake.__db.codes[0]).toMatchObject({ channel: 'TELEGRAM' });
  });

  it('kod bilan tasdiqlash tokenlar beradi (username "@" va katta harf bilan ham ishlaydi)', async () => {
    const reg = await tgRegister();
    await pressStart(tokenOf(reg.body.telegramLink));
    const res = await verify(lastTelegramCode(), '@ALI_TG');
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ telegramUsername: 'ali_tg', email: null });
    expect(cookieOf(res)).toMatch(/la_rt=.+HttpOnly/i);
    expect(fake.__db.users[0]!.verifiedAt).toBeInstanceOf(Date);
  });

  it('SECURITY: boshqa odam (boshqa username) havolani ochsa hisobga ULANMAYDI va kod yuborilmaydi', async () => {
    const reg = await tgRegister(); // @ali_tg uchun
    await pressStart(tokenOf(reg.body.telegramLink), { username: 'hujumchi_tg', chatId: 999 });

    expect(fake.__db.users[0]!.telegramId).toBeNull();
    expect(fake.__db.codes).toHaveLength(0);
    expect(telegramOutbox.at(-1)!.text).toContain('uchun yaratilgan');
  });

  it('SECURITY: Telegram username\'i yo\'q akkaunt hisobga ulana olmaydi', async () => {
    const reg = await tgRegister();
    await pressStart(tokenOf(reg.body.telegramLink), { username: null });
    expect(fake.__db.users[0]!.telegramId).toBeNull();
  });

  it('havola faqat bir marta ishlaydi', async () => {
    const reg = await tgRegister();
    const token = tokenOf(reg.body.telegramLink);
    await pressStart(token);
    const codesBefore = fake.__db.codes.length;
    await pressStart(token);
    expect(fake.__db.codes).toHaveLength(codesBefore);
    expect(telegramOutbox.at(-1)!.text).toContain('eskirgan');
  });

  it('muddati o\'tgan havola ishlamaydi', async () => {
    const reg = await tgRegister();
    fake.__db.telegramLinks[0]!.expiresAt = new Date(Date.now() - 1000);
    await pressStart(tokenOf(reg.body.telegramLink));
    expect(fake.__db.users[0]!.telegramId).toBeNull();
  });

  it('noma\'lum token va guruh chatidagi xabarlar e\'tiborsiz qoldiriladi', async () => {
    await pressStart('yoq-token-yoq-token-yoq-token-12');
    expect(fake.__db.users).toHaveLength(0);
    await tgRegister();
    await pressStart('x', { type: 'group' });
    expect(telegramOutbox).toHaveLength(1); // faqat "eskirgan" javobi
  });

  it('bitta Telegram akkaunt ikkita hisobga ulana olmaydi', async () => {
    await tgSignup(777);
    // Ikkinchi hisob boshqa username bilan, lekin o'sha chat (777) dan Start bosiladi
    const reg2 = await tgRegister({ telegram: 'vali_tg', username: 'vali_dev' });
    await pressStart(tokenOf(reg2.body.telegramLink), { username: 'vali_tg', chatId: 777 });
    expect(fake.__db.users[1]!.telegramId).toBeNull();
    expect(telegramOutbox.at(-1)!.text).toContain('boshqa LearnArena hisobiga');
  });

  it('Telegram kodi uchun ham 5 ta urinish bor', async () => {
    const reg = await tgRegister();
    await pressStart(tokenOf(reg.body.telegramLink));
    const right = lastTelegramCode();
    const wrong = right === '000000' ? '111111' : '000000';
    for (let i = 0; i < 5; i++) expect((await verify(wrong, 'ali_tg')).status).toBe(401);
    expect((await verify(right, 'ali_tg')).status).toBe(401); // to'g'ri kod ham endi yaroqsiz
  });

  it('tasdiqlangan Telegram hisobiga username va parol bilan kiriladi, kod yuborilmaydi', async () => {
    await tgSignup(777);
    expireCooldown();
    telegramOutbox.length = 0;

    const bad = await login({ identifier: '@ali_tg', password: 'Xato12345' });
    expect(bad.status).toBe(401);

    const res = await login({ identifier: '@ali_tg' });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.user).toMatchObject({ telegramUsername: 'ali_tg' });
    expect(cookieOf(res)).toMatch(/la_rt=.+HttpOnly/i);
    expect(telegramOutbox).toHaveLength(0);
  });

  it('botga ulangan, lekin kodni hali kiritmagan hisob: login kodni Telegramga yuboradi', async () => {
    const reg = await tgRegister();
    await pressStart(tokenOf(reg.body.telegramLink), { chatId: 777 });
    expireCooldown();
    telegramOutbox.length = 0;

    const res = await login({ identifier: 'ali_tg' });
    expect(res.body).toEqual({ codeRequired: true, identifier: 'ali_tg', channel: 'TELEGRAM', codeLength: 6 });
    expect(cookieOf(res)).toBeUndefined();
    expect(telegramOutbox[0]!.chatId).toBe('777');
    expect((await verify(lastTelegramCode(), 'ali_tg')).status).toBe(200);
  });

  it('botga hali ulanmagan hisob parol to\'g\'ri bo\'lsa yangi havola oladi, eskisi bekor bo\'ladi', async () => {
    const reg = await tgRegister();
    const res = await login({ identifier: 'ali_tg' });
    expect(res.status).toBe(200);
    expect(res.body.telegramLink).toBeTruthy();
    expect(res.body.telegramLink).not.toBe(reg.body.telegramLink);

    await pressStart(tokenOf(reg.body.telegramLink)); // eski havola
    expect(fake.__db.users[0]!.telegramId).toBeNull();
    await pressStart(tokenOf(res.body.telegramLink)); // yangi havola
    expect(fake.__db.users[0]!.telegramId).toBe('777');
  });

  it('tasdiqlangan Telegram username takrorlansa 409 beradi', async () => {
    await tgSignup();
    const res = await tgRegister({ username: 'boshqa_nom' });
    expect(res.status).toBe(409);
  });

  it('noto\'g\'ri Telegram username (qisqa) uchun 400', async () => {
    const res = await tgRegister({ telegram: '@ab' });
    expect(res.status).toBe(400);
  });

  it('ulanmagan hisob uchun "qayta yuborish" 204 qaytaradi, lekin hech narsa yubormaydi', async () => {
    await tgRegister();
    const res = await request(app).post(`${api}/auth/resend`).send({ identifier: 'ali_tg' });
    expect(res.status).toBe(204);
    expect(telegramOutbox).toHaveLength(0);
  });

  it('Telegramga yuborib bo\'lmasa (bot bloklangan) 502 DELIVERY_FAILED', async () => {
    const reg = await tgRegister();
    await pressStart(tokenOf(reg.body.telegramLink), { chatId: 777 }); // ulangan, hali tasdiqlanmagan
    expireCooldown();
    const tgMod = await import('../infra/telegram');
    const spy = vi.spyOn(tgMod, 'sendTelegramMessage').mockRejectedValueOnce(new Error('403 bot was blocked'));
    const res = await login({ identifier: 'ali_tg' });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('DELIVERY_FAILED');
    spy.mockRestore();
  });
});

describe('@handle (noyob, ism asosida avtomatik)', () => {
  it('baseHandle: lotinga o\'tkazadi, apostrofni olib tashlaydi, bo\'sh qolsa "user" beradi', () => {
    expect(baseHandle('Olimjon Otabekovich')).toBe('olimjon_otabeko'); // 15 belgigacha qisqartiriladi
    expect(baseHandle('G\'ulom')).toBe('gulom');
    expect(baseHandle('Oʻtkir')).toBe('otkir');
    expect(baseHandle('José  Álvarez!!')).toBe('jose_alvarez');
    expect(baseHandle('Жасур')).toBe('user'); // kirill: lotin belgi qolmaydi
    expect(baseHandle('ab')).toBe('user'); // 3 belgidan qisqa
    expect(baseHandle('A'.repeat(40))).toHaveLength(15);
  });

  it('ro\'yxatdan o\'tganda ism asosida handle beriladi va javobda qaytadi', async () => {
    const res = await signup({ username: 'Olimjon' });
    expect(res.body.user).toMatchObject({ username: 'Olimjon', handle: 'olimjon' });
  });

  it('bir xil ismli ikkinchi foydalanuvchi tasodifiy sonli noyob handle oladi', async () => {
    await signup({ username: 'Olimjon' });
    await signup({ email: 'boshqa@example.com', username: 'Olimjon' });
    const [a, b] = fake.__db.users.map((u) => u.handle);
    expect(a).toBe('olimjon');
    expect(b).toMatch(/^olimjon_\d{4}$/);
  });

  it('handle band bo\'lganda qayta urinadi: tasodifiy sonlar ham band bo\'lsa keyingisini sinaydi', async () => {
    await signup({ username: 'Olimjon' }); // @olimjon
    fake.__db.users.push(
      { id: 'x1', handle: 'olimjon_1000', email: 'x1@e.com' },
      { id: 'x2', handle: 'olimjon_1001', email: 'x2@e.com' },
    );
    // Tasodifiy sonlar ketma-ket: 1000 (band), 1001 (band), 2000 (bo'sh)
    // randomInt'ning ortiqcha yuklamalari (callback varianti) tur xulosasini buzadi, shuning uchun oddiy mock turiga o'tkazamiz
    const spy = vi.spyOn(crypto, 'randomInt') as unknown as ReturnType<typeof vi.fn>;
    spy.mockReturnValueOnce(1000).mockReturnValueOnce(1001).mockReturnValueOnce(2000);
    const reg = await register({ email: 'yangi@example.com', username: 'Olimjon' });
    spy.mockRestore();
    expect(reg.status).toBe(202);
    expect(fake.__db.users.find((u) => u.email === 'yangi@example.com')!.handle).toBe('olimjon_2000');
  });

  it('handle\'ni o\'zgartirish mumkin (kichik harfga o\'tkaziladi), band bo\'lsa 409', async () => {
    const a = await signup({ username: 'Olimjon' });
    await signup({ email: 'boshqa@example.com', username: 'Vali' }); // @vali
    const auth = { Authorization: `Bearer ${a.body.accessToken}` };

    const ok = await request(app).patch(`${api}/me`).set(auth).send({ handle: 'Yangi_Handle' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.handle).toBe('yangi_handle');

    const taken = await request(app).patch(`${api}/me`).set(auth).send({ handle: 'vali' });
    expect(taken.status).toBe(409);
    expect(taken.body.error.details).toEqual({ field: 'handle' });

    expect((await request(app).patch(`${api}/me`).set(auth).send({ handle: 'a b' })).status).toBe(400);
    expect((await request(app).patch(`${api}/me`).set(auth).send({ handle: 'ab' })).status).toBe(400);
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
    const { body } = await signup();
    const auth = { Authorization: `Bearer ${body.accessToken}` };
    const me = await request(app).get(`${api}/me`).set(auth);
    expect(me.body.user.email).toBe(creds.email);

    const upd = await request(app).patch(`${api}/me`).set(auth).send({ username: 'yangi_nom', locale: 'en' });
    expect(upd.status).toBe(200);
    expect(upd.body.user).toMatchObject({ username: 'yangi_nom', locale: 'en' });
  });

  it('PATCH orqali rolni o\'zgartirib bo\'lmaydi', async () => {
    const { body } = await signup();
    const res = await request(app)
      .patch(`${api}/me`)
      .set('Authorization', `Bearer ${body.accessToken}`)
      .send({ role: 'ADMIN' }); // sxemada yo'q va bo'sh o'zgarish sifatida rad etiladi
    expect(res.status).toBe(400);
    expect(fake.__db.users[0]!.role).toBe('USER');
  });

  it('token hali yaroqli bo\'lsa ham bloklangan foydalanuvchi darhol rad etiladi', async () => {
    const { body } = await signup();
    fake.__db.users[0]!.isBlocked = true;
    const res = await request(app).get(`${api}/me`).set('Authorization', `Bearer ${body.accessToken}`);
    expect(res.status).toBe(403);
  });
});

describe('POST /auth/refresh (rotation)', () => {
  it('yangi access token va yangi refresh cookie beradi, eskisini bekor qiladi', async () => {
    const reg = await signup();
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
    const reg = await signup();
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
    const reg = await signup();
    const first = cookieOf(reg)!;
    const rotated = await request(app).post(`${api}/auth/refresh`).set('Cookie', first);
    const newer = cookieOf(rotated)!;

    const dup = await request(app).post(`${api}/auth/refresh`).set('Cookie', first); // parallel tab
    expect(dup.status).toBe(401);

    const ok = await request(app).post(`${api}/auth/refresh`).set('Cookie', newer);
    expect(ok.status).toBe(200);
  });

  it('bloklangan foydalanuvchi refresh qila olmaydi', async () => {
    const reg = await signup();
    fake.__db.users[0]!.isBlocked = true;
    const res = await request(app).post(`${api}/auth/refresh`).set('Cookie', cookieOf(reg)!);
    expect(res.status).toBe(401);
  });

  it('ruxsat etilmagan Origin dan kelgan refresh so\'rovini rad etadi (CSRF)', async () => {
    const reg = await signup();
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
    const reg = await signup();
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

    const { body } = await signup();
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

