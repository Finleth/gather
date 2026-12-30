import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { pushRegistration } from '@gather/shared';
import { RequestGuard } from '../auth/request.guard';
import { SessionService } from '../auth/session.service';
import { PushService } from './push.service';

@Controller('api/me/push-subscriptions')
@UseGuards(RequestGuard)
export class PushController {
  constructor(private readonly sessions: SessionService, private readonly push: PushService) {}

  @Get()
  async list(@Req() req: Request) {
    return this.push.list(await this.sessions.current(req, 'member'));
  }

  @Post()
  @HttpCode(204)
  async register(@Req() req: Request, @Body() body: unknown) {
    const viewer = await this.sessions.current(req, 'member');
    const input = pushRegistration.safeParse(body);
    if (!input.success) throw new BadRequestException();
    await this.push.register(viewer, input.data);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    await this.push.remove(await this.sessions.current(req, 'member'), id);
  }

  @Post(':id/test')
  @HttpCode(204)
  async test(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    await this.push.sendTest(await this.sessions.current(req, 'member'), id);
  }
}
