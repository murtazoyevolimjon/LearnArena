import http from 'node:http';
import { createApp } from './app';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './infra/prisma';
import { redis } from './infra/redis';

// Socket.io shu http.Server'ga 4-bosqichda ulanadi.
const server = http.createServer(createApp());
server.listen(env.PORT, () => logger.info(`API http://localhost:${env.PORT} da ishlamoqda (docs: /docs)`));

async function shutdown(signal: string) {
  logger.info(`${signal} qabul qilindi, to'xtatilmoqda`);
  server.close(async () => {
    await prisma.$disconnect();
    redis?.disconnect();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref(); // osilib qolsa majburan
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
