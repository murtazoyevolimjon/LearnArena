import path from 'node:path';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';
import { hashQuestion } from '../src/modules/content/rules';
import { questions, topics } from './seed-data';

dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });

const prisma = new PrismaClient();

// Dublikat tekshiruvi ilova bilan bir xil qoidadan foydalanadi (admin import ham shu hashni ishlatadi)
const contentHash = hashQuestion;

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? 'admin@learnarena.uz').toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? 'ChangeMe123!';

  // upsert: seed'ni qayta ishga tushirish xavfsiz. Mavjud adminning parolini o'zgartirmaymiz.
  const admin = await prisma.user.upsert({
    where: { email },
    update: { role: 'ADMIN', verifiedAt: new Date() },
    create: {
      email,
      username: 'Admin',
      handle: 'admin',
      passwordHash: await bcrypt.hash(password, 12),
      role: 'ADMIN',
      verifiedAt: new Date(),
    },
  });
  console.log(`Admin tayyor: ${admin.email}`);

  // Hamma narsa to'plam bilan (batch): har element uchun alohida so'rov yuborilmaydi (N+1 yo'q).
  // Har chaqiruv uzoq bazaga bitta tarmoq sayohati (~100-200 ms), shuning uchun 100 ta so'rov soniyalarni oladi.

  // Mavzular: 1) yo'qlarini bir so'rovda qo'shamiz, 2) hammasini bir so'rovda o'qiymiz,
  // 3) faqat tavsifi o'zgarganlarini yangilaymiz (odatda hech biri).
  await prisma.topic.createMany({ data: topics.map((t) => ({ ...t })), skipDuplicates: true });
  const existingTopics = await prisma.topic.findMany({ where: { slug: { in: topics.map((t) => t.slug) } } });
  const topicIds = new Map(existingTopics.map((t) => [t.slug, t.id]));
  const changed = topics.filter((t) => {
    const row = existingTopics.find((r) => r.slug === t.slug)!;
    return row.name !== t.name || row.description !== t.description || row.icon !== t.icon || row.order !== t.order;
  });
  await Promise.all(
    changed.map((t) =>
      prisma.topic.update({ where: { slug: t.slug }, data: { name: t.name, description: t.description, icon: t.icon, order: t.order } }),
    ),
  );
  console.log(`Mavzular: ${topics.length} (yangilandi: ${changed.length})`);

  // Savollar: mavjud hashlarni BIR so'rovda o'qiymiz, yo'qlarini BIR so'rovda qo'shamiz
  const hashes = questions.map((q) => contentHash(q.q));
  const have = new Set(
    (await prisma.question.findMany({ where: { contentHash: { in: hashes } }, select: { contentHash: true } })).map((r) => r.contentHash),
  );
  const fresh = questions
    .map((q, i) => ({ q, hash: hashes[i]! }))
    .filter(({ hash }) => !have.has(hash))
    .map(({ q, hash }) => ({
      topicId: topicIds.get(q.topic)!,
      type: 'MCQ' as const,
      text: q.q,
      answer: q.a,
      explanation: q.e,
      codeSnippet: q.code ?? null,
      difficulty: q.d,
      lang: 'uz',
      tags: q.tags,
      status: 'PUBLISHED' as const,
      choices: { options: q.o, correctIndex: q.c },
      contentHash: hash,
      createdById: admin.id,
    }));
  if (fresh.length) await prisma.question.createMany({ data: fresh });
  console.log(`Savollar: ${fresh.length} ta yangi qo'shildi (jami ${questions.length} ta seed'da)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
