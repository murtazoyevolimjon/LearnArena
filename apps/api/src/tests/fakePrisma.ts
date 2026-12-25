/**
 * Testlar uchun xotiradagi Prisma o'rnini bosuvchi: faqat auth testlariga kerak bo'lgan
 * metodlar. Bu haqiqiy DB'ni almashtirmaydi, faqat servis mantiqini (rotation, kodlar, Telegram
 * ulash, bloklash, rollar) DB'siz tekshirishga imkon beradi.
 */
type Row = Record<string, any>;

export function createFakePrisma() {
  const db = {
    users: [] as Row[],
    refreshTokens: [] as Row[],
    codes: [] as Row[],
    telegramLinks: [] as Row[],
  };
  let seq = 0;
  const id = () => `id_${++seq}`;

  const uniqueError = (field: string) => Object.assign(new Error('Unique constraint'), { code: 'P2002', meta: { target: [field] } });

  const matches = (row: Row, where: Row) =>
    Object.entries(where).every(([k, v]) => (v === null ? row[k] == null : row[k] === v));

  // Prisma'dagi `{ increment: n }` yangilash sintaksisini qo'llab-quvvatlaymiz
  const applyUpdate = (row: Row, data: Row) => {
    for (const [k, v] of Object.entries(data)) {
      if (v && typeof v === 'object' && !(v instanceof Date) && 'increment' in v) row[k] = (row[k] ?? 0) + v.increment;
      else row[k] = v;
    }
  };

  // Postgres'da unique ustunlarda bir nechta NULL ruxsat etiladi, shuning uchun null/undefined e'tiborga olinmaydi
  const assertUnique = (data: Row, selfId?: string) => {
    for (const field of ['email', 'telegramUsername', 'telegramId', 'handle']) {
      const v = data[field];
      if (v != null && db.users.some((u) => u[field] === v && u.id !== selfId)) throw uniqueError(field);
    }
  };

  const newestFirst = (rows: Row[]) => rows.sort((a, b) => b.createdAt - a.createdAt || b._seq - a._seq);

  return {
    __db: db,
    __reset() {
      Object.values(db).forEach((t) => (t.length = 0));
    },
    user: {
      async create({ data }: { data: Row }) {
        assertUnique(data);
        const row = {
          id: id(),
          role: 'USER',
          isBlocked: false,
          locale: 'uz',
          email: null,
          telegramUsername: null,
          telegramId: null,
          verifiedAt: null,
          createdAt: new Date(),
          ...data,
        };
        db.users.push(row);
        return row;
      },
      async findUnique({ where }: { where: Row }) {
        return db.users.find((u) => matches(u, where)) ?? null;
      },
      async update({ where, data }: { where: Row; data: Row }) {
        const row = db.users.find((u) => matches(u, where));
        if (!row) throw new Error('not found');
        assertUnique(data, row.id);
        applyUpdate(row, data);
        return row;
      },
    },
    refreshToken: {
      async create({ data }: { data: Row }) {
        const row = { id: id(), revokedAt: null, createdAt: new Date(), ...data };
        db.refreshTokens.push(row);
        return row;
      },
      async findUnique({ where }: { where: Row }) {
        return db.refreshTokens.find((t) => matches(t, where)) ?? null;
      },
      async updateMany({ where, data }: { where: Row; data: Row }) {
        const rows = db.refreshTokens.filter((t) => matches(t, where));
        rows.forEach((r) => applyUpdate(r, data));
        return { count: rows.length };
      },
    },
    verificationCode: {
      async create({ data }: { data: Row }) {
        // _seq: bir millisekundda yaratilgan yozuvlarni tartiblash uchun
        const row = { id: id(), attempts: 0, consumedAt: null, createdAt: new Date(), _seq: seq, ...data };
        db.codes.push(row);
        return row;
      },
      async findFirst({ where, orderBy }: { where: Row; orderBy?: { createdAt: 'desc' } }) {
        const rows = db.codes.filter((c) => matches(c, where));
        if (orderBy?.createdAt === 'desc') newestFirst(rows);
        return rows[0] ?? null;
      },
      async update({ where, data }: { where: Row; data: Row }) {
        const row = db.codes.find((c) => matches(c, where));
        if (!row) throw new Error('not found');
        applyUpdate(row, data);
        return row;
      },
      async updateMany({ where, data }: { where: Row; data: Row }) {
        const rows = db.codes.filter((c) => matches(c, where));
        rows.forEach((r) => applyUpdate(r, data));
        return { count: rows.length };
      },
    },
    telegramLink: {
      async create({ data }: { data: Row }) {
        const row = { id: id(), consumedAt: null, createdAt: new Date(), ...data };
        db.telegramLinks.push(row);
        return row;
      },
      async findUnique({ where }: { where: Row }) {
        return db.telegramLinks.find((l) => matches(l, where)) ?? null;
      },
      async updateMany({ where, data }: { where: Row; data: Row }) {
        const rows = db.telegramLinks.filter((l) => matches(l, where));
        rows.forEach((r) => applyUpdate(r, data));
        return { count: rows.length };
      },
    },
  };
}
