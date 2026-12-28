import { Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { RequestGuard } from '../auth/request.guard';
import { SessionService } from '../auth/session.service';
import { DatabaseService } from '../database/database.service';
import { listInbox, updateInbox } from './inbox';

@Controller('api/notifications')
@UseGuards(RequestGuard)
export class NotificationsController {
  constructor(private readonly sessions: SessionService, private readonly database: DatabaseService) {}

  @Get()
  async list(@Req() req: Request) {
    const viewer = await this.sessions.current(req, 'member');
    return this.database.db.transaction(tx => listInbox(tx, viewer));
  }

  @Post('read-all')
  @HttpCode(204)
  async readAll(@Req() req: Request) {
    const viewer = await this.sessions.current(req, 'member');
    return this.database.db.transaction(tx => updateInbox(tx, viewer, 'read'));
  }

  @Post(':id/read')
  @HttpCode(204)
  async read(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    const viewer = await this.sessions.current(req, 'member');
    return this.database.db.transaction(tx => updateInbox(tx, viewer, 'read', id));
  }

  @Post(':id/dismiss')
  @HttpCode(204)
  async dismiss(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    const viewer = await this.sessions.current(req, 'member');
    return this.database.db.transaction(tx => updateInbox(tx, viewer, 'dismiss', id));
  }
}
