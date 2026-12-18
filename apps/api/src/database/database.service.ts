import { Injectable, Logger, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { databaseUrl } from './database-url';
import * as schema from './schema';

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly pool = new Pool({
    connectionString: databaseUrl(),
    max: 4,
    connectionTimeoutMillis: 10000,
  });
  readonly db = drizzle(this.pool, { schema });

  constructor() {
    const logger = new Logger(DatabaseService.name);
    this.pool.on('error', (error) => logger.error('Idle Postgres connection failed', error.stack));
  }

  async checkHealth() {
    try {
      await this.db.select({ id: schema.users.id }).from(schema.users).limit(1);
      return { status: 'ok' };
    } catch {
      throw new ServiceUnavailableException('Database unavailable');
    }
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}

export type Database = DatabaseService['db'];
export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
