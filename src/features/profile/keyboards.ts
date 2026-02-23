import { InlineKeyboard } from 'grammy';

import type { PurchaseHistoryItem } from './service.js';

const purchaseDateFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

const shorten = (value: string, maxLength: number): string =>
  value.length <= maxLength ? value : `${value.slice(0, maxLength - 3)}...`;

const purchaseLabel = (purchase: PurchaseHistoryItem): string => {
  const date = purchaseDateFormatter.format(purchase.createdAt);
  return `#${purchase.id} ${shorten(purchase.productName, 14)} | ${purchase.price.toFixed(2)} | ${date}`;
};

export const buildProfileKeyboard = (): InlineKeyboard =>
  new InlineKeyboard()
    .text('Пополнить баланс', 'profile:topup')
    .row()
    .text('Ввести промокод', 'profile:promo')
    .row()
    .text('Мои покупки', 'profile:purchases');

export const buildTopupMethodsKeyboard = (isCryptoEnabled: boolean): InlineKeyboard => {
  const keyboard = new InlineKeyboard();

  if (isCryptoEnabled) {
    keyboard.text('CryptoBot', 'profile:topup:crypto').row();
  }

  keyboard.text('СБП (перевод на карту)', 'profile:topup:sbp').row().text('Назад', 'profile:back');
  return keyboard;
};

export const buildSbpSendProofKeyboard = (): InlineKeyboard =>
  new InlineKeyboard().text('Отправить чек', 'profile:sbp:send-proof');

export const buildCryptoInvoiceKeyboard = (invoiceId: number, payUrl: string): InlineKeyboard =>
  new InlineKeyboard()
    .url('Оплатить счет', payUrl)
    .row()
    .text('Проверить оплату', `profile:crypto:check:${invoiceId}`)
    .row()
    .text('Назад', 'profile:back');

export const buildPurchasesKeyboard = (purchases: PurchaseHistoryItem[]): InlineKeyboard => {
  const keyboard = new InlineKeyboard();

  for (const purchase of purchases) {
    keyboard.text(purchaseLabel(purchase), `profile:purchase:view:${purchase.id}`).row();
  }

  keyboard.text('⬅️ В профиль', 'profile:back');
  return keyboard;
};

export const buildPurchaseDetailsKeyboard = (): InlineKeyboard =>
  new InlineKeyboard()
    .text('⬅️ К покупкам', 'profile:purchases')
    .row()
    .text('🏠 В профиль', 'profile:back');
