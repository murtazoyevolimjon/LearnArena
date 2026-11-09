import { Router } from 'express';
import { updateProfileSchema } from '@learnarena/shared';
import { asyncHandler, validateBody } from '../../common/http';
import { notFound } from '../../common/errors';
import { prisma } from '../../infra/prisma';
import { authenticate } from '../auth/middleware';
import { mapUniqueError, toUserDto } from '../auth/service';

export const meRouter = Router();
meRouter.use(authenticate);

meRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: req.auth!.userId } });
    if (!user) throw notFound('Foydalanuvchi topilmadi');
    res.json({ user: toUserDto(user) });
  }),
);

meRouter.patch(
  '/',
  validateBody(updateProfileSchema),
  asyncHandler(async (req, res) => {
    try {
      const user = await prisma.user.update({ where: { id: req.auth!.userId }, data: req.body });
      res.json({ user: toUserDto(user) });
    } catch (err) {
      mapUniqueError(err);
    }
  }),
);
