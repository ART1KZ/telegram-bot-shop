import { InlineKeyboard } from 'grammy';

import type {
  AdminListItem,
  CategoryForAdmin,
  PendingSbpRequestForAdmin,
  PromoCodeForAdmin,
  ProductWithStock,
  StockItemForAdmin,
} from './service.js';

export const buildAdminMenuKeyboard = (): InlineKeyboard =>
  new InlineKeyboard()
    .text('🛍 Товары', 'admin:entity:products')
    .text('💳 Платежи', 'admin:entity:payments')
    .row()
    .text('🎟 Промокоды', 'admin:entity:promos')
    .text('👥 Админы', 'admin:admins')
    .row()
    .text('📊 Статистика', 'admin:stats');

export const buildProductsMenuKeyboard = (): InlineKeyboard =>
  new InlineKeyboard()
    .text('➕ Создать товар', 'admin:add-product')
    .text('✏️ Изменить товар', 'admin:edit-product')
    .row()
    .text('🗑 Удалить товар', 'admin:delete-product')
    .row()
    .text('📦 Пополнить лоты', 'admin:stock')
    .text('🧩 Редактировать лоты', 'admin:lots')
    .row()
    .text('⬅️ В админку', 'admin:menu');

export const buildPaymentsMenuKeyboard = (): InlineKeyboard =>
  new InlineKeyboard()
    .text('🧾 Заявки СБП', 'admin:sbp:requests')
    .text('💸 Выдать баланс', 'admin:manual-topup')
    .row()
    .text('🔎 Найти заказ', 'admin:find-order')
    .row()
    .text('⬅️ В админку', 'admin:menu');

export const buildPromosMenuKeyboard = (): InlineKeyboard =>
  new InlineKeyboard()
    .text('➕ Создать промокод', 'admin:create-promo')
    .text('🗑 Удалить промокод', 'admin:promo:delete')
    .row()
    .text('⬅️ В админку', 'admin:menu');

export const buildProductSelectKeyboard = (
  products: ProductWithStock[],
  callbackPrefix:
    | 'admin:edit-product:select'
    | 'admin:stock:select'
    | 'admin:lots:product'
    | 'admin:delete-product:select',
): InlineKeyboard => {
  const keyboard = new InlineKeyboard();

  for (const product of products) {
    keyboard
      .text(
        `${product.name} | ${product.stockCount > 0 ? `${product.stockCount} шт.` : '0 шт.'}`,
        `${callbackPrefix}:${product.id}`,
      )
      .row();
  }

  keyboard.text('⬅️ Назад', 'admin:menu');
  return keyboard;
};

export const buildCategorySelectKeyboard = (categories: CategoryForAdmin[]): InlineKeyboard => {
  const keyboard = new InlineKeyboard();

  for (const category of categories) {
    keyboard
      .text(
        `${category.name} (${category.productsCount})`,
        `admin:create-product:category:${category.id}`,
      )
      .row();
  }

  keyboard.text('➕ Новая категория', 'admin:create-product:category:new').row();
  keyboard.text('❌ Отмена', 'admin:create-product:category:cancel');
  return keyboard;
};

export const buildBackToAdminKeyboard = (): InlineKeyboard =>
  new InlineKeyboard().text('⬅️ В админку', 'admin:menu');

export const buildDeleteProductConfirmKeyboard = (productId: number): InlineKeyboard =>
  new InlineKeyboard()
    .text('🗑 Да, удалить', `admin:delete-product:confirm:${productId}`)
    .row()
    .text('⬅️ К списку товаров', 'admin:delete-product')
    .row()
    .text('⬅️ В админку', 'admin:menu');

const stockPreview = (content: string): string => {
  const singleLine = content.replace(/\s+/g, ' ').trim();
  if (singleLine.length <= 24) {
    return singleLine;
  }

  return `${singleLine.slice(0, 21)}...`;
};

export const buildStockItemsKeyboard = (
  stockItems: StockItemForAdmin[],
  options: {
    productId: number;
    currentPage: number;
    totalPages: number;
  },
): InlineKeyboard => {
  const keyboard = new InlineKeyboard();

  for (const item of stockItems) {
    keyboard.text(`#${item.id} ${stockPreview(item.content)}`, `admin:lots:item:${item.id}`).row();
  }

  if (options.totalPages > 1) {
    if (options.currentPage > 1) {
      keyboard.text(
        '⬅️ Пред.',
        `admin:lots:product:${options.productId}:page:${options.currentPage - 1}`,
      );
    }
    if (options.currentPage < options.totalPages) {
      keyboard.text(
        'След. ➡️',
        `admin:lots:product:${options.productId}:page:${options.currentPage + 1}`,
      );
    }
    keyboard.row();
  }

  keyboard.text('⬅️ К товарам', 'admin:lots').row();
  keyboard.text('🏠 В админку', 'admin:menu');
  return keyboard;
};

const sbpDateFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

const trimUsername = (username: string | null): string => {
  if (!username) {
    return 'без username';
  }
  return username.length <= 12 ? `@${username}` : `@${username.slice(0, 9)}...`;
};

export const buildPendingSbpRequestsKeyboard = (
  requests: PendingSbpRequestForAdmin[],
): InlineKeyboard => {
  const keyboard = new InlineKeyboard();

  for (const request of requests) {
    keyboard
      .text(
        `#${request.id} ${trimUsername(request.username)} | ${sbpDateFormatter.format(request.createdAt)}`,
        `admin:sbp:request:${request.id}`,
      )
      .row();
  }

  keyboard.text('⬅️ Назад', 'admin:menu');
  return keyboard;
};

export const buildSbpRequestActionsKeyboard = (requestId: number): InlineKeyboard =>
  new InlineKeyboard()
    .text('✅ Выдать баланс', `admin:sbp:approve:${requestId}`)
    .row()
    .text('❌ Отклонить', `admin:sbp:reject:${requestId}`)
    .row()
    .text('⬅️ К заявкам', 'admin:sbp:requests')
    .row()
    .text('🏠 В админку', 'admin:menu');

export const buildPromoDeleteSelectKeyboard = (promoCodes: PromoCodeForAdmin[]): InlineKeyboard => {
  const keyboard = new InlineKeyboard();

  for (const promo of promoCodes) {
    keyboard
      .text(
        `${promo.code} | ${promo.amount.toFixed(2)} RUB | ${promo.activationsLeft}`,
        `admin:promo:delete:select:${promo.id}`,
      )
      .row();
  }

  keyboard.text('⬅️ Назад', 'admin:menu');
  return keyboard;
};

export const buildPromoDeleteConfirmKeyboard = (promoId: number): InlineKeyboard =>
  new InlineKeyboard()
    .text('🗑 Да, удалить', `admin:promo:delete:confirm:${promoId}`)
    .row()
    .text('⬅️ К списку', 'admin:promo:delete')
    .row()
    .text('🏠 В админку', 'admin:menu');

export const buildAdminsMenuKeyboard = (): InlineKeyboard =>
  new InlineKeyboard()
    .text('➕ Добавить админа', 'admin:admins:add')
    .row()
    .text('📋 Список админов', 'admin:admins:list')
    .row()
    .text('⬅️ В админку', 'admin:menu');

const trimAdminLabel = (value: string): string =>
  value.length <= 22 ? value : `${value.slice(0, 19)}...`;

export const buildAdminsListKeyboard = (admins: AdminListItem[]): InlineKeyboard => {
  const keyboard = new InlineKeyboard();

  for (const admin of admins) {
    const name = admin.username ? `@${admin.username}` : admin.telegramId.toString();
    const rootTag = admin.isRoot ? ' (root)' : '';
    const label = trimAdminLabel(`${name}${rootTag}`);
    if (admin.isRoot) {
      keyboard.text(label, 'admin:admins:root-info').row();
      continue;
    }

    keyboard.text(`❌ ${label}`, `admin:admins:remove:${admin.telegramId.toString()}`).row();
  }

  keyboard.text('⬅️ Назад', 'admin:admins');
  return keyboard;
};
