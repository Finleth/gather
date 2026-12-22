import { BadRequestException, Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { accountAccessUpdate, adminProfileUpdate, passwordChange, profileUpdate, teamSummary } from '@gather/shared';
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

  @Get('admin/users')
  async adminUsers(@Req() req: Request) {
    await this.sessions.current(req, 'admin');
    return this.users.adminUsers();
  }

  @Get('people')
  async people(@Req() req: Request, @Query('teamId') teamId?: string) {
    const viewer = await this.sessions.current(req, 'member');
    if (teamId !== undefined && !teamSummary.shape.id.safeParse(teamId).success) throw new BadRequestException();
    return this.users.people(viewer.isAdmin, teamId);
  }

  @Get('admin/users/:id/profile')
  async adminProfile(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    await this.sessions.current(req, 'admin');
    return this.users.adminProfile(id);
  }

  @Patch('admin/users/:id/profile')
  async editAdminProfile(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'admin');
    const input = adminProfileUpdate.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.users.editAdminProfile(actor.id, id, input.data);
  }

  @Patch('admin/users/:id/access')
  async changeAccess(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'admin');
    const input = accountAccessUpdate.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.users.changeAccess(actor.id, id, input.data);
  }
}
