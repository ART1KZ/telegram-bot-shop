import type { MyContext } from '../../context.js';
import { buildMainMenuKeyboard } from '../../common/keyboards/main-menu.keyboard.js';
import { FIND_SUBMISSION_TEXT, INFO_TEXT, RULES_TEXT } from '../../common/texts.js';
import { buildInfoKeyboard } from './keyboards.js';
import { menuService } from './service.js';

export const menuHandlers = {
  async showMenu(ctx: MyContext): Promise<void> {
    await ctx.reply(menuService.getWelcomeText());
    await ctx.reply('Выберите действие из меню ниже.', {
      reply_markup: buildMainMenuKeyboard(),
    });
  },

  async showInfo(ctx: MyContext): Promise<void> {
    await ctx.reply(INFO_TEXT, { reply_markup: buildInfoKeyboard() });
  },

  async showRules(ctx: MyContext): Promise<void> {
    await ctx.reply(RULES_TEXT);
  },

  async showFindSubmission(ctx: MyContext): Promise<void> {
    await ctx.reply(FIND_SUBMISSION_TEXT);
  },
};
