import { Composer } from 'grammy';

import type { MyContext } from '../../context.js';
import { profileHandlers } from './handlers.js';

export const createProfileFeature = (): Composer<MyContext> => {
  const composer = new Composer<MyContext>();

  composer.hears('👤Профиль', async (ctx) => profileHandlers.showProfile(ctx));

  composer.callbackQuery('profile:topup', async (ctx) => profileHandlers.showTopupMethods(ctx));
  composer.callbackQuery('profile:topup:crypto', async (ctx) =>
    profileHandlers.startCryptoTopup(ctx),
  );
  composer.callbackQuery('profile:topup:sbp', async (ctx) => profileHandlers.showSbpTopup(ctx));
  composer.callbackQuery('profile:sbp:send-proof', async (ctx) =>
    profileHandlers.requestSbpProof(ctx),
  );
  composer.callbackQuery('profile:promo', async (ctx) =>
    profileHandlers.enterPromoConversation(ctx),
  );
  composer.callbackQuery('profile:purchases', async (ctx) => profileHandlers.showPurchases(ctx));
  composer.callbackQuery(/^profile:purchase:view:\d+$/, async (ctx) =>
    profileHandlers.showPurchaseDetails(ctx),
  );
  composer.callbackQuery('profile:back', async (ctx) => profileHandlers.backToProfile(ctx));
  composer.callbackQuery(/^profile:crypto:check:\d+$/, async (ctx) =>
    profileHandlers.checkCryptoPayment(ctx),
  );

  composer.on('message:text', async (ctx) => profileHandlers.handleAwaitingProofText(ctx));
  composer.on('message:photo', async (ctx) => profileHandlers.handleSbpPhoto(ctx));
  composer.on('message:document', async (ctx) => profileHandlers.handleSbpDocument(ctx));

  return composer;
};
