import { Composer } from 'grammy';

import type { MyContext } from '../../context.js';
import { onboardingHandlers } from './handlers.js';

export const createOnboardingFeature = (): Composer<MyContext> => {
  const composer = new Composer<MyContext>();

  composer.command('start', async (ctx) => onboardingHandlers.start(ctx));
  composer.callbackQuery('onb:check-sub', async (ctx) => onboardingHandlers.checkSubscription(ctx));
  composer.callbackQuery('onb:accept-rules', async (ctx) => onboardingHandlers.acceptRules(ctx));

  return composer;
};
