import { PrismaBetterSqlite3 } from '@prisma/adapter-better-sqlite3';
import { PrismaClient } from '@prisma/client';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set');
}

const normalizedDatabaseUrl =
  databaseUrl.startsWith('file:./') && !databaseUrl.startsWith('file:./prisma/')
    ? `file:./prisma/${databaseUrl.slice('file:./'.length)}`
    : databaseUrl;

const adapter = new PrismaBetterSqlite3(
  { url: normalizedDatabaseUrl },
  // Keep old Prisma SQLite timestamp format to avoid data compatibility issues.
  { timestampFormat: 'unixepoch-ms' },
);

export const prisma = new PrismaClient({ adapter });

const bootstrapSql = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id BIGINT NOT NULL PRIMARY KEY,
  username TEXT,
  balance REAL NOT NULL DEFAULT 0,
  has_accepted_rules BOOLEAN NOT NULL DEFAULT false,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS admins (
  id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  telegram_id BIGINT NOT NULL UNIQUE,
  added_by BIGINT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS categories (
  id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS products (
  id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  price REAL NOT NULL,
  description TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT products_category_id_fkey FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS stock (
  id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  product_id INTEGER NOT NULL,
  content TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT stock_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS promo_codes (
  id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  amount REAL NOT NULL,
  activations_left INTEGER NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS promo_code_activations (
  id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  promo_code_id INTEGER NOT NULL,
  user_id BIGINT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT promo_code_activations_promo_code_id_fkey FOREIGN KEY (promo_code_id) REFERENCES promo_codes(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT promo_code_activations_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  user_id BIGINT NOT NULL,
  product_id INTEGER NOT NULL,
  price REAL NOT NULL,
  content TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT purchases_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT purchases_product_id_fkey FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS crypto_invoices (
  id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  user_id BIGINT NOT NULL,
  invoice_id INTEGER NOT NULL UNIQUE,
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  paid_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT crypto_invoices_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT crypto_invoices_status_check CHECK (status IN ('PENDING', 'PAID', 'EXPIRED'))
);

CREATE TABLE IF NOT EXISTS sbp_topup_requests (
  id INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
  user_id BIGINT NOT NULL,
  screenshot_file_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING',
  amount REAL,
  approved_by BIGINT,
  rejected_by BIGINT,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT sbp_topup_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT sbp_topup_requests_status_check CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED'))
);

CREATE UNIQUE INDEX IF NOT EXISTS products_category_id_name_key ON products(category_id, name);
CREATE UNIQUE INDEX IF NOT EXISTS promo_code_activations_promo_code_id_user_id_key ON promo_code_activations(promo_code_id, user_id);

CREATE INDEX IF NOT EXISTS admins_telegram_id_idx ON admins(telegram_id);
CREATE INDEX IF NOT EXISTS products_category_id_idx ON products(category_id);
CREATE INDEX IF NOT EXISTS stock_product_id_idx ON stock(product_id);
CREATE INDEX IF NOT EXISTS promo_code_activations_user_id_idx ON promo_code_activations(user_id);
CREATE INDEX IF NOT EXISTS purchases_user_id_idx ON purchases(user_id);
CREATE INDEX IF NOT EXISTS purchases_product_id_idx ON purchases(product_id);
CREATE INDEX IF NOT EXISTS crypto_invoices_user_id_idx ON crypto_invoices(user_id);
CREATE INDEX IF NOT EXISTS sbp_topup_requests_user_id_idx ON sbp_topup_requests(user_id);
CREATE INDEX IF NOT EXISTS sbp_topup_requests_status_idx ON sbp_topup_requests(status);
`;

const ensureDatabaseSchema = async (): Promise<void> => {
  const statements = bootstrapSql
    .split(';')
    .map((statement) => statement.trim())
    .filter((statement) => statement.length > 0);

  for (const statement of statements) {
    await prisma.$executeRawUnsafe(statement);
  }
};

export const connectDatabase = async (): Promise<void> => {
  await prisma.$connect();
  await ensureDatabaseSchema();
};

export const disconnectDatabase = async (): Promise<void> => {
  await prisma.$disconnect();
};
