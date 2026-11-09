/**
 * Testlar uchun xotiradagi Prisma o'rnini bosuvchi: faqat auth testlariga kerak bo'lgan
 * metodlar. Bu haqiqiy DB'ni almashtirmaydi, faqat servis mantiqini (rotation, bloklash,
 * rollar) DB'siz tekshirishga imkon beradi.
 */
type Row = Record<string, any>;

export function createFakePrisma() {
  const db = { users: [] as Row[], refreshTokens: [] as Row[] };
  let seq = 0;
  const id = () => `id_${++seq}`;

  const uniqueError = (field: string) => Object.assign(new Error('Unique constraint'), { code: 'P2002', meta: { target: [field] } });

  const matches = (row: Row, where: Row) =>
    Object.entries(where).every(([k, v]) => (v === null ? row[k] == null : row[k] === v));

  const assertUnique = (data: Row, selfId?: string) => {
    for (const field of ['email', 'username']) {
      if (data[field] !== undefined && db.users.some((u) => u[field] === data[field] && u.id !== selfId)) {
        throw uniqueError(field);
      }
    }
  };

  return {
    __db: db,
    __reset() {
      db.users.length = 0;
      db.refreshTokens.length = 0;
    },
    user: {
      async create({ data }: { data: Row }) {
        assertUnique(data);
        const row = { id: id(), role: 'USER', isBlocked: false, locale: 'uz', createdAt: new Date(), ...data };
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
        Object.assign(row, data);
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
        rows.forEach((r) => Object.assign(r, data));
        return { count: rows.length };
      },
    },
  };
}
