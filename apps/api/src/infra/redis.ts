import Redis from 'ioredis';
import { env, isTest } from '../config/env';
import { logger } from '../config/logger';

/**
 * Redis klienti. REDIS_URL yo'q (yoki test) bo'lsa null qaytadi,
 * chaqiruvchi xotiradagi muqobilga o'tadi.
 */
export const redis: Redis | null =
  env.REDIS_URL && !isTest
    ? new Redis(env.REDIS_URL, {
        maxRetriesPerRequest: 2, // Redis o'chiq bo'lsa so'rov osilib qolmasin
        enableOfflineQueue: false,
      })
    : null;

redis?.on('error', (err) => logger.warn({ err: err.message }, 'Redis xatosi'));
