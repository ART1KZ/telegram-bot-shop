import 'dotenv/config';
import { defineConfig } from 'prisma/config';

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL is not set');
}

const normalizedDatabaseUrl =
  databaseUrl.startsWith('file:./') && !databaseUrl.startsWith('file:./prisma/')
    ? `file:./prisma/${databaseUrl.slice('file:./'.length)}`
    : databaseUrl;

export default defineConfig({
  schema: 'prisma/schema.prisma',
  datasource: {
    url: normalizedDatabaseUrl,
  },
});
