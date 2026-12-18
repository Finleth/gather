import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { SettingsService } from './settings.service';
import { RequestGuard } from '../auth/request.guard';
import { SessionService } from '../auth/session.service';

@Controller('api')
@UseGuards(RequestGuard)
export class SettingsController {
  constructor(
    private readonly sessions: SessionService,
    private readonly workspace: SettingsService,
  ) {}

  @Get('settings')
  async settings(@Req() req: Request) {
    await this.sessions.current(req, 'member');
    return this.workspace.getSettings();
  }
}
