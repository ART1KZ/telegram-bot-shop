import { config } from '../../config.js';

export const menuService = {
  getWelcomeText(): string {
    return `🛍️Вот ссылка на наш канал:
${config.CHANNEL_URL}

🎁Канал с находками:
${config.FINDS_CHANNEL_URL}

🍪И наш чат:
${config.CHAT_URL}

‼️Обязательно прочитайте правила перед использованием, так как это очень важно.`;
  },
};
