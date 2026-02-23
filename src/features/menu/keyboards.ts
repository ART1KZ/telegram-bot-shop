import { InlineKeyboard } from 'grammy';

import { config } from '../../config.js';

export const buildInfoKeyboard = (): InlineKeyboard =>
  new InlineKeyboard().url('Поддержка', `https://t.me/${config.SUPPORT_USERNAME.replace('@', '')}`);
