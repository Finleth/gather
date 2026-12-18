import {
  BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query, Req, Res, UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { registration, verification } from '@gather/shared';
import { OnboardingService } from './onboarding.service';
import { RequestGuard } from '../auth/request.guard';
import { SessionService } from '../auth/session.service';

@Controller('api')
@UseGuards(RequestGuard)
export class AccountsController {
  constructor(
    private readonly sessions: SessionService,
    private readonly onboarding: OnboardingService,
  ) {}

  @Post('auth/register')
  async register(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const input = registration.safeParse(body);
    if (!input.success) throw new BadRequestException('Invalid registration');
    this.sessions.issue(res, await this.onboarding.register(input.data));
    return { status: 'unverified' };
  }

  @Post('auth/verify-email')
  @HttpCode(200)
  verify(@Body() body: unknown) {
    const input = verification.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.onboarding.verify(input.data.token);
  }

  @Post('auth/resend-verification')
  @HttpCode(204)
  async resend(@Req() req: Request) {
    const user = await this.sessions.current(req, 'self');
    await this.onboarding.resend(user.id);
  }

  @Post('admin/registration-link/rotate')
  async rotate(@Req() req: Request) {
    return this.onboarding.rotate((await this.sessions.current(req, 'admin')).id);
  }

  @Get('admin/approvals')
  async approvals(@Req() req: Request, @Query('status') status = 'pending') {
    await this.sessions.current(req, 'admin');
    if (status !== 'pending' && status !== 'declined') throw new BadRequestException();
    return this.onboarding.approvals(status);
  }

  @Post('admin/approvals/:id/approve')
  @HttpCode(200)
  async approve(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.onboarding.decide((await this.sessions.current(req, 'admin')).id, id, 'active');
  }

  @Post('admin/approvals/:id/decline')
  @HttpCode(200)
  async decline(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.onboarding.decide((await this.sessions.current(req, 'admin')).id, id, 'declined');
  }
}
