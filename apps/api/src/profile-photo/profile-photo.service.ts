import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PHOTO_MAX_BYTES, photoPath, photoStorageDir, sniffPhoto } from '../catalog/product-photos';
import { requirePhotoDir } from '../catalog/product-photos.service';
import { cleanPhoto } from './clean-photo';
import { downloadLink } from '../catalog/import/photo-url';

/**
 * Whose photo: a work account (`User`, the chat identity of staff), a buyer (`Comprador`), the
 * Instagram a creator connected, or a work in a creator's portfolio.
 */
export type PhotoOwner = { kind: 'user' | 'comprador' | 'instagram' | 'trabajo'; id: string };

const MIME_OF: Record<string, string> = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

export type PhotoRow = {
  fotoKey: string | null;
  fotoPropia: boolean;
  fotoOrigenUrl: string | null;
};

/**
 * How to read and write the photo columns of one person. Given by the services already allowed
 * to reach `User` and `Comprador` (ADR-DAT-019: this service never touches the database).
 */
export type PhotoRowStore = {
  owner: PhotoOwner;
  read: () => Promise<PhotoRow | null>;
  save: (data: Partial<PhotoRow>) => Promise<void>;
};

/**
 * Profile photos (Owner, 2026-12-11). On a Google sign-in the person's Google photo is copied once
 * (the same guarded downloader as the bulk load: HTTPS, public addresses only, size and time
 * caps), so chats never ask Google for it and a changed link cannot break it. The person may
 * upload another photo or remove it; from then on Google never overwrites their choice. Files live
 * in the photos folder under `perfiles/`, named by a random id; the row keeps only that name.
 */
@Injectable()
export class ProfilePhotoService {
  private readonly logger = new Logger(ProfilePhotoService.name);
  /** The guarded downloader (replaceable in tests). */
  protected download: (url: string) => Promise<Buffer> = (url) => downloadLink(url);

  /** Writes a photo under a new random name and returns its key. */
  private async write(owner: PhotoOwner, buffer: Buffer): Promise<string> {
    const kind = sniffPhoto(buffer);
    if (!kind) throw new BadRequestException('Solo se pueden subir fotos JPG, PNG o WebP.');
    const key = `perfiles/${owner.kind}/${owner.id}/${randomUUID()}.${kind.ext}`;
    const full = photoPath(requirePhotoDir(), key) as string;
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, buffer);
    return key;
  }

  /**
   * SSD-CRE-001 D-CRE-08 — a photo of a creator's work, cleaned of where it was taken. `save`
   * writes its row; if it fails, the file goes too.
   */
  async addWork(
    userId: string,
    file: { buffer: Buffer; size: number } | undefined,
    save: (fotoKey: string) => Promise<void>,
  ): Promise<void> {
    const key = await this.write({ kind: 'trabajo', id: userId }, await cleanPhoto(file));
    try {
      await save(key);
    } catch (error) {
      await this.removeFile(key);
      throw error;
    }
  }

  /** Writes a checked photo and points the row to it; the previous file is removed after. */
  private async store(rows: PhotoRowStore, buffer: Buffer, data: Partial<PhotoRow>) {
    const key = await this.write(rows.owner, buffer);
    const before = await rows.read();
    try {
      await rows.save({ ...data, fotoKey: key });
    } catch (error) {
      await this.removeFile(key);
      throw error;
    }
    await this.removeFile(before?.fotoKey ?? null);
    return key;
  }

  /** Deletes a stored photo from the disk (also when its account is deleted). */
  async removeFile(key: string | null) {
    const root = photoStorageDir();
    const full = key && root ? photoPath(root, key) : null;
    if (full) await fs.rm(full, { force: true });
  }

  /**
   * After a Google sign-in: copies the Google photo unless the person chose their own, or the
   * copy already comes from this same link.
   */
  syncFromGoogle(rows: PhotoRowStore, url: string | null): Promise<void> {
    return this.copyFrom('Google', rows, url, (now) => !now.fotoKey || now.fotoOrigenUrl !== url);
  }

  /**
   * After a Facebook sign-in: only for whoever has no photo. Facebook gives another link every
   * time, so there is nothing to compare and an existing photo is left alone.
   */
  fillFromFacebook(rows: PhotoRowStore, url: string | null): Promise<void> {
    return this.copyFrom('Facebook', rows, url, (now) => !now.fotoKey);
  }

  /** The photo of a connected Instagram: always the current one, whose link changes every time. */
  replaceFromInstagram(rows: PhotoRowStore, url: string | null): Promise<void> {
    return this.copyFrom('Instagram', rows, url, () => true);
  }

  /** Copies a photo from outside. Never fails what called it: problems are only logged. */
  private async copyFrom(
    source: string,
    rows: PhotoRowStore,
    url: string | null,
    wanted: (now: PhotoRow) => boolean,
  ): Promise<void> {
    try {
      if (!url || !photoStorageDir()) return;
      const current = await rows.read();
      if (!current || current.fotoPropia || !wanted(current)) return;
      const buffer = await this.download(url);
      if (buffer.length > PHOTO_MAX_BYTES) return;
      await this.store(rows, buffer, { fotoOrigenUrl: url });
    } catch (error) {
      this.logger.warn(
        `No se pudo copiar la foto de ${source} (${rows.owner.kind}): ${(error as Error).message}`,
      );
    }
  }

  /** The person's own photo: replaces whatever there was, and Google will leave it alone. */
  async upload(rows: PhotoRowStore, file: { buffer: Buffer; size: number } | undefined) {
    // D-CRE-08: without the place the phone wrote in the file.
    const key = await this.store(rows, await cleanPhoto(file), { fotoPropia: true });
    return { foto: photoVersion(key) };
  }

  /** Removes the photo; initials are shown instead, and Google will not put one back. */
  async remove(rows: PhotoRowStore) {
    const before = await rows.read();
    await rows.save({ fotoKey: null, fotoPropia: true });
    await this.removeFile(before?.fotoKey ?? null);
    return { foto: null };
  }

  /** The file of a stored photo, to send. */
  async file(key: string | null | undefined): Promise<{ path: string; mimeType: string }> {
    const root = photoStorageDir();
    const full = key && root ? photoPath(root, key) : null;
    if (!key || !full) throw new NotFoundException('Foto no encontrada');
    try {
      await fs.access(full);
    } catch {
      throw new NotFoundException('Foto no encontrada');
    }
    return { path: full, mimeType: MIME_OF[key.split('.').pop() ?? ''] ?? 'image/jpeg' };
  }
}

/** A short token naming the current photo, for links that change when the photo does. */
export function photoVersion(key: string | null): string | null {
  if (!key) return null;
  return (key.split('/').pop() ?? '').split('.')[0].slice(0, 12) || null;
}
