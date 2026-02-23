import type { InlineKeyboard } from 'grammy';

import type { MyContext } from '../../context.js';
import { buildMainMenuKeyboard } from '../../common/keyboards/main-menu.keyboard.js';
import { escapeHtml } from '../../common/utils/html.js';
import { menuService } from '../menu/service.js';
import {
  buildCatalogActionsKeyboard,
  buildCategoriesActionsKeyboard,
  buildCategoriesKeyboard,
  buildProductActionsKeyboardWithQuantity,
  buildProductsKeyboard,
} from './keyboards.js';
import { shopService } from './service.js';

const extractId = (data: string | undefined, prefix: string): number | null => {
  if (!data?.startsWith(prefix)) {
    return null;
  }

  const value = Number(data.slice(prefix.length));
  if (!Number.isInteger(value) || value <= 0) {
    return null;
  }

  return value;
};

const parseQuantityCallback = (
  data: string | undefined,
): {
  action: 'inc' | 'dec' | 'none';
  productId: number;
  quantity: number;
} | null => {
  if (!data) {
    return null;
  }

  const match = /^shop:qty:(inc|dec|none):(\d+):(\d+)$/u.exec(data);
  if (!match) {
    return null;
  }

  const productId = Number(match[2]);
  const quantity = Number(match[3]);
  if (
    !Number.isInteger(productId) ||
    productId <= 0 ||
    !Number.isInteger(quantity) ||
    quantity <= 0
  ) {
    return null;
  }

  return {
    action: match[1] as 'inc' | 'dec' | 'none',
    productId,
    quantity,
  };
};

const parseBuyConfirmPayload = (
  data: string | undefined,
): {
  productId: number;
  quantity: number;
} | null => {
  if (!data) {
    return null;
  }

  const match = /^shop:buy-confirm:(\d+)(?::(\d+))?$/u.exec(data);
  if (match) {
    const productId = Number(match[1]);
    const quantity = match[2] ? Number(match[2]) : 1;
    if (
      Number.isInteger(productId) &&
      productId > 0 &&
      Number.isInteger(quantity) &&
      quantity > 0
    ) {
      return { productId, quantity };
    }
  }

  const fallbackProductId = extractId(data, 'shop:buy:');
  if (fallbackProductId) {
    return { productId: fallbackProductId, quantity: 1 };
  }

  return null;
};

const clampQuantity = (value: number, max: number): number => {
  const cappedMax = Math.max(1, max);
  return Math.max(1, Math.min(value, cappedMax));
};

const upsertCatalogMessage = async (
  ctx: MyContext,
  text: string,
  replyMarkup?: InlineKeyboard,
  options?: {
    allowReplyFallback?: boolean;
  },
): Promise<boolean> => {
  const allowReplyFallback = options?.allowReplyFallback ?? true;

  if (ctx.callbackQuery?.message) {
    try {
      if (replyMarkup) {
        await ctx.editMessageText(text, { reply_markup: replyMarkup });
      } else {
        await ctx.editMessageText(text);
      }
      return true;
    } catch {
      if (!allowReplyFallback) {
        return false;
      }
    }
  }

  if (!allowReplyFallback) {
    return false;
  }

  if (replyMarkup) {
    await ctx.reply(text, { reply_markup: replyMarkup });
  } else {
    await ctx.reply(text);
  }

  return true;
};

const ROBLOX_PROFILE_LINK_SEGMENT =
  /^Profile:\s*https?:\/\/(?:www\.)?roblox\.com\/users\/\d+(?:\/profile\/?)?$/iu;
const USERNAME_PREFIX_PATTERN = /Username:\s*/iu;

const splitContentByWarning = (
  content: string,
): {
  beforeWarning: string;
  warningChunk: string | null;
} => {
  const warningIndex = content.indexOf('WARNING');
  if (warningIndex < 0) {
    return {
      beforeWarning: content.trim(),
      warningChunk: null,
    };
  }

  const start =
    warningIndex >= 2 && content.slice(warningIndex - 2, warningIndex) === '_|'
      ? warningIndex - 2
      : warningIndex;
  const warningChunk = content.slice(start).trim();
  return {
    beforeWarning: content.slice(0, start).trimEnd(),
    warningChunk: warningChunk.length > 0 ? warningChunk : null,
  };
};

const removeRobloxProfileLink = (text: string): string => {
  if (!text.trim()) {
    return '';
  }

  return text
    .split(/\r?\n/u)
    .map((line) => {
      const segments = line.split(' | ');
      const filtered = segments.filter(
        (segment) => !ROBLOX_PROFILE_LINK_SEGMENT.test(segment.trim()),
      );
      return filtered.join(' | ').trimEnd();
    })
    .join('\n')
    .trim();
};

const startFromUsername = (text: string): string => {
  const trimmed = text.trim();
  if (!trimmed) {
    return '';
  }

  const match = USERNAME_PREFIX_PATTERN.exec(trimmed);
  if (!match || typeof match.index !== 'number') {
    return trimmed;
  }

  return trimmed.slice(match.index).trimStart();
};

const TELEGRAM_MESSAGE_SAFE_LENGTH = 3900;
const TELEGRAM_CHUNK_SIZE = 3000;

const toCodeChunks = (rawText: string): string[] => {
  const texts: string[] = [];
  for (let index = 0; index < rawText.length; index += TELEGRAM_CHUNK_SIZE) {
    const chunk = rawText.slice(index, index + TELEGRAM_CHUNK_SIZE);
    texts.push(`<code>${escapeHtml(chunk)}</code>`);
  }
  return texts;
};

const toPlainChunks = (rawText: string): string[] => {
  if (!rawText) {
    return [];
  }

  const texts: string[] = [];
  for (let index = 0; index < rawText.length; index += TELEGRAM_CHUNK_SIZE) {
    const chunk = rawText.slice(index, index + TELEGRAM_CHUNK_SIZE);
    texts.push(escapeHtml(chunk));
  }
  return texts;
};

const renderDeliveredLot = (
  content: string,
): {
  texts: string[];
} => {
  const { beforeWarning, warningChunk } = splitContentByWarning(content);
  const cleanedBefore = startFromUsername(removeRobloxProfileLink(beforeWarning));

  if (!warningChunk) {
    const fullContent = startFromUsername(removeRobloxProfileLink(content)) || content;
    const codeChunks = toCodeChunks(fullContent);
    return { texts: codeChunks.length > 0 ? codeChunks : [`<code>${escapeHtml(content)}</code>`] };
  }

  const warningTexts = toCodeChunks(warningChunk);
  const beforeTexts = toPlainChunks(cleanedBefore);
  if (beforeTexts.length === 0) {
    return { texts: warningTexts };
  }

  if (beforeTexts.length === 1) {
    const [firstWarning, ...restWarning] = warningTexts;
    if (firstWarning) {
      const combinedFirst = `${beforeTexts[0]}\n\n${firstWarning}`;
      if (combinedFirst.length <= TELEGRAM_MESSAGE_SAFE_LENGTH) {
        return { texts: [combinedFirst, ...restWarning] };
      }
    }
  }

  return { texts: [...beforeTexts, ...warningTexts] };
};

const sendDeliveredLot = async (
  ctx: MyContext,
  content: string,
  options?: {
    withMainMenuKeyboard?: boolean;
  },
): Promise<void> => {
  const rendered = renderDeliveredLot(content);

  const lastIndex = rendered.texts.length - 1;
  for (const [index, text] of rendered.texts.entries()) {
    const isLast = index === lastIndex;
    if (isLast && options?.withMainMenuKeyboard) {
      await ctx.reply(text, {
        parse_mode: 'HTML',
        reply_markup: buildMainMenuKeyboard(),
      });
      continue;
    }

    await ctx.reply(text, {
      parse_mode: 'HTML',
    });
  }
};

export const shopHandlers = {
  async showCategories(ctx: MyContext): Promise<void> {
    const categories = (await shopService.listCategories()).filter(
      (category) => category.stockCount > 0,
    );
    if (categories.length === 0) {
      await upsertCatalogMessage(
        ctx,
        'Сейчас нет товаров в наличии.',
        buildCategoriesActionsKeyboard(),
      );
      return;
    }

    await upsertCatalogMessage(ctx, 'Выберите категорию:', buildCategoriesKeyboard(categories));
  },

  async showCategoriesFromCallback(ctx: MyContext): Promise<void> {
    await ctx.answerCallbackQuery();
    await shopHandlers.showCategories(ctx);
  },

  async showProducts(ctx: MyContext): Promise<void> {
    const categoryId = extractId(ctx.callbackQuery?.data, 'shop:category:');
    if (!categoryId) {
      await ctx.answerCallbackQuery('Некорректная категория.');
      return;
    }

    await ctx.answerCallbackQuery();

    const products = (await shopService.listProducts(categoryId)).filter(
      (product) => product.stockCount > 0,
    );
    if (products.length === 0) {
      await upsertCatalogMessage(
        ctx,
        'В этой категории нет товаров в наличии.',
        buildCatalogActionsKeyboard(),
      );
      return;
    }

    await upsertCatalogMessage(ctx, 'Выберите товар:', buildProductsKeyboard(products));
  },

  async showProductCard(ctx: MyContext): Promise<void> {
    const callbackData = ctx.callbackQuery?.data;
    const qtyPayload = parseQuantityCallback(callbackData);
    const productId = qtyPayload?.productId ?? extractId(callbackData, 'shop:product:');
    if (!productId) {
      await ctx.answerCallbackQuery('Некорректный товар.');
      return;
    }

    const product = await shopService.getProduct(productId);
    if (!product) {
      await ctx.answerCallbackQuery({
        text: 'Товар не найден.',
        show_alert: true,
      });
      await upsertCatalogMessage(ctx, 'Товар не найден.', buildCatalogActionsKeyboard());
      return;
    }

    if (product.stockCount <= 0) {
      await ctx.answerCallbackQuery({
        text: 'Товар закончился.',
        show_alert: true,
      });
      await upsertCatalogMessage(
        ctx,
        'Товар закончился. Обновите каталог.',
        buildCatalogActionsKeyboard(),
      );
      return;
    }

    const maxQuantity = product.stockCount;
    let selectedQuantity = 1;
    if (qtyPayload) {
      if (qtyPayload.action === 'dec' && qtyPayload.quantity <= 1) {
        await ctx.answerCallbackQuery({
          text: 'Нельзя меньше 1.',
          show_alert: true,
        });
        return;
      }

      if (qtyPayload.action === 'inc' && qtyPayload.quantity >= maxQuantity) {
        await ctx.answerCallbackQuery({
          text: `Нельзя больше. Доступно: ${maxQuantity} шт.`,
          show_alert: true,
        });
        return;
      }

      const delta = qtyPayload.action === 'inc' ? 1 : qtyPayload.action === 'dec' ? -1 : 0;
      selectedQuantity = clampQuantity(qtyPayload.quantity + delta, maxQuantity);
    }

    const total = product.price * selectedQuantity;
    const updated = await upsertCatalogMessage(
      ctx,
      [
        `🛍️ ${product.name}`,
        `💳 Цена за 1 шт.: ${product.price.toFixed(2)} RUB`,
        `📦 В наличии: ${product.stockCount} шт.`,
        `🧮 Выбрано: ${selectedQuantity} шт. (итого ${total.toFixed(2)} RUB)`,
        '',
        `📝 ${product.description}`,
        '',
        'Подтвердите покупку:',
      ].join('\n'),
      buildProductActionsKeyboardWithQuantity(product, selectedQuantity),
      {
        allowReplyFallback: !qtyPayload,
      },
    );

    if (!updated && qtyPayload) {
      await ctx.answerCallbackQuery({
        text: 'Это сообщение уже устарело. Откройте товар заново.',
        show_alert: true,
      });
      return;
    }

    await ctx.answerCallbackQuery();
  },

  async buyProduct(ctx: MyContext): Promise<void> {
    if (!ctx.from) {
      return;
    }

    const payload = parseBuyConfirmPayload(ctx.callbackQuery?.data);
    if (!payload) {
      await ctx.answerCallbackQuery('Некорректный товар.');
      return;
    }

    const result = await shopService.buyProduct(
      BigInt(ctx.from.id),
      payload.productId,
      payload.quantity,
    );
    if (!result.ok) {
      if (result.reason === 'INVALID_QUANTITY') {
        await ctx.answerCallbackQuery({
          text: 'Некорректное количество.',
          show_alert: true,
        });
        await upsertCatalogMessage(
          ctx,
          'Некорректное количество для покупки.',
          buildCatalogActionsKeyboard(),
        );
        return;
      }

      if (result.reason === 'INSUFFICIENT_FUNDS') {
        await ctx.answerCallbackQuery({
          text: 'Недостаточно средств. Пополните баланс в профиле.',
          show_alert: true,
        });
        await upsertCatalogMessage(
          ctx,
          'Недостаточно средств. Пополните баланс в профиле.',
          buildCatalogActionsKeyboard(),
        );
        return;
      }

      if (result.reason === 'OUT_OF_STOCK') {
        await ctx.answerCallbackQuery({
          text: 'Товар закончился. Обновите каталог.',
          show_alert: true,
        });
        await shopHandlers.showCategories(ctx);
        return;
      }

      await ctx.answerCallbackQuery({
        text: 'Товар не найден.',
        show_alert: true,
      });
      await upsertCatalogMessage(ctx, 'Товар не найден.', buildCatalogActionsKeyboard());
      return;
    }

    await ctx.answerCallbackQuery({
      text: 'Покупка успешна!',
    });

    const orderNumbers = result.orderIds.map((id) => `#${id}`).join(', ');
    await upsertCatalogMessage(
      ctx,
      `✅ Покупка успешна!\n${
        result.orderIds.length === 1 ? 'Номер заказа' : 'Номера заказов'
      }: ${orderNumbers}\nТовар: ${result.productName}\nКоличество: ${result.quantity} шт.\nСписано: ${result.totalPrice.toFixed(2)} RUB (${result.unitPrice.toFixed(2)} RUB/шт.)\nБаланс: ${result.newBalance.toFixed(2)} RUB\nЕсли обращаетесь в поддержку, сообщите номер заказа.`,
      buildCatalogActionsKeyboard(),
    );

    if (result.contents.length === 1) {
      const [firstContent] = result.contents;
      if (!firstContent) {
        await ctx.reply(
          'Не удалось получить содержимое лота. Обратитесь в поддержку с номером заказа.',
        );
        return;
      }

      await sendDeliveredLot(ctx, firstContent, {
        withMainMenuKeyboard: true,
      });
      return;
    }

    for (const [index, content] of result.contents.entries()) {
      const isLast = index === result.contents.length - 1;
      await sendDeliveredLot(ctx, content, {
        withMainMenuKeyboard: isLast,
      });
    }
  },

  async toMenu(ctx: MyContext): Promise<void> {
    await ctx.answerCallbackQuery();
    await upsertCatalogMessage(ctx, menuService.getWelcomeText());
    await ctx.reply('Выберите действие из меню ниже.', {
      reply_markup: buildMainMenuKeyboard(),
    });
  },
};
