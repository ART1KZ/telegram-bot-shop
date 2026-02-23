import { Keyboard } from 'grammy';

export const buildMainMenuKeyboard = (): Keyboard =>
  new Keyboard()
    .text('🍪Купить')
    .text('👤Профиль')
    .row()
    .text('💡Информация')
    .row()
    .text('✨Прислать свою находку✨')
    .row()
    .text('📜Правила')
    .resized();
