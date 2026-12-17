import { readFileSync } from 'node:fs';
import { ZodError } from 'zod';
import { AlreadyInitialized, bootstrapAdmin } from './accounts/bootstrap';
import { DatabaseService } from './database/database.service';

async function run() {
  const database = new DatabaseService();
  try {
    const input = JSON.parse(readFileSync(0, 'utf8'));
    const admin = await bootstrapAdmin(database.db, input);
    console.log('Created initial admin', admin.id);
  } finally {
    await database.onModuleDestroy();
  }
}

run().catch(error => {
  if (error instanceof AlreadyInitialized) console.error('Workspace already initialized.');
  else if (error instanceof SyntaxError || error instanceof ZodError) {
    console.error('Expected JSON on stdin with firstName, lastName, email, username and password (8–256 characters).');
  } else console.error('Admin setup failed. Check database configuration and migrations.');
  process.exitCode = 1;
});
