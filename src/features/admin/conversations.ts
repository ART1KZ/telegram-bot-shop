import type { Conversation } from '@grammyjs/conversations';
import { Prisma } from '@prisma/client';

import { config } from '../../config.js';
import type { MyContext } from '../../context.js';
import { parsePositiveAmount } from '../../common/utils/amount.js';
import { escapeHtml } from '../../common/utils/html.js';
import { buildBackToAdminKeyboard } from './keyboards.js';
import { adminService } from './service.js';

const CANCEL_COMMAND = '/cancel';

const isCancelled = (value: string): boolean => value.trim() === CANCEL_COMMAND;

const replyAdminDone = async (ctx: MyContext, text: string): Promise<void> => {
  await ctx.reply(text, { reply_markup: buildBackToAdminKeyboard() });
};

const waitForText = async (
  conversation: Conversation<MyContext, MyContext>,
  ctx: MyContext,
  prompt: string,
): Promise<string | null> => {
  await ctx.reply(`${prompt}\nДля отмены введите ${CANCEL_COMMAND}`);
  const input = await conversation.waitFor('message:text');
  const value = input.msg.text.trim();
  if (isCancelled(value)) {
    await replyAdminDone(ctx, 'Операция отменена.');
    return null;
  }

  return value;
};

const parsePositiveInteger = (value: string): number | null => {
  const parsed = Number(value.trim());
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
};

const parseTelegramId = (value: string): bigint | null => {
  const trimmed = value.trim();
  if (!/^\d+$/u.test(trimmed)) {
    return null;
  }

  try {
    const parsed = BigInt(trimmed);
    if (parsed <= 0n) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

const parseOrderId = (value: string): number | null => {
  const raw = value.trim().replace(/^#/u, '');
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }

  return parsed;
};

const loadTextFile = async (ctx: MyContext, fileId: string): Promise<string> => {
  const file = await ctx.api.getFile(fileId);
  if (!file.file_path) {
    throw new Error('Не удалось получить путь к файлу.');
  }

  const response = await fetch(
    `https://api.telegram.org/file/bot${config.BOT_TOKEN}/${file.file_path}`,
  );
  if (!response.ok) {
    throw new Error(`Не удалось скачать файл: ${response.status}`);
  }

  return await response.text();
};

const toStockLines = (rawContent: string): string[] =>
  rawContent
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

const parseCreateProductPayload = (
  rawText: string,
): {
  categoryName: string;
  productName: string;
  price: number;
  description?: string;
  lots: string[];
} | null => {
  const lines = rawText.split(/\r?\n/u);
  const firstLine = lines[0]?.trim();
  if (!firstLine) {
    return null;
  }

  const parts = firstLine
    .split('|')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);

  if (parts.length < 3) {
    return null;
  }

  const [categoryName, productName, priceTextRaw, ...descriptionParts] = parts;
  if (!categoryName || !productName || !priceTextRaw) {
    return null;
  }

  const price = parsePositiveAmount(priceTextRaw);
  if (!price) {
    return null;
  }

  const descriptionRaw = descriptionParts.join('|').trim();
  const lots = toStockLines(lines.slice(1).join('\n')).filter((line) => line !== '-');

  const base = {
    categoryName,
    productName,
    price,
    lots,
  };

  if (descriptionRaw.length === 0) {
    return base;
  }

  return {
    ...base,
    description: descriptionRaw,
  };
};

export const createProductConversation = async (
  conversation: Conversation<MyContext, MyContext>,
  ctx: MyContext,
): Promise<void> => {
  await ctx.reply(
    [
      'Отправьте товар одним сообщением.',
      'Формат первой строки: Категория | Название товара | Цена | Описание (необязательно)',
      'Со 2-й строки (необязательно): лоты, по 1 строке = 1 лот.',
      '',
      'Пример:',
      'Аккаунты | Steam RU | 199.99 | Гарантия 24 часа',
      'login:pass:email',
      'login2:pass2:email2',
      '',
      `Для отмены введите ${CANCEL_COMMAND}`,
    ].join('\n'),
  );

  const messageCtx = await conversation.waitFor('message:text');
  const textMessage = messageCtx.msg.text.trim();
  if (isCancelled(textMessage)) {
    await replyAdminDone(ctx, 'Операция отменена.');
    return;
  }

  const payload = parseCreateProductPayload(textMessage);
  if (!payload) {
    await replyAdminDone(
      ctx,
      'Не удалось разобрать сообщение. Нужен формат: Категория | Товар | Цена | Описание(опц).',
    );
    return;
  }

  const productInput = {
    categoryName: payload.categoryName,
    name: payload.productName,
    price: payload.price,
    ...(payload.description ? { description: payload.description } : {}),
  };

  const product = await adminService.createProduct(productInput);

  const insertedLots =
    payload.lots.length > 0 ? await adminService.addStock(product.id, payload.lots) : 0;

  await replyAdminDone(
    ctx,
    [
      product.created
        ? `Товар "${product.name}" создан.`
        : `Товар "${product.name}" уже существовал, цена/описание обновлены.`,
      `Добавлено лотов: ${insertedLots}.`,
    ].join('\n'),
  );
};

export const editProductConversation = async (
  conversation: Conversation<MyContext, MyContext>,
  ctx: MyContext,
  productId: number,
): Promise<void> => {
  const categoryName = await waitForText(
    conversation,
    ctx,
    'Введите новое название категории или "-" чтобы оставить текущее:',
  );
  if (!categoryName) {
    return;
  }

  const productName = await waitForText(
    conversation,
    ctx,
    'Введите новое название товара или "-" чтобы оставить текущее:',
  );
  if (!productName) {
    return;
  }

  const priceText = await waitForText(
    conversation,
    ctx,
    'Введите новую цену или "-" чтобы оставить текущую:',
  );
  if (!priceText) {
    return;
  }

  let price: number | undefined;
  if (priceText !== '-') {
    const parsed = parsePositiveAmount(priceText);
    if (!parsed) {
      await replyAdminDone(ctx, 'Некорректная цена.');
      return;
    }
    price = parsed;
  }

  const description = await waitForText(
    conversation,
    ctx,
    'Введите новое описание или "-" чтобы оставить текущее:',
  );
  if (!description) {
    return;
  }

  const patch: {
    categoryName?: string;
    name?: string;
    price?: number;
    description?: string;
  } = {};

  if (categoryName !== '-') {
    patch.categoryName = categoryName.trim();
  }

  if (productName !== '-') {
    patch.name = productName.trim();
  }

  if (price !== undefined) {
    patch.price = price;
  }

  if (description !== '-') {
    patch.description = description.trim();
  }

  if (!patch.categoryName && !patch.name && patch.price === undefined && !patch.description) {
    await replyAdminDone(ctx, 'Нечего обновлять.');
    return;
  }

  try {
    await adminService.updateProduct(productId, patch);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      await replyAdminDone(
        ctx,
        'Товар с таким названием уже есть в этой категории. Изменения не сохранены.',
      );
      return;
    }

    throw error;
  }

  await replyAdminDone(ctx, 'Товар успешно обновлен.');
};

export const uploadStockConversation = async (
  conversation: Conversation<MyContext, MyContext>,
  ctx: MyContext,
  productId: number,
): Promise<void> => {
  await ctx.reply(
    `Отправьте текст со списком лотов (каждая строка = 1 запись) или .txt файл.\nДля отмены: ${CANCEL_COMMAND}`,
  );

  const messageCtx = await conversation.wait();
  const textMessage = messageCtx.msg?.text;
  const documentMessage = messageCtx.msg?.document;

  if (textMessage && isCancelled(textMessage)) {
    await replyAdminDone(ctx, 'Операция отменена.');
    return;
  }

  let rawContent: string;
  if (textMessage) {
    rawContent = textMessage;
  } else if (documentMessage) {
    rawContent = await loadTextFile(ctx, documentMessage.file_id);
  } else {
    await replyAdminDone(ctx, 'Нужно отправить текст или .txt файл.');
    return;
  }

  const inserted = await adminService.addStock(productId, toStockLines(rawContent));
  await replyAdminDone(ctx, `Готово. Добавлено ${inserted} записей в stock.`);
};

export const editLotConversation = async (
  conversation: Conversation<MyContext, MyContext>,
  ctx: MyContext,
  lotId: number,
): Promise<void> => {
  const lot = await adminService.getStockItem(lotId);
  if (!lot) {
    await replyAdminDone(ctx, 'Лот не найден или уже удален.');
    return;
  }

  await ctx.reply(
    [
      `Лот #${lot.id}`,
      `Товар: ${lot.productName}`,
      `Категория: ${lot.categoryName}`,
      '',
      `<pre>${escapeHtml(lot.content)}</pre>`,
    ].join('\n'),
    { parse_mode: 'HTML' },
  );

  await ctx.reply(
    `Отправьте новый текст лота.\nОтправьте "-" чтобы удалить лот.\nДля отмены: ${CANCEL_COMMAND}`,
  );

  const messageCtx = await conversation.wait();
  const textMessage = messageCtx.msg?.text;
  const documentMessage = messageCtx.msg?.document;

  if (textMessage && isCancelled(textMessage)) {
    await replyAdminDone(ctx, 'Операция отменена.');
    return;
  }

  if (textMessage?.trim() === '-') {
    await adminService.deleteStockItem(lotId);
    await replyAdminDone(ctx, `Лот #${lotId} удален.`);
    return;
  }

  let newContent: string | null = null;
  if (textMessage) {
    newContent = textMessage.trim();
  } else if (documentMessage) {
    newContent = (await loadTextFile(ctx, documentMessage.file_id)).trim();
  }

  if (!newContent) {
    await replyAdminDone(ctx, 'Нужен текст лота или .txt файл.');
    return;
  }

  await adminService.updateStockItem(lotId, newContent);
  await replyAdminDone(ctx, `Лот #${lotId} обновлен.`);
};

export const createPromoConversation = async (
  conversation: Conversation<MyContext, MyContext>,
  ctx: MyContext,
): Promise<void> => {
  const code = await waitForText(conversation, ctx, 'Введите название промокода:');
  if (!code) {
    return;
  }

  const amountText = await waitForText(conversation, ctx, 'Введите сумму начисления в рублях:');
  if (!amountText) {
    return;
  }

  const amount = parsePositiveAmount(amountText);
  if (!amount) {
    await replyAdminDone(ctx, 'Некорректная сумма.');
    return;
  }

  const activationsText = await waitForText(conversation, ctx, 'Введите количество активаций:');
  if (!activationsText) {
    return;
  }

  const activations = parsePositiveInteger(activationsText);
  if (!activations) {
    await replyAdminDone(ctx, 'Некорректное количество активаций.');
    return;
  }

  await adminService.createPromoCode(code, amount, activations);
  await replyAdminDone(ctx, 'Промокод создан.');
};

export const manualTopupConversation = async (
  conversation: Conversation<MyContext, MyContext>,
  ctx: MyContext,
): Promise<void> => {
  const userIdText = await waitForText(
    conversation,
    ctx,
    'Введите Telegram ID пользователя, которому нужно выдать баланс:',
  );
  if (!userIdText) {
    return;
  }

  const userId = parseTelegramId(userIdText);
  if (!userId) {
    await replyAdminDone(ctx, 'Некорректный Telegram ID. Нужны только цифры.');
    return;
  }

  const user = await adminService.findUserByTelegramId(userId);
  if (!user) {
    await replyAdminDone(
      ctx,
      'Пользователь с таким ID не найден. Он должен хотя бы один раз запустить бота.',
    );
    return;
  }

  const amountText = await waitForText(conversation, ctx, 'Введите сумму зачисления в рублях:');
  if (!amountText) {
    return;
  }

  const amount = parsePositiveAmount(amountText);
  if (!amount) {
    await replyAdminDone(ctx, 'Некорректная сумма.');
    return;
  }

  const result = await adminService.grantBalanceManually(user.id, amount);
  await replyAdminDone(
    ctx,
    [
      'Баланс успешно выдан вручную.',
      `Пользователь: ${user.id.toString()} (${user.username ? `@${user.username}` : 'без username'})`,
      `Зачислено: ${amount.toFixed(2)} RUB`,
      `Новый баланс: ${result.newBalance.toFixed(2)} RUB`,
    ].join('\n'),
  );

  try {
    await ctx.api.sendMessage(
      user.id.toString(),
      `Администратор зачислил вам ${amount.toFixed(2)} RUB. Текущий баланс: ${result.newBalance.toFixed(2)} RUB.`,
    );
  } catch {
    // User may block the bot; balance was still credited successfully.
  }
};

export const addAdminConversation = async (
  conversation: Conversation<MyContext, MyContext>,
  ctx: MyContext,
): Promise<void> => {
  if (!ctx.from) {
    return;
  }

  const adminIdText = await waitForText(
    conversation,
    ctx,
    'Введите Telegram ID пользователя, которого нужно сделать админом:',
  );
  if (!adminIdText) {
    return;
  }

  const telegramId = parseTelegramId(adminIdText);
  if (!telegramId) {
    await replyAdminDone(ctx, 'Некорректный Telegram ID. Нужны только цифры.');
    return;
  }

  const result = await adminService.addAdmin(telegramId, BigInt(ctx.from.id));
  if (result === 'ROOT') {
    await replyAdminDone(ctx, 'Этот ID уже root-админ.');
    return;
  }

  if (result === 'ALREADY_EXISTS') {
    await replyAdminDone(ctx, 'Этот пользователь уже в списке админов.');
    return;
  }

  const knownUser = await adminService.findUserByTelegramId(telegramId);
  await replyAdminDone(
    ctx,
    [
      'Админ успешно добавлен.',
      `ID: ${telegramId.toString()}`,
      `Username: ${knownUser?.username ? `@${knownUser.username}` : 'неизвестен (еще не писал боту)'}`,
    ].join('\n'),
  );
};

export const findOrderConversation = async (
  conversation: Conversation<MyContext, MyContext>,
  ctx: MyContext,
): Promise<void> => {
  const orderIdText = await waitForText(conversation, ctx, 'Введите номер заказа (можно с #):');
  if (!orderIdText) {
    return;
  }

  const orderId = parseOrderId(orderIdText);
  if (!orderId) {
    await replyAdminDone(ctx, 'Некорректный номер заказа.');
    return;
  }

  const order = await adminService.findOrderById(orderId);
  if (!order) {
    await replyAdminDone(ctx, `Заказ #${orderId} не найден.`);
    return;
  }

  const orderDateFormatter = new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  await ctx.reply(
    [
      `🧾 Заказ #${order.id}`,
      `Пользователь: ${order.userId.toString()} (${order.username ? `@${order.username}` : 'без username'})`,
      `Товар: ${order.productName} (#${order.productId})`,
      `Цена: ${order.price.toFixed(2)} RUB`,
      `Дата: ${orderDateFormatter.format(order.createdAt)}`,
      '',
      'Выданный лот:',
      `<pre>${escapeHtml(order.content)}</pre>`,
    ].join('\n'),
    {
      parse_mode: 'HTML',
      reply_markup: buildBackToAdminKeyboard(),
    },
  );
};

export const approveSbpTopupConversation = async (
  conversation: Conversation<MyContext, MyContext>,
  ctx: MyContext,
  requestId: number,
): Promise<void> => {
  if (!ctx.from) {
    return;
  }

  const amountText = await waitForText(
    conversation,
    ctx,
    `Введите сумму для выдачи по запросу #${requestId}:`,
  );
  if (!amountText) {
    return;
  }

  const amount = parsePositiveAmount(amountText);
  if (!amount) {
    await replyAdminDone(ctx, 'Некорректная сумма.');
    return;
  }

  const userId = await adminService.approveSbpRequest(requestId, amount, BigInt(ctx.from.id));
  await replyAdminDone(ctx, `Баланс по запросу #${requestId} выдан (${amount.toFixed(2)} RUB).`);
  await ctx.api.sendMessage(
    userId.toString(),
    `Ваше пополнение по СБП подтверждено. Зачислено ${amount.toFixed(2)} RUB.`,
  );
};
