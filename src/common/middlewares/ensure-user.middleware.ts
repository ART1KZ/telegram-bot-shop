import type { MiddlewareFn } from 'grammy';

import type { MyContext } from '../../context.js';
import { prisma } from '../../db/prisma.js';

export const ensureUserMiddleware: MiddlewareFn<MyContext> = async (ctx, next) => {
  if (ctx.from) {
    const telegramId = BigInt(ctx.from.id);

    await prisma.user.upsert({
      where: { id: telegramId },
      update: { username: ctx.from.username ?? null },
      create: {
        id: telegramId,
        username: ctx.from.username ?? null,
      },
    });
  }

  await next();
};
