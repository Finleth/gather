import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { TransactionRollbackError } from 'drizzle-orm';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { DatabaseService } from '../src/database/database.service';
import { users } from '../src/database/schema';

describe('API (e2e)', () => {
  let app: INestApplication;
  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
  });
  afterEach(async () => { await app.close(); });

  it('GET / returns the API health status', () =>
    request(app.getHttpServer()).get('/').expect(200).expect({ status: 'ok', service: 'api' }));

  it('GET /health/db verifies the migrated schema through Drizzle', () =>
    request(app.getHttpServer()).get('/health/db').expect(200).expect({ status: 'ok' }));

  it('allows a shared inbox but enforces case-insensitive username uniqueness', async () => {
    const { db } = app.get(DatabaseService);
    const user = {
      firstName: 'Test', lastName: 'User', email: `${randomUUID()}@example.test`,
      username: randomUUID(), passwordHash: 'fixture',
    };
    await expect(db.transaction(async (tx) => {
      const [saved] = await tx.insert(users).values(user).returning();
      expect(saved).toMatchObject({ ...user, id: expect.any(String), createdAt: expect.any(Date) });
      await tx.insert(users).values({ ...user, username: randomUUID() });
      const duplicates = await tx.insert(users).values({ ...user, username: user.username.toUpperCase() })
        .onConflictDoNothing().returning();
      expect(duplicates).toHaveLength(0);
      tx.rollback();
    })).rejects.toBeInstanceOf(TransactionRollbackError);
  });
});
