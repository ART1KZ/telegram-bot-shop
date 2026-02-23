import { conversations, createConversation } from '@grammyjs/conversations';
import { Bot, session } from 'grammy';

import { config } from './config.js';
import { createInitialSessionData, type MyContext } from './context.js';
import { ensureUserMiddleware, requireOnboardingMiddleware } from './common/middlewares/index.js';
import { createOnboardingFeature } from './features/onboarding/index.js';
import { createMenuFeature } from './features/menu/index.js';
import { createShopFeature } from './features/shop/index.js';
import { createProfileFeature } from './features/profile/index.js';
import { createAdminFeature } from './features/admin/index.js';
import {
  createCryptoInvoiceConversation,
  redeemPromoConversation,
} from './features/profile/conversations.js';
import {
  addAdminConversation,
  approveSbpTopupConversation,
  createProductConversation,
  createPromoConversation,
  editLotConversation,
  editProductConversation,
  findOrderConversation,
  manualTopupConversation,
  uploadStockConversation,
} from './features/admin/conversations.js';

export const createBot = (): Bot<MyContext> => {
  const bot = new Bot<MyContext>(config.BOT_TOKEN);

  bot.use(
    session({
      initial: createInitialSessionData,
    }),
  );

  bot.use(conversations());

  bot.use(createConversation(createCryptoInvoiceConversation, 'profile-create-crypto-invoice'));
  bot.use(createConversation(redeemPromoConversation, 'profile-redeem-promo'));
  bot.use(createConversation(createProductConversation, 'admin-create-product'));
  bot.use(createConversation(editProductConversation, 'admin-edit-product'));
  bot.use(createConversation(uploadStockConversation, 'admin-upload-stock'));
  bot.use(createConversation(editLotConversation, 'admin-edit-lot'));
  bot.use(createConversation(createPromoConversation, 'admin-create-promo'));
  bot.use(createConversation(addAdminConversation, 'admin-add-admin'));
  bot.use(createConversation(manualTopupConversation, 'admin-manual-topup'));
  bot.use(createConversation(findOrderConversation, 'admin-find-order'));
  bot.use(createConversation(approveSbpTopupConversation, 'admin-approve-sbp-topup'));

  bot.use(ensureUserMiddleware);
  bot.use(createOnboardingFeature());
  bot.use(createAdminFeature());
  bot.use(requireOnboardingMiddleware);

  bot.use(createMenuFeature());
  bot.use(createShopFeature());
  bot.use(createProfileFeature());

  return bot;
};
