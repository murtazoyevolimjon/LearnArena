import type { Request } from 'express';
import type { Prisma } from '@prisma/client';
import { logger } from '../../config/logger';
import { prisma } from '../../infra/prisma';

/**
 * Admin amalini audit logga yozadi (kim, nima, qachon, qaysi IP'dan).
 * Yozuv tushmasa admin amali bekor qilinmaydi (u allaqachon bajarilgan), lekin xato logga chiqadi.
 */
export async function audit(req: Request, action: string, entity: string, entityId?: string, meta?: Prisma.InputJsonValue) {
  try {
    await prisma.auditLog.create({
      data: { adminId: req.auth!.userId, action, entity, entityId, meta, ip: req.ip },
    });
  } catch (err) {
    logger.error({ err: (err as Error).message, action, entity, entityId }, 'Audit log yozilmadi');
  }
}
