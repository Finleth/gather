import {
  BadRequestException, Body, ConflictException, Controller, ForbiddenException, Get, HttpCode, NotFoundException,
  Post, Query, Req, Res, UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { googleMemberStart, googleRegister, googleStart, linkPassword } from '@gather/shared';
import { GoogleOAuth, type GoogleFlow } from '../auth/google-oauth';
import { SessionService } from '../auth/session.service';
import { RequestGuard } from '../auth/request.guard';
import { webOrigin } from '../auth/config';
import { OnboardingService } from './onboarding.service';
import { GoogleAccountsService } from './google-accounts.service';

@Controller('api')
@UseGuards(RequestGuard)
export class GoogleController {
  constructor(private readonly oauth: GoogleOAuth, private readonly sessions: SessionService,
    private readonly onboarding: OnboardingService, private readonly accounts: GoogleAccountsService) {}

  @Post('auth/google/start')
  @HttpCode(200)
  async start(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const input = googleStart.safeParse(body);
    if (!input.success) throw new BadRequestException();
    if (input.data.intent === 'signup') await this.onboarding.checkInvite(input.data.inviteToken);
    return { url: this.oauth.start(res, input.data) };
  }

  @Post('me/google/start')
  @HttpCode(200)
  async memberStart(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const user = await this.sessions.current(req, 'member');
    const input = googleMemberStart.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return { url: this.oauth.start(res, await this.accounts.memberIntent(user, input.data)) };
  }

  private finish(res: Response, result: string, flow?: GoogleFlow) {
    const params = new URLSearchParams({ result });
    if (flow) params.set('intent', flow.intent);
    if (flow?.intent === 'signup') params.set('invite', flow.inviteToken);
    res.set('Referrer-Policy', 'no-referrer');
    res.redirect(303, `${webOrigin()}/google/return#${params}`);
  }

  @Get('auth/google/callback')
  async callback(@Req() req: Request, @Res() res: Response, @Query('state') state: unknown,
    @Query('code') code: unknown, @Query('error') error: unknown) {
    const flow = this.oauth.readFlow(req);
    if (!flow || state !== flow.state) return this.finish(res, 'failed');
    this.oauth.clearFlow(res);
    if (error === 'access_denied') return this.finish(res, 'cancelled', flow);
    if (typeof code !== 'string' || !code || code.length > 2048) return this.finish(res, 'failed', flow);
    try {
      const identity = await this.oauth.exchange(code, flow.verifier, flow.nonce);
      if (flow.intent === 'login') {
        const { session, result } = await this.accounts.login(identity.sub);
        this.sessions.issue(res, session);
        return this.finish(res, result.status === 'active' ? 'active' : 'account');
      }
      if (flow.intent === 'signup') {
        if (!identity.firstName || !identity.lastName) {
          await this.onboarding.checkInvite(flow.inviteToken);
          this.oauth.writeSignup(res, { identity, inviteToken: flow.inviteToken });
          return this.finish(res, 'profile', flow);
        }
        const { session } = await this.onboarding.registerGoogle(flow.inviteToken, identity);
        this.sessions.issue(res, session);
        return this.finish(res, 'account');
      }
      const user = await this.sessions.currentByRefresh(req);
      if (flow.intent === 'link') {
        await this.accounts.link(user, flow, identity.sub);
        return this.finish(res, 'linked');
      }
      this.oauth.writePassword(res, this.accounts.passwordProof(user, flow, identity.sub));
      return this.finish(res, 'password');
    } catch (error) {
      if (error instanceof NotFoundException && flow.intent === 'login') return this.finish(res, 'unlinked', flow);
      if (error instanceof ForbiddenException && flow.intent === 'signup') return this.finish(res, 'invite', flow);
      if (error instanceof ConflictException) return this.finish(res, 'taken', flow);
      return this.finish(res, 'failed', flow);
    }
  }

  @Get('auth/google/profile')
  profile(@Req() req: Request) {
    const signup = this.oauth.readSignup(req);
    if (!signup) throw new ForbiddenException();
    const { firstName, lastName, email } = signup.identity;
    return { firstName, lastName, email };
  }

  @Post('auth/google/register')
  async register(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const signup = this.oauth.readSignup(req);
    if (!signup) throw new ForbiddenException();
    const input = googleRegister.safeParse(body);
    if (!input.success) throw new BadRequestException();
    const { identity } = signup;
    const { session, status } = await this.onboarding.registerGoogle(signup.inviteToken,
      { ...identity, firstName: identity.firstName || input.data.firstName, lastName: identity.lastName || input.data.lastName });
    this.oauth.clearSignup(res);
    this.sessions.issue(res, session);
    return { status };
  }

  @Post('me/link-password')
  @HttpCode(204)
  async addPassword(@Req() req: Request, @Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const user = await this.sessions.current(req, 'member');
    const proof = this.oauth.readPassword(req);
    if (!proof) throw new ForbiddenException();
    const input = linkPassword.safeParse(body);
    if (!input.success) throw new BadRequestException();
    await this.accounts.addPassword(user, proof, input.data.username, input.data.newPassword);
    this.oauth.clearPassword(res);
  }
}
