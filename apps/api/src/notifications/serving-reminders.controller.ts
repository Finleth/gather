import { BadRequestException, Body, Controller, ForbiddenException, Get, Header, Patch, Req,
  ServiceUnavailableException, UnauthorizedException, UseGuards } from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { servingReminderPreferenceChange } from '@gather/shared';
import { RequestGuard } from '../auth/request.guard';
import { SessionService } from '../auth/session.service';
import { ServingRemindersService } from './serving-reminders.service';

@Controller('api')
export class ServingRemindersController {
  constructor(private readonly sessions: SessionService, private readonly reminders: ServingRemindersService) {}

  @Get('me/serving-reminder-preferences')
  @UseGuards(RequestGuard)
  async preferences(@Req() req: Request) {
    const viewer = await this.sessions.current(req, 'member');
    return this.reminders.preferences(viewer.id);
  }

  @Patch('me/serving-reminder-preferences')
  @UseGuards(RequestGuard)
  async changePreference(@Req() req: Request, @Body() body: unknown) {
    const viewer = await this.sessions.current(req, 'member');
    const input = servingReminderPreferenceChange.safeParse(body);
    if (!input.success) throw new BadRequestException();
    if (input.data.userId !== viewer.id) throw new ForbiddenException();
    return this.reminders.changePreference(input.data);
  }

  @Get('internal/serving-reminders')
  @Header('Cache-Control', 'private, no-store')
  async run(@Req() req: Request) {
    const secret = process.env.CRON_SECRET;
    if (!secret) throw new ServiceUnavailableException();
    const expected = Buffer.from('Bearer ' + secret);
    const supplied = Buffer.from(req.get('authorization') ?? '');
    if (supplied.length !== expected.length || !timingSafeEqual(expected, supplied)) throw new UnauthorizedException();
    return this.reminders.run();
  }
}
