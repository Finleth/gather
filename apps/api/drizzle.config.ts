import { defineConfig } from 'drizzle-kit';
import { databaseUrl } from './src/database/database-url';

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/database/schema.ts',
  out: './drizzle',
  dbCredentials: { url: databaseUrl() },
});
