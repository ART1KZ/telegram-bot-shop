import { z } from 'zod';

const booleanFromEnv = z.union([z.boolean(), z.string()]).transform((value, context) => {
  if (typeof value === 'boolean') {
    return value;
  }

  const normalized = value.trim().toLowerCase();
  if (['true', '1', 'yes', 'y', 'on'].includes(normalized)) {
    return true;
  }

  if (['false', '0', 'no', 'n', 'off', ''].includes(normalized)) {
    return false;
  }

  context.addIssue({
    code: z.ZodIssueCode.custom,
    message: 'Expected a boolean value (true/false).',
  });
  return z.NEVER;
});

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  BOT_TOKEN: z.string().min(1),
  DATABASE_URL: z.string().min(1).default('file:./dev.db'),
  ADMIN_TELEGRAM_ID: z.coerce.number().int().positive(),
  REQUIRED_CHANNEL: z.string().min(1).default('@wakyshopv'),
  DISABLE_SUBSCRIPTION_CHECK: booleanFromEnv.default(false),
  CHANNEL_URL: z.string().url().default('https://t.me/wakyshopv'),
  FINDS_CHANNEL_URL: z.string().url().default('https://t.me/WakyShopFinds'),
  CHAT_URL: z.string().url().default('https://t.me/+RMbfA3JkpX40Njc0'),
  SUPPORT_USERNAME: z.string().min(1).default('@wakyshopsupport'),
  SBP_REQUISITES: z.string().min(1),
  CRYPTO_PAY_TOKEN: z.string().min(1).optional(),
  CRYPTO_PAY_API_URL: z.string().url().default('https://pay.crypt.bot/api'),
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  const errors = result.error.issues
    .map(({ path, message }) => `  - ${path.join('.') || 'env'}: ${message}`)
    .join('\n');
  throw new Error(`Environment validation failed:\n${errors}`);
}

export const config = result.data;
export type Config = typeof config;
