import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { settings } from '../database/schema';

@Injectable()
export class SettingsService {
  constructor(private readonly database: DatabaseService) {}

  async getSettings() {
    const [workspace] = await this.database.db.select({ timezone: settings.timezone }).from(settings);
    return workspace;
  }
}
