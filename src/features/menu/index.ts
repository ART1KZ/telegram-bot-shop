import { Router } from '@grammyjs/router';
import { Composer } from 'grammy';

import type { MyContext } from '../../context.js';
import { menuHandlers } from './handlers.js';

export const createMenuFeature = (): Composer<MyContext> => {
  const composer = new Composer<MyContext>();

  const router = new Router<MyContext>((ctx) => ctx.msg?.text);
  router.route('💡Информация', async (ctx) => menuHandlers.showInfo(ctx));
  router.route('✨Прислать свою находку✨', async (ctx) => menuHandlers.showFindSubmission(ctx));
  router.route('📜Правила', async (ctx) => menuHandlers.showRules(ctx));

  composer.command('menu', async (ctx) => menuHandlers.showMenu(ctx));
  composer.use(router);

  return composer;
};
