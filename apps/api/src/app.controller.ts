import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { DatabaseService } from './database/database.service';

@Controller()
export class AppController {
  constructor(
    private readonly appService: AppService,
    private readonly database: DatabaseService,
  ) {}

  @Get()
  getHealth() {
    return this.appService.getHealth();
  }

  @Get('health/db')
  getDatabaseHealth() {
    return this.database.checkHealth();
  }
}
