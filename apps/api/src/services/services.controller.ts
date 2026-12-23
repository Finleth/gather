import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import type { Request } from 'express';
import { segmentUpdate, serviceCreate, serviceRevision, serviceUpdate } from '@gather/shared';
import { RequestGuard } from '../auth/request.guard';
import { SessionService } from '../auth/session.service';
import { ServicesService } from './services.service';

@Controller('api/services')
@UseGuards(RequestGuard)
export class ServicesController {
  constructor(private readonly sessions: SessionService, private readonly services: ServicesService) {}

  @Get()
  async list(@Req() req: Request) {
    await this.sessions.current(req, 'admin');
    return this.services.list();
  }

  @Get(':id')
  async details(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    await this.sessions.current(req, 'admin');
    return this.services.details(id);
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'admin');
    const input = serviceCreate.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.services.create(actor.id, input.data);
  }

  @Patch(':id')
  async update(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'admin');
    const input = serviceUpdate.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.services.update(actor.id, id, input.data);
  }

  @Delete(':id')
  @HttpCode(204)
  async delete(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Query('expectedRevision') revision: string) {
    const actor = await this.sessions.current(req, 'admin');
    const input = serviceRevision.safeParse(Number(revision));
    if (!input.success) throw new BadRequestException();
    await this.services.delete(actor.id, id, input.data);
  }

  @Post(':id/segments')
  async addSegment(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'admin');
    const input = segmentUpdate.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.services.saveSegment(actor.id, id, input.data);
  }

  @Patch(':id/segments/:segmentId')
  async updateSegment(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string,
    @Param('segmentId', ParseUUIDPipe) segmentId: string, @Body() body: unknown) {
    const actor = await this.sessions.current(req, 'admin');
    const input = segmentUpdate.safeParse(body);
    if (!input.success) throw new BadRequestException();
    return this.services.saveSegment(actor.id, id, input.data, segmentId);
  }

  @Delete(':id/segments/:segmentId')
  async deleteSegment(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string,
    @Param('segmentId', ParseUUIDPipe) segmentId: string, @Query('expectedRevision') revision: string) {
    const actor = await this.sessions.current(req, 'admin');
    const input = serviceRevision.safeParse(Number(revision));
    if (!input.success) throw new BadRequestException();
    return this.services.deleteSegment(actor.id, id, segmentId, input.data);
  }
}
