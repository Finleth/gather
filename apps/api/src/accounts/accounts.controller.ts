import {
  BadRequestException, Body, ConflictException, Patch, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query,
  Req, Res, UnauthorizedException, UseGuards,
} from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import { and, eq, sql } from 'drizzle-orm';
import type { Request, Response } from 'express';
import { passwordChange, profileUpdate, recoveryRequest, resetRequest, credentials, registration, verification } from '@gather/shared';
import { DatabaseService } from '../database/database.service';
import { settings, users } from '../database/schema';
import { RequestGuard, SessionService, statusOf } from './session';
import { PasswordService } from './passwords';
import { OnboardingService } from './onboarding';

@Controller('api')
@UseGuards(RequestGuard)
export class AccountsController {
  private readonly dummyHash = hash('unusable-placeholder');

  constructor(private database: DatabaseService, private sessions: SessionService,
    private onboarding: OnboardingService, private passwords: PasswordService) {}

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

  @Post('auth/login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const input = credentials.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const { username, password } = input.data;
    const [user] = await this.database.db.select().from(users).where(sql`lower(${users.username}) = lower(${username})`);
    const valid = await verify(user?.passwordHash ?? await this.dummyHash, password);
    if (!valid || !user?.passwordHash) throw new UnauthorizedException();
    // A password reset may have committed while we were verifying the old hash.
    const { session, result } = await this.database.db.transaction(async tx => {
      const [current] = await tx.select().from(users).where(eq(users.id, user.id)).for('share');
      if (!current || current.passwordHash !== user.passwordHash) throw new UnauthorizedException();
      const result = statusOf(current);
      return { session: await this.sessions.create(tx, user.id), result };
    });
    this.sessions.issue(res, session);
    return result;
  }

  @Post('auth/refresh')
  @HttpCode(200)
  refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.sessions.rotate(req, res);
  }

  @Post('auth/logout')
  @HttpCode(204)
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.sessions.logout(req, res);
  }

  @Get('me')
  async me(@Req() req: Request) {
    return statusOf(await this.sessions.current(req, 'self'));
  }

  @Patch('me')
  async editProfile(@Req() req: Request, @Body() body: unknown) {
    const user = await this.sessions.current(req, 'member');
    const input = profileUpdate.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const { expectedRevision, firstName, lastName, phone } = input.data;
    const [updated] = await this.database.db.update(users).set({
      firstName, lastName, phone: phone || null, revision: sql`${users.revision} + 1`,
    }).where(and(eq(users.id, user.id), eq(users.revision, expectedRevision))).returning();
    if (!updated) throw new ConflictException('Profile changed');
    return statusOf(updated);
  }

  @Post('me/password')
  @HttpCode(204)
  async changePassword(@Req() req: Request, @Body() body: unknown) {
    const user = await this.sessions.current(req, 'member');
    const input = passwordChange.safeParse(body);
    if (!input.success) throw new BadRequestException();
    await this.passwords.change(user, input.data.currentPassword, input.data.newPassword);
  }

  @Post('auth/forgot-password')
  @HttpCode(202)
  async forgot(@Body() body: unknown) {
    const input = recoveryRequest.safeParse(body);
    if (!input.success) throw new BadRequestException();
    await this.passwords.requestReset(input.data.username);
    return { accepted: true };
  }

  @Post('auth/reset-password')
  @HttpCode(204)
  async reset(@Body() body: unknown) {
    const input = resetRequest.safeParse(body);
    if (!input.success) throw new BadRequestException();
    await this.passwords.reset(input.data.token, input.data.newPassword);
  }

  @Get('settings')
  async settings(@Req() req: Request) {
    await this.sessions.current(req, 'member');
    const [workspace] = await this.database.db.select({ timezone: settings.timezone }).from(settings);
    return workspace;
  }

  @Post('admin/registration-link/rotate')
  async rotate(@Req() req: Request) {
    return this.onboarding.rotate((await this.sessions.current(req, 'admin')).id);
  }

  @Get('admin/approvals')
  async approvals(@Req() req: Request, @Query('status') status = 'pending') {
    await this.sessions.current(req, 'admin');
    if (status !== 'pending' && status !== 'declined') throw new BadRequestException();
    const items = await this.database.db.select({
      id: users.id, firstName: users.firstName, lastName: users.lastName, email: users.email,
    }).from(users).where(eq(users.status, status)).orderBy(users.createdAt);
    return { items };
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
