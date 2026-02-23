import type { InlineKeyboard } from 'grammy';

import { config } from '../../config.js';
import type { MyContext } from '../../context.js';
import {
  buildAdminMenuKeyboard,
  buildDeleteProductConfirmKeyboard,
  buildAdminsListKeyboard,
  buildAdminsMenuKeyboard,
  buildBackToAdminKeyboard,
  buildPaymentsMenuKeyboard,
  buildPendingSbpRequestsKeyboard,
  buildProductsMenuKeyboard,
  buildPromosMenuKeyboard,
  buildPromoDeleteConfirmKeyboard,
  buildPromoDeleteSelectKeyboard,
  buildProductSelectKeyboard,
  buildSbpRequestActionsKeyboard,
  buildStockItemsKeyboard,
} from './keyboards.js';
import { adminService } from './service.js';

const LOTS_PAGE_SIZE = 10;
const sbpDateFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const parseIdFromCallback = (data: string | undefined, prefix: string): number | null => {
  if (!data?.startsWith(prefix)) {
    return null;
  }

  const value = Number(data.slice(prefix.length));
  if (!Number.isInteger(value) || value <= 0) {
    return null;
  }

  return value;
};

const parseBigIntFromCallback = (data: string | undefined, prefix: string): bigint | null => {
  if (!data?.startsWith(prefix)) {
    return null;
  }

  const raw = data.slice(prefix.length).trim();
  if (!/^\d+$/u.test(raw)) {
    return null;
  }

  try {
    const value = BigInt(raw);
    return value > 0n ? value : null;
  } catch {
    return null;
  }
};

const parseLotsProductPage = (
  data: string | undefined,
): {
  productId: number;
  page: number;
} | null => {
  if (!data) {
    return null;
  }

  const match = /^admin:lots:product:(\d+)(?::page:(\d+))?$/u.exec(data);
  if (!match) {
    return null;
  }

  const productId = Number(match[1]);
  const page = match[2] ? Number(match[2]) : 1;
  if (!Number.isInteger(productId) || productId <= 0) {
    return null;
  }

  if (!Number.isInteger(page) || page <= 0) {
    return null;
  }

  return { productId, page };
};

const upsertAdminMessage = async (
  ctx: MyContext,
  text: string,
  replyMarkup?: InlineKeyboard,
): Promise<void> => {
  if (ctx.callbackQuery?.message) {
    try {
      if (replyMarkup) {
        await ctx.editMessageText(text, { reply_markup: replyMarkup });
      } else {
        await ctx.editMessageText(text);
      }
      return;
    } catch {
      // Fallback to a fresh message if the original one is not editable.
    }
  }

  if (replyMarkup) {
    await ctx.reply(text, { reply_markup: replyMarkup });
  } else {
    await ctx.reply(text);
  }
};

const deleteCallbackMessage = async (ctx: MyContext): Promise<void> => {
  if (!ctx.callbackQuery?.message) {
    return;
  }

  try {
    await ctx.deleteMessage();
  } catch {
    // Ignore if message cannot be deleted.
  }
};

const ensureAdmin = async (ctx: MyContext): Promise<boolean> => {
  if (ctx.from && (await adminService.isAdmin(ctx.from.id))) {
    return true;
  }

  if (ctx.callbackQuery) {
    await ctx.answerCallbackQuery({ text: 'Недостаточно прав.', show_alert: true });
  } else {
    await ctx.reply('Недостаточно прав.');
  }

  return false;
};

export const adminHandlers = {
  async openAdminPanel(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await upsertAdminMessage(ctx, 'Админ-панель:', buildAdminMenuKeyboard());
  },

  async openAdminMenu(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    await upsertAdminMessage(ctx, 'Админ-панель:', buildAdminMenuKeyboard());
  },

  async openProductsMenu(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    await upsertAdminMessage(ctx, 'Управление товарами:', buildProductsMenuKeyboard());
  },

  async openPaymentsMenu(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    await upsertAdminMessage(ctx, 'Управление платежами и заказами:', buildPaymentsMenuKeyboard());
  },

  async openPromosMenu(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    await upsertAdminMessage(ctx, 'Управление промокодами:', buildPromosMenuKeyboard());
  },

  async startCreateProduct(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    await deleteCallbackMessage(ctx);
    await ctx.conversation.enter('admin-create-product');
  },

  async showProductsForEdit(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const products = await adminService.listProducts();
    if (products.length === 0) {
      await upsertAdminMessage(ctx, 'Товаров пока нет.', buildBackToAdminKeyboard());
      return;
    }

    await upsertAdminMessage(
      ctx,
      'Выберите товар для редактирования:',
      buildProductSelectKeyboard(products, 'admin:edit-product:select'),
    );
  },

  async startEditProduct(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const productId = parseIdFromCallback(ctx.callbackQuery?.data, 'admin:edit-product:select:');
    if (!productId) {
      await upsertAdminMessage(ctx, 'Некорректный товар.', buildBackToAdminKeyboard());
      return;
    }

    await deleteCallbackMessage(ctx);
    await ctx.conversation.enter('admin-edit-product', productId);
  },

  async showProductsForDelete(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const products = await adminService.listProducts();
    if (products.length === 0) {
      await upsertAdminMessage(ctx, 'Товаров пока нет.', buildBackToAdminKeyboard());
      return;
    }

    await upsertAdminMessage(
      ctx,
      'Выберите товар для удаления:',
      buildProductSelectKeyboard(products, 'admin:delete-product:select'),
    );
  },

  async showDeleteProductConfirmation(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const productId = parseIdFromCallback(ctx.callbackQuery?.data, 'admin:delete-product:select:');
    if (!productId) {
      await upsertAdminMessage(ctx, 'Некорректный товар.', buildBackToAdminKeyboard());
      return;
    }

    const product = await adminService.getProduct(productId);
    if (!product) {
      await upsertAdminMessage(ctx, 'Товар не найден.', buildBackToAdminKeyboard());
      return;
    }

    await upsertAdminMessage(
      ctx,
      [
        `Товар: ${product.name}`,
        `Категория: ${product.categoryName}`,
        `Цена: ${product.price.toFixed(2)} RUB`,
        `Лотов в наличии: ${product.stockCount}`,
        `Покупок: ${product.purchasesCount}`,
        '',
        'Удалить этот товар?',
      ].join('\n'),
      buildDeleteProductConfirmKeyboard(product.id),
    );
  },

  async deleteProduct(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const productId = parseIdFromCallback(ctx.callbackQuery?.data, 'admin:delete-product:confirm:');
    if (!productId) {
      await upsertAdminMessage(ctx, 'Некорректный товар.', buildBackToAdminKeyboard());
      return;
    }

    const result = await adminService.deleteProduct(productId);
    if (result.status === 'NOT_FOUND') {
      await upsertAdminMessage(ctx, 'Товар не найден или уже удален.', buildBackToAdminKeyboard());
      return;
    }

    if (result.status === 'HAS_PURCHASES') {
      await upsertAdminMessage(
        ctx,
        `Товар нельзя удалить: уже есть покупки (${result.purchasesCount}). Удаление блокируется для сохранения истории заказов.`,
        buildBackToAdminKeyboard(),
      );
      return;
    }

    await upsertAdminMessage(
      ctx,
      `Товар "${result.name}" удален. Удалено лотов: ${result.deletedStockCount}.`,
      buildBackToAdminKeyboard(),
    );
  },

  async showProductsForStock(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const products = await adminService.listProducts();
    if (products.length === 0) {
      await upsertAdminMessage(ctx, 'Товаров пока нет.', buildBackToAdminKeyboard());
      return;
    }

    await upsertAdminMessage(
      ctx,
      'Выберите товар для пополнения стока:',
      buildProductSelectKeyboard(products, 'admin:stock:select'),
    );
  },

  async startUploadStock(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const productId = parseIdFromCallback(ctx.callbackQuery?.data, 'admin:stock:select:');
    if (!productId) {
      await upsertAdminMessage(ctx, 'Некорректный товар.', buildBackToAdminKeyboard());
      return;
    }

    await deleteCallbackMessage(ctx);
    await ctx.conversation.enter('admin-upload-stock', productId);
  },

  async showProductsForLotEdit(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const products = (await adminService.listProducts()).filter(
      (product) => product.stockCount > 0,
    );
    if (products.length === 0) {
      await upsertAdminMessage(
        ctx,
        'Нет товаров с лотами. Сначала добавьте лоты в сток.',
        buildBackToAdminKeyboard(),
      );
      return;
    }

    await upsertAdminMessage(
      ctx,
      'Выберите товар, чтобы редактировать его лоты:',
      buildProductSelectKeyboard(products, 'admin:lots:product'),
    );
  },

  async showLotsForProduct(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();

    const parsed = parseLotsProductPage(ctx.callbackQuery?.data);
    if (!parsed) {
      await ctx.reply('Некорректный товар.');
      return;
    }

    let currentPage = parsed.page;
    let stock = await adminService.listStockItems(parsed.productId, currentPage, LOTS_PAGE_SIZE);
    const totalPages = Math.max(1, Math.ceil(stock.total / LOTS_PAGE_SIZE));

    if (stock.total > 0 && currentPage > totalPages) {
      currentPage = totalPages;
      stock = await adminService.listStockItems(parsed.productId, currentPage, LOTS_PAGE_SIZE);
    }

    if (stock.total === 0) {
      await upsertAdminMessage(
        ctx,
        `У товара "${stock.productName}" нет лотов в наличии.`,
        buildBackToAdminKeyboard(),
      );
      return;
    }

    await upsertAdminMessage(
      ctx,
      `Лоты товара "${stock.productName}"\nСтраница ${currentPage}/${totalPages}\nВыберите лот для редактирования:`,
      buildStockItemsKeyboard(stock.items, {
        productId: parsed.productId,
        currentPage,
        totalPages,
      }),
    );
  },

  async startEditLot(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();

    const lotId = parseIdFromCallback(ctx.callbackQuery?.data, 'admin:lots:item:');
    if (!lotId) {
      await upsertAdminMessage(ctx, 'Некорректный лот.', buildBackToAdminKeyboard());
      return;
    }

    await deleteCallbackMessage(ctx);
    await ctx.conversation.enter('admin-edit-lot', lotId);
  },

  async showStats(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const stats = await adminService.getStats();

    await upsertAdminMessage(
      ctx,
      [
        '📊 Статистика',
        `Пользователи: ${stats.usersTotal}`,
        `Категории: ${stats.categoriesTotal}`,
        `Товары: ${stats.productsTotal}`,
        `Лоты в наличии: ${stats.stockLotsTotal}`,
        `Покупки (всего): ${stats.purchasesTotal}`,
        `Покупки (сегодня): ${stats.purchasesToday}`,
        `Выручка (всего): ${stats.revenueTotal.toFixed(2)} RUB`,
        `Выручка (сегодня): ${stats.revenueToday.toFixed(2)} RUB`,
        `SBP в ожидании: ${stats.pendingSbpRequests}`,
      ].join('\n'),
      buildBackToAdminKeyboard(),
    );
  },

  async showPendingSbpRequests(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const requests = await adminService.listPendingSbpRequests(30);
    if (requests.length === 0) {
      await upsertAdminMessage(
        ctx,
        'Сейчас нет заявок СБП в ожидании.',
        buildBackToAdminKeyboard(),
      );
      return;
    }

    await upsertAdminMessage(
      ctx,
      `Заявки СБП в ожидании: ${requests.length}`,
      buildPendingSbpRequestsKeyboard(requests),
    );
  },

  async showPendingSbpRequest(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const requestId = parseIdFromCallback(ctx.callbackQuery?.data, 'admin:sbp:request:');
    if (!requestId) {
      await ctx.reply('Некорректный запрос.');
      return;
    }

    const request = await adminService.getPendingSbpRequest(requestId);
    if (!request) {
      await upsertAdminMessage(
        ctx,
        `Заявка #${requestId} не найдена или уже обработана.`,
        buildBackToAdminKeyboard(),
      );
      return;
    }

    await upsertAdminMessage(
      ctx,
      [
        `Заявка #${request.id}`,
        `Пользователь: ${request.userId.toString()} (${request.username ? `@${request.username}` : 'без username'})`,
        `Создана: ${sbpDateFormatter.format(request.createdAt)}`,
        '',
        'Ниже отправил чек из заявки. Выберите действие:',
      ].join('\n'),
      buildSbpRequestActionsKeyboard(request.id),
    );

    try {
      await ctx.api.sendPhoto(config.ADMIN_TELEGRAM_ID, request.screenshotFileId);
    } catch {
      try {
        await ctx.api.sendDocument(config.ADMIN_TELEGRAM_ID, request.screenshotFileId);
      } catch {
        await ctx.reply('Не удалось повторно отправить чек из этой заявки.');
      }
    }
  },

  async startCreatePromo(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    await deleteCallbackMessage(ctx);
    await ctx.conversation.enter('admin-create-promo');
  },

  async showAdminsMenu(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    await upsertAdminMessage(ctx, 'Управление администраторами:', buildAdminsMenuKeyboard());
  },

  async showAdminsList(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const admins = await adminService.listAdmins();
    await upsertAdminMessage(ctx, 'Список администраторов:', buildAdminsListKeyboard(admins));
  },

  async startAddAdmin(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    await deleteCallbackMessage(ctx);
    await ctx.conversation.enter('admin-add-admin');
  },

  async removeAdmin(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();

    const telegramId = parseBigIntFromCallback(ctx.callbackQuery?.data, 'admin:admins:remove:');
    if (!telegramId) {
      await upsertAdminMessage(ctx, 'Некорректный ID администратора.', buildBackToAdminKeyboard());
      return;
    }

    const result = await adminService.removeAdmin(telegramId);
    if (result === 'ROOT') {
      await upsertAdminMessage(ctx, 'Root-админа удалить нельзя.', buildBackToAdminKeyboard());
      return;
    }

    if (result === 'NOT_FOUND') {
      await upsertAdminMessage(ctx, 'Админ не найден или уже удален.', buildBackToAdminKeyboard());
      return;
    }

    const admins = await adminService.listAdmins();
    await upsertAdminMessage(ctx, 'Админ удален. Текущий список:', buildAdminsListKeyboard(admins));
  },

  async showRootInfo(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery({ text: 'Это root-админ, удалить нельзя.' });
  },

  async showPromoCodesForDelete(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const promoCodes = await adminService.listPromoCodes(50);
    if (promoCodes.length === 0) {
      await upsertAdminMessage(ctx, 'Промокодов пока нет.', buildBackToAdminKeyboard());
      return;
    }

    await upsertAdminMessage(
      ctx,
      'Выберите промокод для удаления:',
      buildPromoDeleteSelectKeyboard(promoCodes),
    );
  },

  async showDeletePromoConfirmation(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const promoId = parseIdFromCallback(ctx.callbackQuery?.data, 'admin:promo:delete:select:');
    if (!promoId) {
      await ctx.reply('Некорректный промокод.');
      return;
    }

    const promo = await adminService.getPromoCodeById(promoId);
    if (!promo) {
      await upsertAdminMessage(
        ctx,
        'Промокод не найден или уже удален.',
        buildBackToAdminKeyboard(),
      );
      return;
    }

    await upsertAdminMessage(
      ctx,
      [
        `Промокод: ${promo.code}`,
        `Сумма: ${promo.amount.toFixed(2)} RUB`,
        `Остаток активаций: ${promo.activationsLeft}`,
        '',
        'Удалить этот промокод?',
      ].join('\n'),
      buildPromoDeleteConfirmKeyboard(promo.id),
    );
  },

  async deletePromoCode(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const promoId = parseIdFromCallback(ctx.callbackQuery?.data, 'admin:promo:delete:confirm:');
    if (!promoId) {
      await ctx.reply('Некорректный промокод.');
      return;
    }

    const deleted = await adminService.deletePromoCode(promoId);
    if (!deleted) {
      await upsertAdminMessage(
        ctx,
        'Промокод не найден или уже удален.',
        buildBackToAdminKeyboard(),
      );
      return;
    }

    await upsertAdminMessage(ctx, `Промокод ${deleted.code} удален.`, buildBackToAdminKeyboard());
  },

  async startManualTopup(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    await deleteCallbackMessage(ctx);
    await ctx.conversation.enter('admin-manual-topup');
  },

  async startFindOrder(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    await deleteCallbackMessage(ctx);
    await ctx.conversation.enter('admin-find-order');
  },

  async approveSbp(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const requestId = parseIdFromCallback(ctx.callbackQuery?.data, 'admin:sbp:approve:');
    if (!requestId) {
      await upsertAdminMessage(ctx, 'Некорректный запрос.', buildBackToAdminKeyboard());
      return;
    }

    await deleteCallbackMessage(ctx);
    await ctx.conversation.enter('admin-approve-sbp-topup', requestId);
  },

  async rejectSbp(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery();
    const requestId = parseIdFromCallback(ctx.callbackQuery?.data, 'admin:sbp:reject:');
    if (!requestId || !ctx.from) {
      await ctx.reply('Некорректный запрос.');
      return;
    }

    try {
      const userId = await adminService.rejectSbpRequest(requestId, BigInt(ctx.from.id));
      await upsertAdminMessage(ctx, `Запрос #${requestId} отклонен.`, buildBackToAdminKeyboard());
      await ctx.api.sendMessage(userId.toString(), 'Ваш запрос на пополнение по СБП был отклонен.');
    } catch (error) {
      await ctx.reply((error as Error).message);
    }
  },

  async handleStaleCreateCategoryCallback(ctx: MyContext): Promise<void> {
    if (!(await ensureAdmin(ctx))) {
      return;
    }

    await ctx.answerCallbackQuery({ text: 'Диалог уже закрыт.' });
    await upsertAdminMessage(
      ctx,
      'Диалог создания товара уже завершен. Нажмите «Добавить товар», чтобы начать заново.',
      buildBackToAdminKeyboard(),
    );
  },
};
