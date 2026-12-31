import { BadRequestException, Body, Controller, Delete, ForbiddenException, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { pushPreferenceChange, pushRegistration } from '@gather/shared';
import { RequestGuard } from '../auth/request.guard';
import { SessionService } from '../auth/session.service';
import { PushService } from './push.service';

@Controller('api/me')
@UseGuards(RequestGuard)
export class PushController {
  constructor(private readonly sessions: SessionService, private readonly push: PushService) {}

  @Get('push-preferences')
  async preferences(@Req() req: Request) {
    const viewer = await this.sessions.current(req, 'member');
    return this.push.preferences(viewer.id);
  }

  @Patch('push-preferences')
  @HttpCode(204)
  async changePreference(@Req() req: Request, @Body() body: unknown) {
    const viewer = await this.sessions.current(req, 'member');
    const input = pushPreferenceChange.safeParse(body);
    if (!input.success) throw new BadRequestException();
    if (input.data.userId !== viewer.id) throw new ForbiddenException();
    await this.push.changePreference(viewer.id, input.data.kind, input.data.enabled);
  }

  @Get('push-subscriptions')
  async list(@Req() req: Request) {
    return this.push.list(await this.sessions.current(req, 'member'));
  }

  @Post('push-subscriptions')
  @HttpCode(204)
  async register(@Req() req: Request, @Body() body: unknown) {
    const viewer = await this.sessions.current(req, 'member');
    const input = pushRegistration.safeParse(body);
    if (!input.success) throw new BadRequestException();
    await this.push.register(viewer, input.data);
  }

  @Delete('push-subscriptions/:id')
  @HttpCode(204)
  async remove(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    await this.push.remove(await this.sessions.current(req, 'member'), id);
  }

  @Post('push-subscriptions/:id/test')
  @HttpCode(204)
  async test(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    await this.push.sendTest(await this.sessions.current(req, 'member'), id);
  }
}
