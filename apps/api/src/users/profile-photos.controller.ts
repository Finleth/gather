import { BadRequestException, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Req, Res, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { profilePhotoMaxBytes } from '@gather/shared';
import type { Request, Response } from 'express';
import { RequestGuard } from '../auth/request.guard';
import { SessionService } from '../auth/session.service';
import { ProfilePhotosService } from './profile-photos.service';

@Controller('api')
@UseGuards(RequestGuard)
export class ProfilePhotosController {
  constructor(private readonly sessions: SessionService, private readonly photos: ProfilePhotosService) {}

  @Post('me/avatar')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('photo', { limits: { fileSize: profilePhotoMaxBytes + 1, fields: 0, files: 1 } }))
  async upload(@Req() req: Request, @UploadedFile() file?: { buffer: Buffer }) {
    const user = await this.sessions.current(req, 'member');
    if (!file?.buffer.length) throw new BadRequestException('Choose a profile photo.');
    return this.photos.upload(user.id, file.buffer);
  }

  @Delete('me/avatar')
  async remove(@Req() req: Request) {
    const user = await this.sessions.current(req, 'member');
    return this.photos.remove(user.id);
  }

  @Get('people/:id/avatar/:version')
  async avatar(@Req() req: Request, @Res() res: Response,
    @Param('id', ParseUUIDPipe) id: string, @Param('version', ParseUUIDPipe) version: string) {
    await this.sessions.current(req, 'member');
    await this.photos.assertCurrent(id, version);
    const etag = `"${version}"`;
    if (req.get('If-None-Match') === etag) {
      res.set({ 'Cache-Control': 'private, no-cache', ETag: etag }).status(304).end();
      return;
    }
    const image = await this.photos.read(id, version);
    res.set({ 'Cache-Control': 'private, no-cache', 'X-Content-Type-Options': 'nosniff', ETag: etag });
    res.type('image/webp').send(image);
  }
}
