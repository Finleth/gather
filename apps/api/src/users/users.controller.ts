import { BadRequestException, Body, Controller, Get, HttpCode, Patch, Post, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { passwordChange, profileUpdate } from '@gather/shared';
import { PasswordService } from '../auth/password.service';
import { statusOf } from '../auth/account-status';
import { UsersService } from './users.service';
import { RequestGuard } from '../auth/request.guard';
import { SessionService } from '../auth/session.service';

@Controller('api')
@UseGuards(RequestGuard)
export class UsersController {
  constructor(
    private readonly sessions: SessionService,
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
  ) {}

  @Get('me')
  async me(@Req() req: Request) {
    return statusOf(await this.sessions.current(req, 'self'));
  }

  @Patch('me')
  async editProfile(@Req() req: Request, @Body() body: unknown) {
    const user = await this.sessions.current(req, 'member');
    const input = profileUpdate.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.users.editProfile(user.id, input.data);
  }

  @Post('me/password')
  @HttpCode(204)
  async changePassword(@Req() req: Request, @Body() body: unknown) {
    const user = await this.sessions.current(req, 'member');
    const input = passwordChange.safeParse(body);
    if (!input.success) throw new BadRequestException();
    await this.passwords.change(user, input.data.currentPassword, input.data.newPassword);
  }
}
