import type { MyContext } from '../../context.js';
import { prisma } from '../../db/prisma.js';
import { buildMainMenuKeyboard } from '../../common/keyboards/main-menu.keyboard.js';
import { RULES_TEXT } from '../../common/texts.js';
import { buildAcceptRulesKeyboard, buildSubscribeKeyboard } from './keyboards.js';
import { onboardingService } from './service.js';
import { menuService } from '../menu/service.js';

const RULES_CONFIRM_TEXT =
  'Прежде чем использовать нашего бота, обязательно прочтите правила и нажмите кнопку согласия.';

const promptSubscribe = async (ctx: MyContext): Promise<void> => {
  await ctx.reply(
    'Подпишитесь на канал и нажмите "Проверить", чтобы продолжить использование бота.',
    { reply_markup: buildSubscribeKeyboard() },
  );
};

const promptRulesAccept = async (ctx: MyContext): Promise<void> => {
  await ctx.reply(RULES_TEXT);
  await ctx.reply(RULES_CONFIRM_TEXT, { reply_markup: buildAcceptRulesKeyboard() });
};

const sendWelcomeWithMenu = async (ctx: MyContext): Promise<void> => {
  await ctx.reply(menuService.getWelcomeText());
  await ctx.reply('Выберите действие из меню ниже.', {
    reply_markup: buildMainMenuKeyboard(),
  });
};

export const onboardingHandlers = {
  async start(ctx: MyContext): Promise<void> {
    if (!ctx.from) {
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: BigInt(ctx.from.id) },
      select: { hasAcceptedRules: true },
    });

    if (!user?.hasAcceptedRules) {
      await promptSubscribe(ctx);
      return;
    }

    const subscription = await onboardingService.checkSubscription(ctx, ctx.from.id);
    if (subscription.status === 'CHECK_UNAVAILABLE') {
      console.error('[onboarding] subscription check unavailable:', subscription.reason);
      await ctx.reply(
        'Не могу проверить подписку на канал. Убедитесь, что бот добавлен в канал как администратор, и попробуйте снова.',
      );
      return;
    }

    if (subscription.status === 'NOT_SUBSCRIBED') {
      await promptSubscribe(ctx);
      return;
    }

    await sendWelcomeWithMenu(ctx);
  },

  async checkSubscription(ctx: MyContext): Promise<void> {
    if (!ctx.from) {
      return;
    }

    await ctx.answerCallbackQuery();

    const subscription = await onboardingService.checkSubscription(ctx, ctx.from.id);
    if (subscription.status === 'CHECK_UNAVAILABLE') {
      console.error('[onboarding] subscription check unavailable:', subscription.reason);
      await ctx.reply(
        'Не могу проверить подписку. Убедитесь, что бот администратор канала, и нажмите "Проверить" еще раз.',
        { reply_markup: buildSubscribeKeyboard() },
      );
      return;
    }

    if (subscription.status === 'NOT_SUBSCRIBED') {
      await ctx.reply('Подписка не найдена. Подпишитесь и повторите проверку.', {
        reply_markup: buildSubscribeKeyboard(),
      });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { id: BigInt(ctx.from.id) },
      select: { hasAcceptedRules: true },
    });

    if (!user?.hasAcceptedRules) {
      await promptRulesAccept(ctx);
      return;
    }

    await sendWelcomeWithMenu(ctx);
  },

  async acceptRules(ctx: MyContext): Promise<void> {
    if (!ctx.from) {
      return;
    }

    await ctx.answerCallbackQuery();

    const subscription = await onboardingService.checkSubscription(ctx, ctx.from.id);
    if (subscription.status === 'CHECK_UNAVAILABLE') {
      console.error('[onboarding] subscription check unavailable:', subscription.reason);
      await ctx.reply(
        'Не могу проверить подписку. Убедитесь, что бот добавлен в канал администратором, и повторите попытку.',
      );
      return;
    }

    if (subscription.status === 'NOT_SUBSCRIBED') {
      await promptSubscribe(ctx);
      return;
    }

    await onboardingService.acceptRules(BigInt(ctx.from.id));
    await sendWelcomeWithMenu(ctx);
  },
};
