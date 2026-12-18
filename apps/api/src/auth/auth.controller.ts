import { BadRequestException, Body, Controller, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { credentials, recoveryRequest, resetRequest } from '@gather/shared';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { RequestGuard } from './request.guard';
import { SessionService } from './session.service';

@Controller('api')
@UseGuards(RequestGuard)
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly passwords: PasswordService,
  ) {}

  @Post('auth/login')
  @HttpCode(200)
  async login(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const input = credentials.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const { session, result } = await this.auth.login(input.data.username, input.data.password);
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
}
