import { Logger, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from './database.service';

describe('DatabaseService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('handles idle connection errors without crashing the API', async () => {
    const database = new DatabaseService();
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    expect(() => database.db.$client.emit('error', new Error('connection lost'))).not.toThrow();
    expect(log).toHaveBeenCalled();
    await database.onModuleDestroy();
  });

  it('reports an unavailable database without exposing connection details', async () => {
    const database = new DatabaseService();
    jest.spyOn(database.db, 'select').mockImplementation(() => {
      throw new Error('private connection details');
    });
    await expect(database.checkHealth()).rejects.toThrow(ServiceUnavailableException);
    await database.onModuleDestroy();
  });

  it('closes its pool on shutdown', async () => {
    const database = new DatabaseService();
    const end = jest.spyOn(database.db.$client, 'end');
    await database.onModuleDestroy();
    expect(end).toHaveBeenCalledTimes(1);
  });
});
