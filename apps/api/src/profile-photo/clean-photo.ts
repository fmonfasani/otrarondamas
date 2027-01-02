import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';
import { PHOTO_MAX_BYTES, sniffPhoto } from '../catalog/product-photos';

/** Longest side of a photo a person uploads: enough for a phone or a computer screen. */
const MAX_SIDE = 2000;
/** More dots than any phone takes: a small file that opens into a huge picture is refused. */
const MAX_PIXELS = 120_000_000;

/**
 * SSD-CRE-001 D-CRE-08 — a photo a person uploads, drawn again as a JPEG: upright, at most 2000 px
 * and without what the camera wrote in the file (where and when it was taken, and with what).
 */
export async function cleanPhoto(
  file: { buffer: Buffer; size: number } | undefined,
): Promise<Buffer> {
  if (!file?.buffer?.length) throw new BadRequestException('Elegí una foto.');
  if (file.size > PHOTO_MAX_BYTES) throw new BadRequestException('La foto puede pesar hasta 5 MB.');
  if (!sniffPhoto(file.buffer)) {
    throw new BadRequestException('Solo se pueden subir fotos JPG, PNG o WebP.');
  }
  try {
    return await sharp(file.buffer, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 85 })
      .toBuffer();
  } catch {
    throw new BadRequestException('No pudimos abrir esa foto. Probá con otra.');
  }
}
