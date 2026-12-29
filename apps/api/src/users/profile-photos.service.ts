import { BadRequestException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { users } from '../database/schema';
import { avatarPath } from './avatar-path';
import { ProfilePhotoStorage } from './profile-photo-storage';

// Sharp's CommonJS export is callable. Keep the literal require visible to file tracing.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const sharp: typeof import('sharp').default = require('sharp');

function photoKey(userId: string, version: string) {
  return `avatars/${userId}/${version}.webp`;
}

async function thumbnail(upload: Buffer) {
  try {
    const image = sharp(upload, { limitInputPixels: 25_000_000 });
    const { format } = await image.metadata();
    if (format === 'jpeg' || format === 'png' || format === 'webp') {
      return await image.autoOrient().resize(256, 256).webp({ quality: 80 }).toBuffer();
    }
  } catch {
    // Corrupt or oversized input is handled the same as an unsupported image.
  }
  throw new BadRequestException('Choose a valid JPG, PNG or WebP image.');
}

@Injectable()
export class ProfilePhotosService {
  private readonly logger = new Logger(ProfilePhotosService.name);

  constructor(private readonly database: DatabaseService, private readonly storage: ProfilePhotoStorage) {}

  async upload(userId: string, upload: Buffer) {
    const image = await thumbnail(upload);
    const version = randomUUID();
    const key = photoKey(userId, version);
    try {
      await this.storage.write(key, image);
    } catch {
      throw new ServiceUnavailableException('Profile photo storage is unavailable.');
    }

    try {
      await this.replace(userId, version);
    } catch (error) {
      // A failed response from the database can leave the commit outcome unknown.
      const current = await this.current(userId).catch(() => undefined);
      if (current !== undefined && current !== version) await this.discard(key);
      throw error;
    }
    return { avatarUrl: avatarPath(userId, version) };
  }

  async remove(userId: string) {
    await this.replace(userId, null);
    return { avatarUrl: null };
  }

  async assertCurrent(userId: string, version: string) {
    const [person] = await this.database.db.select({ id: users.id }).from(users)
      .where(and(eq(users.id, userId), eq(users.status, 'active'), eq(users.avatarVersion, version)));
    if (!person) throw new NotFoundException();
  }

  async read(userId: string, version: string) {
    const image = await this.storage.read(photoKey(userId, version)).catch(() => {
      throw new ServiceUnavailableException('Profile photo storage is unavailable.');
    });
    if (!image) throw new NotFoundException();
    return image;
  }

  private async current(userId: string) {
    const [user] = await this.database.db.select({ version: users.avatarVersion }).from(users).where(eq(users.id, userId));
    return user?.version ?? null;
  }

  private async replace(userId: string, version: string | null) {
    const previous = await this.database.db.transaction(async tx => {
      const [user] = await tx.select({ version: users.avatarVersion }).from(users)
        .where(and(eq(users.id, userId), eq(users.status, 'active'))).for('update');
      if (!user) throw new NotFoundException();
      if (user.version !== version) await tx.update(users).set({ avatarVersion: version }).where(eq(users.id, userId));
      return user.version;
    });
    if (previous) await this.discard(photoKey(userId, previous));
  }

  private async discard(key: string) {
    try {
      await this.storage.remove(key);
    } catch {
      this.logger.warn(`Could not delete unused profile photo ${key}`);
    }
  }
}
