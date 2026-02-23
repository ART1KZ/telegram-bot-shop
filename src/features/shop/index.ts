import { Composer } from 'grammy';

import type { MyContext } from '../../context.js';
import { shopHandlers } from './handlers.js';

export const createShopFeature = (): Composer<MyContext> => {
  const composer = new Composer<MyContext>();

  composer.hears('🍪Купить', async (ctx) => shopHandlers.showCategories(ctx));
  composer.callbackQuery('shop:back-categories', async (ctx) =>
    shopHandlers.showCategoriesFromCallback(ctx),
  );
  composer.callbackQuery('shop:to-menu', async (ctx) => shopHandlers.toMenu(ctx));
  composer.callbackQuery(/^shop:category:\d+$/, async (ctx) => shopHandlers.showProducts(ctx));
  composer.callbackQuery(/^shop:product:\d+$/, async (ctx) => shopHandlers.showProductCard(ctx));
  composer.callbackQuery(/^shop:qty:(inc|dec|none):\d+:\d+$/, async (ctx) =>
    shopHandlers.showProductCard(ctx),
  );
  composer.callbackQuery(/^shop:buy-confirm:\d+(?::\d+)?$/, async (ctx) =>
    shopHandlers.buyProduct(ctx),
  );
  composer.callbackQuery(/^shop:buy:\d+$/, async (ctx) => shopHandlers.buyProduct(ctx));

  return composer;
};
