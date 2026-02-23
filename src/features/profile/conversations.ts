import type { Conversation } from '@grammyjs/conversations';

import type { MyContext } from '../../context.js';
import { parsePositiveAmount } from '../../common/utils/amount.js';
import { buildCryptoInvoiceKeyboard } from './keyboards.js';
import { profileService } from './service.js';

const waitForText = async (
  conversation: Conversation<MyContext, MyContext>,
  ctx: MyContext,
): Promise<string | null> => {
  const textCtx = await conversation.waitFor('message:text');
  const text = textCtx.msg.text.trim();
  if (text === '/cancel') {
    await ctx.reply('Операция отменена.');
    return null;
  }

  return text;
};

export const createCryptoInvoiceConversation = async (
  conversation: Conversation<MyContext, MyContext>,
  ctx: MyContext,
): Promise<void> => {
  if (!ctx.from) {
    return;
  }

  await ctx.reply('Введите сумму пополнения в рублях (например: 500). Для отмены: /cancel');
  const amountText = await waitForText(conversation, ctx);
  if (!amountText) {
    return;
  }

  const amount = parsePositiveAmount(amountText);
  if (!amount) {
    await ctx.reply('Некорректная сумма. Попробуйте снова.');
    return;
  }

  try {
    const created = await profileService.createCryptoInvoice(BigInt(ctx.from.id), amount);
    await ctx.reply(`Счет создан на ${amount.toFixed(2)} RUB.`, {
      reply_markup: buildCryptoInvoiceKeyboard(created.invoiceId, created.payUrl),
    });
  } catch (error) {
    await ctx.reply(`Не удалось создать счет: ${(error as Error).message}`);
  }
};

export const redeemPromoConversation = async (
  conversation: Conversation<MyContext, MyContext>,
  ctx: MyContext,
): Promise<void> => {
  if (!ctx.from) {
    return;
  }

  await ctx.reply('Введите промокод. Для отмены: /cancel');
  const promoCode = await waitForText(conversation, ctx);
  if (!promoCode) {
    return;
  }

  const result = await profileService.redeemPromoCode(BigInt(ctx.from.id), promoCode);
  if (!result.ok) {
    if (result.reason === 'NOT_FOUND') {
      await ctx.reply('Промокод не найден.');
      return;
    }

    if (result.reason === 'NO_ACTIVATIONS') {
      await ctx.reply('У промокода закончились активации.');
      return;
    }

    await ctx.reply('Вы уже активировали этот промокод.');
    return;
  }

  await ctx.reply(
    `Промокод применен. Начислено: ${result.amount.toFixed(2)} RUB.\nТекущий баланс: ${result.newBalance.toFixed(2)} RUB`,
  );
};
