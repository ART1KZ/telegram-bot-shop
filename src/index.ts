import { config } from './config.js';
import { createBot } from './bot.js';
import { connectDatabase, disconnectDatabase } from './db/prisma.js';

const bot = createBot();

const start = async (): Promise<void> => {
  await connectDatabase();

  bot.catch((error) => {
    console.error('[bot] uncaught bot error:', error.error);
  });

  await bot.start({
    allowed_updates: ['message', 'callback_query'],
    onStart: (botInfo) => {
      console.warn(`[startup] bot @${botInfo.username} started (${config.NODE_ENV})`);
    },
  });
};

let shuttingDown = false;

const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;
  console.warn(`[shutdown] received ${signal}, stopping bot...`);

  await bot.stop();
  await disconnectDatabase();
  process.exit(0);
};

void start().catch(async (error: unknown) => {
  console.error('[startup] failed to start bot:', error);
  await disconnectDatabase();
  process.exit(1);
});

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});
