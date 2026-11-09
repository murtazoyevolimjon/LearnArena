import path from 'node:path';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });

const prisma = new PrismaClient();

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? 'admin@learnarena.uz').toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? 'ChangeMe123!';

  // upsert: seed'ni qayta ishga tushirish xavfsiz. Mavjud adminning parolini o'zgartirmaymiz.
  const admin = await prisma.user.upsert({
    where: { email },
    update: { role: 'ADMIN' },
    create: { email, username: 'admin', passwordHash: await bcrypt.hash(password, 12), role: 'ADMIN' },
  });
  console.log(`Admin tayyor: ${admin.email}`);

  // Mavzular va 50 ta o'zbekcha savol (b) bosqichida shu yerga qo'shiladi.
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
