import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { databaseUrl } from './database/database-url';
import { DatabaseService } from './database/database.service';

const original = process.env;
beforeEach(() => {
  process.env = { ...original, NODE_ENV: 'production' };
});
afterEach(() => { process.env = original; });

it('routes /api unchanged to Nest before the Next.js catch-all', () => {
  const config = JSON.parse(readFileSync(resolve(__dirname, '../../../vercel.json'), 'utf8'));
  expect(config.services.api.root).toBe('apps/api');
  expect(config.services.web.root).toBe('apps/web');
  expect(config.rewrites).toEqual([
    { source: '/api/(.*)', destination: { service: 'api' } },
    { source: '/(.*)', destination: { service: 'web' } },
  ]);
});

it('uses a bounded runtime pool and prefers the direct URL only for migrations', () => {
  process.env.DATABASE_URL = 'postgresql://pool.example.test/gather';
  process.env.DATABASE_URL_UNPOOLED = 'postgresql://direct.example.test/gather';
  expect(databaseUrl()).toBe(process.env.DATABASE_URL);
  const config = jest.requireActual('../drizzle.config').default;
  expect(config.dbCredentials.url).toBe(process.env.DATABASE_URL_UNPOOLED);
  const database = new DatabaseService();
  expect(database.db.$client.options.max).toBeLessThanOrEqual(4);
  return database.onModuleDestroy();
});

it('never falls back to local database credentials in production', () => {
  delete process.env.DATABASE_URL;
  expect(() => databaseUrl()).toThrow(/DATABASE_URL/);
});
