import { InlineKeyboard } from 'grammy';

import { config } from '../../config.js';

export const buildSubscribeKeyboard = (): InlineKeyboard =>
  new InlineKeyboard()
    .url('Ссылка на мой канал', config.CHANNEL_URL)
    .row()
    .text('Проверить', 'onb:check-sub');

export const buildAcceptRulesKeyboard = (): InlineKeyboard =>
  new InlineKeyboard().text('Я все прочитал и согласен с правилами', 'onb:accept-rules');
