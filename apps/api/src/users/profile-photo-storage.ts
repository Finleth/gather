import { Injectable } from '@nestjs/common';
import { del, get, put } from '@vercel/blob';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

@Injectable()
export class ProfilePhotoStorage {
  private readonly directory = process.env.VERCEL === '1' || process.env.NODE_ENV === 'production'
    ? null : resolve(process.env.PROFILE_PHOTO_DIRECTORY || '.gather/profile-photos');

  async write(key: string, image: Buffer) {
    if (!this.directory) {
      await put(key, image, { access: 'private', contentType: 'image/webp', abortSignal: AbortSignal.timeout(8000) });
      return;
    }
    const path = join(this.directory, key);
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    await writeFile(path, image, { flag: 'wx', mode: 0o600 });
  }

  async read(key: string) {
    if (!this.directory) {
      const blob = await get(key, { access: 'private', abortSignal: AbortSignal.timeout(8000) });
      return blob?.statusCode === 200 ? Buffer.from(await new Response(blob.stream).arrayBuffer()) : null;
    }
    try {
      return await readFile(join(this.directory, key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  }

  async remove(key: string) {
    if (this.directory) await rm(join(this.directory, key), { force: true });
    else await del(key, { abortSignal: AbortSignal.timeout(5000) });
  }
}
