import type { MyContext } from '../../context.js';
import { config } from '../../config.js';
import { prisma } from '../../db/prisma.js';
import { GrammyError } from 'grammy';

export type SubscriptionCheckResult =
  | { status: 'SUBSCRIBED' }
  | { status: 'NOT_SUBSCRIBED' }
  | { status: 'CHECK_UNAVAILABLE'; reason: string };

export const onboardingService = {
  async checkSubscription(ctx: MyContext, userId: number): Promise<SubscriptionCheckResult> {
    if (config.DISABLE_SUBSCRIPTION_CHECK) {
      return { status: 'SUBSCRIBED' };
    }

    try {
      const member = await ctx.api.getChatMember(config.REQUIRED_CHANNEL, userId);
      if (member.status === 'left' || member.status === 'kicked') {
        return { status: 'NOT_SUBSCRIBED' };
      }

      return { status: 'SUBSCRIBED' };
    } catch (error: unknown) {
      if (error instanceof GrammyError) {
        return {
          status: 'CHECK_UNAVAILABLE',
          reason: error.description,
        };
      }

      return {
        status: 'CHECK_UNAVAILABLE',
        reason: 'Unknown Telegram API error.',
      };
    }
  },

  async acceptRules(userId: bigint): Promise<void> {
    await prisma.user.update({
      where: { id: userId },
      data: { hasAcceptedRules: true },
    });
  },
};
