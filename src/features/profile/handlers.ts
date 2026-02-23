import { InlineKeyboard } from 'grammy';

import { config } from '../../config.js';
import type { MyContext } from '../../context.js';
import { escapeHtml } from '../../common/utils/html.js';
import {
  buildProfileKeyboard,
  buildPurchaseDetailsKeyboard,
  buildPurchasesKeyboard,
  buildSbpSendProofKeyboard,
  buildTopupMethodsKeyboard,
} from './keyboards.js';
import { profileService } from './service.js';

const purchaseDateFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const extractInvoiceId = (data: string | undefined): number | null => {
  if (!data?.startsWith('profile:crypto:check:')) {
    return null;
  }

  const invoiceId = Number(data.split(':').at(-1));
  if (!Number.isInteger(invoiceId) || invoiceId <= 0) {
    return null;
  }

  return invoiceId;
};

const extractPurchaseId = (data: string | undefined): number | null => {
  if (!data?.startsWith('profile:purchase:view:')) {
    return null;
  }

  const purchaseId = Number(data.split(':').at(-1));
  if (!Number.isInteger(purchaseId) || purchaseId <= 0) {
    return null;
  }

  return purchaseId;
};

const buildSbpModerationKeyboard = (requestId: number): InlineKeyboard =>
  new InlineKeyboard()
    .text('✅Выдать баланс', `admin:sbp:approve:${requestId}`)
    .text('❌Отклонить', `admin:sbp:reject:${requestId}`);

const upsertProfileMessage = async (
  ctx: MyContext,
  text: string,
  options?: {
    replyMarkup?: InlineKeyboard;
    parseMode?: 'HTML';
  },
): Promise<void> => {
  const params: {
    reply_markup?: InlineKeyboard;
    parse_mode?: 'HTML';
  } = {};

  if (options?.replyMarkup) {
    params.reply_markup = options.replyMarkup;
  }
  if (options?.parseMode) {
    params.parse_mode = options.parseMode;
  }

  if (ctx.callbackQuery?.message) {
    try {
      await ctx.editMessageText(text, params);
      return;
    } catch {
      // Fall back to sending a new message.
    }
  }

  await ctx.reply(text, params);
};

const sendSbpToAdmin = async (
  ctx: MyContext,
  requestId: number,
  screenshotFileId: string,
  type: 'photo' | 'document',
): Promise<void> => {
  await ctx.api.sendMessage(
    config.ADMIN_TELEGRAM_ID,
    `Новый запрос на ручное пополнение (#${requestId}).\nПользователь: ${ctx.from?.id}\nUsername: @${ctx.from?.username ?? 'без username'}`,
    {
      reply_markup: buildSbpModerationKeyboard(requestId),
    },
  );

  if (type === 'photo') {
    await ctx.api.sendPhoto(config.ADMIN_TELEGRAM_ID, screenshotFileId);
    return;
  }

  await ctx.api.sendDocument(config.ADMIN_TELEGRAM_ID, screenshotFileId);
};

const processSbpProof = async (
  ctx: MyContext,
  screenshotFileId: string,
  type: 'photo' | 'document',
): Promise<void> => {
  if (!ctx.from || !ctx.session.awaitingSbpProof) {
    return;
  }

  const requestId = await profileService.createSbpTopupRequest(
    BigInt(ctx.from.id),
    screenshotFileId,
  );
  ctx.session.awaitingSbpProof = false;

  await sendSbpToAdmin(ctx, requestId, screenshotFileId, type);
  await ctx.reply(
    'Чек отправлен на проверку. Подождите от 1 до 5 минут, и после проверки администратором ваш баланс пополнится.',
  );
};

export const profileHandlers = {
  async showProfile(ctx: MyContext): Promise<void> {
    if (!ctx.from) {
      return;
    }

    const profile = await profileService.getUserProfile(BigInt(ctx.from.id));
    await upsertProfileMessage(
      ctx,
      `👤 Профиль\nID: ${ctx.from.id}\nUsername: @${profile.username ?? '-'}\nБаланс: ${profile.balance.toFixed(2)} RUB`,
      {
        replyMarkup: buildProfileKeyboard(),
      },
    );
  },

  async showTopupMethods(ctx: MyContext): Promise<void> {
    await ctx.answerCallbackQuery();
    await upsertProfileMessage(ctx, 'Выберите способ пополнения:', {
      replyMarkup: buildTopupMethodsKeyboard(profileService.isCryptoConfigured()),
    });
  },

  async startCryptoTopup(ctx: MyContext): Promise<void> {
    await ctx.answerCallbackQuery();

    if (!profileService.isCryptoConfigured()) {
      await ctx.reply('Метод CryptoBot временно недоступен. Обратитесь в поддержку.');
      return;
    }

    await ctx.conversation.enter('profile-create-crypto-invoice');
  },

  async showSbpTopup(ctx: MyContext): Promise<void> {
    await ctx.answerCallbackQuery();
    await upsertProfileMessage(
      ctx,
      `СБП (ручное пополнение)\n\nРеквизиты:\n${config.SBP_REQUISITES}\n\nПосле оплаты отправьте чек`,
      { replyMarkup: buildSbpSendProofKeyboard() },
    );
  },

  async requestSbpProof(ctx: MyContext): Promise<void> {
    await ctx.answerCallbackQuery();
    ctx.session.awaitingSbpProof = true;
    await ctx.reply('Отправьте чек (фото или документ). Для отмены: /cancel');
  },

  async showPurchases(ctx: MyContext): Promise<void> {
    if (!ctx.from) {
      return;
    }

    await ctx.answerCallbackQuery();

    const purchases = await profileService.listPurchases(BigInt(ctx.from.id), 20);
    if (purchases.length === 0) {
      await upsertProfileMessage(ctx, 'У вас пока нет покупок.', {
        replyMarkup: buildProfileKeyboard(),
      });
      return;
    }

    await upsertProfileMessage(ctx, 'Ваши последние покупки:', {
      replyMarkup: buildPurchasesKeyboard(purchases),
    });
  },

  async showPurchaseDetails(ctx: MyContext): Promise<void> {
    if (!ctx.from) {
      return;
    }

    await ctx.answerCallbackQuery();

    const purchaseId = extractPurchaseId(ctx.callbackQuery?.data);
    if (!purchaseId) {
      await ctx.reply('Некорректная покупка.');
      return;
    }

    const purchase = await profileService.getPurchaseDetails(BigInt(ctx.from.id), purchaseId);
    if (!purchase) {
      await upsertProfileMessage(ctx, 'Покупка не найдена.', {
        replyMarkup: buildPurchaseDetailsKeyboard(),
      });
      return;
    }

    await upsertProfileMessage(
      ctx,
      [
        `🧾 Заказ #${purchase.id}`,
        `Товар: ${purchase.productName}`,
        `Цена: ${purchase.price.toFixed(2)} RUB`,
        `Дата: ${purchaseDateFormatter.format(purchase.createdAt)}`,
        '',
        'Ваш лот:',
        `<pre>${escapeHtml(purchase.content)}</pre>`,
      ].join('\n'),
      {
        parseMode: 'HTML',
        replyMarkup: buildPurchaseDetailsKeyboard(),
      },
    );
  },

  async backToProfile(ctx: MyContext): Promise<void> {
    await ctx.answerCallbackQuery();
    await profileHandlers.showProfile(ctx);
  },

  async enterPromoConversation(ctx: MyContext): Promise<void> {
    await ctx.answerCallbackQuery();
    await ctx.conversation.enter('profile-redeem-promo');
  },

  async checkCryptoPayment(ctx: MyContext): Promise<void> {
    if (!ctx.from) {
      return;
    }

    await ctx.answerCallbackQuery();
    const invoiceId = extractInvoiceId(ctx.callbackQuery?.data);
    if (!invoiceId) {
      await ctx.reply('Некорректный ID счета.');
      return;
    }

    const result = await profileService.checkCryptoInvoice(BigInt(ctx.from.id), invoiceId);
    if (result.status === 'NOT_FOUND') {
      await ctx.reply('Счет не найден.');
      return;
    }

    if (result.status === 'EXPIRED') {
      await ctx.reply('Счет истек. Создайте новый.');
      return;
    }

    if (result.status === 'PENDING') {
      await ctx.reply('Оплата пока не подтверждена. Попробуйте позже.');
      return;
    }

    if (result.credited) {
      await ctx.reply(`Оплата подтверждена. На баланс зачислено ${result.amount.toFixed(2)} RUB.`);
      return;
    }

    await ctx.reply('Этот счет уже был зачислен ранее.');
  },

  async handleAwaitingProofText(ctx: MyContext): Promise<void> {
    if (!ctx.session.awaitingSbpProof) {
      return;
    }

    if (ctx.msg?.text?.trim() === '/cancel') {
      ctx.session.awaitingSbpProof = false;
      await ctx.reply('Отправка чека отменена.');
      return;
    }

    await ctx.reply('Ожидаю чек (фото или документ).');
  },

  async handleSbpPhoto(ctx: MyContext): Promise<void> {
    const photos = ctx.msg?.photo;
    const photo = photos ? photos[photos.length - 1] : undefined;
    if (!photo) {
      return;
    }

    await processSbpProof(ctx, photo.file_id, 'photo');
  },

  async handleSbpDocument(ctx: MyContext): Promise<void> {
    const document = ctx.msg?.document;
    if (!document) {
      return;
    }

    await processSbpProof(ctx, document.file_id, 'document');
  },
};
