import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { confirmedMembershipChange, joinMembership, teamCreate, teamRevision, teamUpdate } from '@gather/shared';
import { RequestGuard } from '../auth/request.guard';
import { SessionService } from '../auth/session.service';
import { TeamsService } from './teams.service';

@Controller('api')
@UseGuards(RequestGuard)
export class TeamsController {
  constructor(private readonly sessions: SessionService, private readonly teams: TeamsService) {}

  @Get('teams')
  async list(@Req() req: Request) {
    return this.teams.list(await this.sessions.current(req, 'member'));
  }

  @Get('teams/:id')
  async details(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.teams.details(await this.sessions.current(req, 'member'), id);
  }

  @Post('teams')
  async create(@Req() req: Request, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'admin');
    const input = teamCreate.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.teams.create(actor.id, input.data);
  }

  @Patch('teams/:id')
  async update(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'admin');
    const input = teamUpdate.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.teams.update(actor.id, id, input.data);
  }

  @Delete('teams/:id')
  @HttpCode(204)
  async delete(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Query('expectedRevision') revision: string) {
    const actor = await this.sessions.current(req, 'admin');
    const input = teamRevision.safeParse(Number(revision));
    if (!input.success) throw new BadRequestException();
    await this.teams.delete(actor.id, id, input.data);
  }

  @Post('teams/:id/join')
  @HttpCode(200)
  async join(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'member');
    if (!joinMembership.safeParse(body).success) throw new BadRequestException();
    return this.teams.membership(actor.id, id, actor.id, 'join');
  }

  @Post('teams/:id/leave')
  @HttpCode(200)
  async leave(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'member');
    if (!confirmedMembershipChange.safeParse(body).success) throw new BadRequestException();
    return this.teams.membership(actor.id, id, actor.id, 'leave');
  }

  @Post('admin/teams/:id/members/:userId/remove')
  @HttpCode(200)
  async remove(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'admin');
    if (!confirmedMembershipChange.safeParse(body).success) throw new BadRequestException();
    return this.teams.membership(actor.id, id, userId, 'remove');
  }
}
