import type { MiddlewareFn } from 'grammy';

import { config } from '../../config.js';
import type { MyContext } from '../../context.js';
import { prisma } from '../../db/prisma.js';
import { buildSubscribeKeyboard } from '../../features/onboarding/keyboards.js';
import { onboardingService } from '../../features/onboarding/service.js';

const shouldSkip = (ctx: MyContext): boolean => {
  const messageText = ctx.msg?.text;
  if (messageText?.startsWith('/start') === true) {
    return true;
  }

  if (messageText?.startsWith('/admin') === true) {
    return true;
  }

  const callbackData = ctx.callbackQuery?.data;
  if (callbackData?.startsWith('admin:') === true) {
    return true;
  }

  return callbackData?.startsWith('onb:') === true;
};

export const requireOnboardingMiddleware: MiddlewareFn<MyContext> = async (ctx, next) => {
  if (!ctx.from) {
    await next();
    return;
  }

  if (ctx.from.id === config.ADMIN_TELEGRAM_ID || shouldSkip(ctx)) {
    await next();
    return;
  }

  const user = await prisma.user.findUnique({
    where: { id: BigInt(ctx.from.id) },
    select: { hasAcceptedRules: true },
  });

  if (!user?.hasAcceptedRules) {
    await ctx.reply('Сначала пройдите onboarding через /start.');
    return;
  }

  const subscription = await onboardingService.checkSubscription(ctx, ctx.from.id);
  if (subscription.status === 'CHECK_UNAVAILABLE') {
    console.error('[onboarding] subscription check unavailable:', subscription.reason);
    await ctx.reply(
      'Не удалось проверить подписку. Убедитесь, что бот администратор канала, и повторите /start.',
      {
        reply_markup: buildSubscribeKeyboard(),
      },
    );
    return;
  }

  if (subscription.status === 'NOT_SUBSCRIBED') {
    await ctx.reply(
      'Для использования бота требуется активная подписка на канал. Подпишитесь и нажмите "Проверить".',
      { reply_markup: buildSubscribeKeyboard() },
    );
    return;
  }

  await next();
};
