import { BadRequestException, Body, Controller, Get, Headers, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { z } from 'zod';
import { datedSegmentCreate, datedServiceChange, occurrenceReference, publishRange, rosterEdit, rosterRevision, scheduleGeneration, scheduleQuery, serviceNotesEdit, unavailableDate } from '@gather/shared';
import { RequestGuard } from '../auth/request.guard';
import { SessionService } from '../auth/session.service';
import { SchedulesService } from './schedules.service';

@Controller('api')
@UseGuards(RequestGuard)
export class SchedulesController {
  constructor(private readonly sessions: SessionService, private readonly schedules: SchedulesService) {}

  @Get('schedules')
  async list(@Req() req: Request, @Query() query: unknown) {
    const viewer = await this.sessions.current(req, 'member');
    const input = scheduleQuery.safeParse(query);
    if (!input.success) throw new BadRequestException('Choose a valid schedule range and team.');
    return this.schedules.list(viewer, input.data);
  }

  @Get('me/commitments')
  async commitments(@Req() req: Request, @Query('date') date: unknown) {
    const viewer = await this.sessions.current(req, 'member');
    const input = unavailableDate.safeParse(date);
    if (!input.success) throw new BadRequestException('Choose a valid commitment date.');
    return this.schedules.commitments(viewer.id, input.data);
  }

  @Get('occurrences/:id')
  async details(@Req() req: Request, @Param('id') id: string) {
    const viewer = await this.sessions.current(req, 'member');
    return this.schedules.details(viewer.isAdmin, reference(id));
  }

  @Get('occurrences/:id/notes')
  async notes(@Req() req: Request, @Param('id') id: string) {
    await this.sessions.current(req, 'member');
    return this.schedules.notes(reference(id));
  }

  @Get('occurrences/:id/notes/history')
  async notesHistory(@Req() req: Request, @Param('id') id: string) {
    await this.sessions.current(req, 'member');
    return this.schedules.notesHistory(reference(id));
  }

  @Patch('occurrences/:id/notes')
  async saveNotes(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'member');
    const input = serviceNotesEdit.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.schedules.saveNotes(actor.id, reference(id), input.data);
  }

  @Patch('occurrences/:id')
  async changeService(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'admin');
    const input = datedServiceChange.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.schedules.changeService(actor.id, reference(id), input.data);
  }

  @Post('occurrences/:id/segments')
  @HttpCode(200)
  async addSegment(@Req() req: Request, @Param('id') id: string, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'admin');
    const input = datedSegmentCreate.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.schedules.addSegment(actor.id, reference(id), input.data);
  }

  @Get('occurrences/:id/segments/:segmentId/candidates')
  async candidates(@Req() req: Request, @Param('id') id: string, @Param('segmentId', ParseUUIDPipe) segment: string) {
    await this.sessions.current(req, 'admin');
    return this.schedules.candidates(reference(id), segment);
  }

  @Patch('occurrences/:id/segments/:segmentId/assignments')
  async edit(@Req() req: Request, @Param('id') id: string,
    @Param('segmentId', ParseUUIDPipe) segment: string, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'admin');
    const input = rosterEdit.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.schedules.edit(actor.id, reference(id), segment, input.data);
  }

  @Post('occurrences/:id/:action(publish|discard-draft)')
  @HttpCode(200)
  async transition(@Req() req: Request, @Param('id') id: string, @Param('action') action: string, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'admin');
    const input = rosterRevision.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.schedules.transition(actor.id, reference(id), input.data.expectedRevision, action === 'publish' ? 'publish' : 'discard');
  }

  @Post('schedules/publish')
  @HttpCode(200)
  async publish(@Req() req: Request, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'admin');
    const input = publishRange.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.schedules.publishRange(actor.id, input.data);
  }

  @Post('schedules/generate')
  @HttpCode(200)
  async generate(@Req() req: Request, @Body() body: unknown, @Headers('idempotency-key') key: string | undefined) {
    const actor = await this.sessions.current(req, 'admin');
    const input = scheduleGeneration.safeParse(body);
    if (!input.success) throw new BadRequestException('Choose a valid generation range and mode.');
    if (input.data.previewOnly) return this.schedules.preview(actor.id, input.data);
    const idempotency = z.uuid().safeParse(key);
    if (!idempotency.success) throw new BadRequestException('Send a UUID in Idempotency-Key when saving drafts.');
    return this.schedules.generate(actor.id, input.data, idempotency.data);
  }
}

function reference(value: string) {
  const parsed = occurrenceReference.safeParse(value);
  if (!parsed.success) throw new BadRequestException();
  return parsed.data;
}
