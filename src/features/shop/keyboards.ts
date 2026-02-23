import { InlineKeyboard } from 'grammy';

import type { CategoryListItem, ProductListItem } from './service.js';

export const buildCategoriesKeyboard = (categories: CategoryListItem[]): InlineKeyboard => {
  const keyboard = new InlineKeyboard();

  for (const category of categories) {
    keyboard
      .text(`${category.name} | ${category.stockCount} шт.`, `shop:category:${category.id}`)
      .row();
  }

  keyboard.text('🏠 В меню', 'shop:to-menu');
  return keyboard;
};

export const buildProductsKeyboard = (products: ProductListItem[]): InlineKeyboard => {
  const keyboard = new InlineKeyboard();

  for (const product of products) {
    keyboard
      .text(
        `${product.name} | ${product.price.toFixed(2)} RUB | ${product.stockCount} шт.`,
        `shop:product:${product.id}`,
      )
      .row();
  }

  keyboard.text('⬅️ К категориям', 'shop:back-categories').row().text('🏠 В меню', 'shop:to-menu');
  return keyboard;
};

export const buildProductActionsKeyboard = (product: ProductListItem): InlineKeyboard =>
  buildProductActionsKeyboardWithQuantity(product, 1);

export const buildProductActionsKeyboardWithQuantity = (
  product: ProductListItem,
  quantity: number,
): InlineKeyboard => {
  const safeQuantity = Math.max(1, Math.min(quantity, Math.max(product.stockCount, 1)));
  const total = product.price * safeQuantity;

  return new InlineKeyboard()
    .text('➖', `shop:qty:dec:${product.id}:${safeQuantity}`)
    .text(`${safeQuantity} шт.`, `shop:qty:none:${product.id}:${safeQuantity}`)
    .text('➕', `shop:qty:inc:${product.id}:${safeQuantity}`)
    .row()
    .text(`✅ Купить за ${total.toFixed(2)} RUB`, `shop:buy-confirm:${product.id}:${safeQuantity}`)
    .row()
    .text('⬅️ К товарам', `shop:category:${product.categoryId}`)
    .row()
    .text('⬅️ К категориям', 'shop:back-categories')
    .row()
    .text('🏠 В меню', 'shop:to-menu');
};

export const buildCatalogActionsKeyboard = (): InlineKeyboard =>
  new InlineKeyboard()
    .text('⬅️ К категориям', 'shop:back-categories')
    .row()
    .text('🏠 В меню', 'shop:to-menu');

export const buildCategoriesActionsKeyboard = (): InlineKeyboard =>
  new InlineKeyboard().text('🏠 В меню', 'shop:to-menu');
