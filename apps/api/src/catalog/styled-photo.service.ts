import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import {
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import sharp from 'sharp';
import { PrismaService } from '../prisma/prisma.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { brandOf } from '../negocio/marca';
import { PUBLIC_PRODUCT } from '../moderation/suspension';
import type { StyledState } from './photo-gallery';
import { photoAdjustOf, photoPath, photoStorageDir, showsCutout } from './product-photos';
import {
  adjustPixels,
  lookOf,
  placement,
  roundedMask,
  styledPlan,
  styleFingerprint,
} from './styled-photo';

/** What a styled file is made from: the photo's row. */
const STYLED_SELECT = {
  id: true,
  storageKey: true,
  sinFondoKey: true,
  sinFondoAt: true,
  usarSinFondo: true,
  ajuste: true,
  estiloKey: true,
  estiloHash: true,
} as const;

type StyledRow = {
  id: string;
  storageKey: string;
  sinFondoKey: string | null;
  sinFondoAt: Date | null;
  usarSinFondo: boolean;
  ajuste: unknown;
  estiloKey: string | null;
  estiloHash: string | null;
};

/**
 * SSD-CAT-FOTO-001 PR-FOTO-05 (D-FOTO-05) — the styled file of a product photo, for outside the
 * store: drawn on the server with `sharp` the first time it is asked for, kept with its fingerprint
 * (`estiloHash`) and drawn again only when the photo, its cutout, its adjustment or the brand's style
 * changed (BR-FOTO-008). It starts from what the store shows (BR-FOTO-007): the cutout when the
 * photo uses it, otherwise the original. The original is never touched (BR-FOTO-001).
 */
@Injectable()
export class StyledPhotoService {
  private readonly logger = new Logger(StyledPhotoService.name);
  /** One drawing per photo and fingerprint at a time: a second ask waits for the first. */
  private readonly drawing = new Map<string, Promise<string>>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly prismaFactory: CompanyScopedPrismaService,
  ) {}

  /** The brand's style and palette of a Business (the server's own company id, never the client's). */
  private async brand(companyId: string) {
    const business = await this.prisma.empresa.findUnique({
      where: { id: companyId },
      select: { configuracion: true },
    });
    if (!business) throw new NotFoundException('Negocio no encontrado');
    const brand = brandOf(business.configuracion);
    return { look: lookOf(brand.publicacion), paleta: brand.paleta };
  }

  private fingerprint(photo: StyledRow, brand: Awaited<ReturnType<StyledPhotoService['brand']>>) {
    const cutout = showsCutout(photo) ? photo.sinFondoKey : null;
    return {
      cutout,
      hash: styleFingerprint({
        source: cutout ?? photo.storageKey,
        ajuste: photoAdjustOf(photo),
        look: brand.look,
        paleta: brand.paleta,
      }),
    };
  }

  /** Whether each photo's styled file is up to date, for the gallery (no drawing here). */
  async states(companyId: string, photos: StyledRow[]): Promise<Map<string, StyledState>> {
    const states = new Map<string, StyledState>();
    if (photos.length === 0) return states;
    const brand = await this.brand(companyId);
    for (const photo of photos) {
      if (!photo.estiloKey) states.set(photo.id, 'NO');
      else
        states.set(
          photo.id,
          this.fingerprint(photo, brand).hash === photo.estiloHash ? 'AL_DIA' : 'DESACTUALIZADA',
        );
    }
    return states;
  }

  /**
   * The styled file of a photo, drawn now if it is missing or out of date. In the store
   * (`publishedOnly`) only a photo of a published, active product is found.
   */
  async file(
    companyId: string,
    productId: string,
    photoId: string,
    options: { publishedOnly: boolean },
  ) {
    const dir = photoStorageDir();
    if (!dir) throw new NotFoundException('Foto no encontrada');
    const db = this.prismaFactory.forCompany(companyId);
    const photo = await db.productoFoto.findFirst({
      where: {
        id: photoId,
        productoId: productId,
        ...(options.publishedOnly ? { Producto: PUBLIC_PRODUCT } : {}),
      },
      select: STYLED_SELECT,
    });
    if (!photo) throw new NotFoundException('Foto no encontrada');
    const key = await this.current(companyId, photo, dir);
    const full = photoPath(dir, key);
    if (!full) throw new NotFoundException('Foto no encontrada');
    return { path: full, mimeType: 'image/jpeg', hash: photo.estiloHash };
  }

  /** The key of an up-to-date styled file of this photo, drawing it when needed. */
  private async current(companyId: string, photo: StyledRow, dir: string): Promise<string> {
    const brand = await this.brand(companyId);
    const { cutout, hash } = this.fingerprint(photo, brand);
    const stored = photo.estiloKey ? photoPath(dir, photo.estiloKey) : null;
    if (photo.estiloKey && stored && photo.estiloHash === hash) {
      try {
        await fs.access(stored);
        return photo.estiloKey;
      } catch {
        // The row says it is there but the file is not: draw it again.
      }
    }
    const job = `${photo.id}:${hash}`;
    const running = this.drawing.get(job);
    if (running !== undefined) return running;
    const work = this.draw(companyId, photo, dir, { cutout, hash, brand }).finally(() =>
      this.drawing.delete(job),
    );
    this.drawing.set(job, work);
    return work;
  }

  private async draw(
    companyId: string,
    photo: StyledRow,
    dir: string,
    input: {
      cutout: string | null;
      hash: string;
      brand: Awaited<ReturnType<StyledPhotoService['brand']>>;
    },
  ): Promise<string> {
    const source = photoPath(dir, input.cutout ?? photo.storageKey);
    if (!source) throw new NotFoundException('Foto no encontrada');
    let bytes: Buffer;
    try {
      bytes = await fs.readFile(source);
    } catch {
      throw new NotFoundException('Foto no encontrada');
    }
    const started = Date.now();
    let jpeg: Buffer;
    try {
      jpeg = await renderStyled(bytes, {
        look: input.brand.look,
        paleta: input.brand.paleta,
        cutout: input.cutout !== null,
        ajuste: photoAdjustOf(photo),
      });
    } catch {
      // A file the image library cannot read: the original is still there and still shown.
      throw new UnprocessableEntityException('No se pudo armar la foto con el estilo.');
    }
    const storageKey = `${companyId}/${randomUUID()}-estilo.jpg`;
    const target = photoPath(dir, storageKey);
    if (!target) throw new NotFoundException('Foto no encontrada');
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, jpeg);
    // Only over the file it was drawn after: if someone else stored a newer one, this one goes.
    const db = this.prismaFactory.forCompany(companyId);
    const saved = await db.productoFoto.updateMany({
      where: { id: photo.id, estiloKey: photo.estiloKey },
      data: { estiloKey: storageKey, estiloHash: input.hash },
    });
    if (saved.count === 0) {
      await fs.rm(target, { force: true });
      const now = await db.productoFoto.findFirst({
        where: { id: photo.id },
        select: STYLED_SELECT,
      });
      if (!now) throw new NotFoundException('Foto no encontrada');
      return this.current(companyId, now, dir);
    }
    if (photo.estiloKey) {
      const old = photoPath(dir, photo.estiloKey);
      if (old) await fs.rm(old, { force: true });
    }
    photo.estiloKey = storageKey;
    photo.estiloHash = input.hash;
    // Counters only, no data of the Business (§25).
    this.logger.log(
      `foto con estilo dibujada en ${Date.now() - started} ms (${jpeg.length} bytes)`,
    );
    return storageKey;
  }
}

/** Draws the styled file: the plan's backdrop, then the (adjusted) photo in its box. JPEG. */
export async function renderStyled(
  bytes: Buffer,
  input: {
    look: ReturnType<typeof lookOf>;
    paleta: Parameters<typeof styledPlan>[1];
    cutout: boolean;
    ajuste: ReturnType<typeof photoAdjustOf>;
  },
): Promise<Buffer> {
  const plan = styledPlan(input.look, input.paleta, { cutout: input.cutout });
  // The photo upright (EXIF), as RGBA pixels, at the size it takes in the box.
  const meta = await sharp(bytes).rotate().metadata();
  const turned = (meta.orientation ?? 1) >= 5;
  const width = (turned ? meta.height : meta.width) ?? plan.box.width;
  const height = (turned ? meta.width : meta.height) ?? plan.box.height;
  const place = placement(plan.box, plan.fit, width, height);
  const { data, info } = await sharp(bytes)
    .rotate()
    .resize(place.width, place.height, { fit: 'fill' })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  adjustPixels(data, info.channels, input.ajuste);
  let photo = sharp(data, {
    raw: { width: info.width, height: info.height, channels: info.channels },
  });
  // cover: crop what falls outside the box.
  const crop = {
    left: Math.max(0, plan.box.left - place.left),
    top: Math.max(0, plan.box.top - place.top),
    width: Math.min(place.width, plan.box.width),
    height: Math.min(place.height, plan.box.height),
  };
  if (plan.fit === 'cover') photo = photo.extract(crop);
  let layer = await photo.png().toBuffer();
  if (plan.frame) {
    const inner = Math.max(0, plan.frame.radius - plan.frame.border);
    layer = await sharp(layer)
      .composite([
        { input: Buffer.from(roundedMask(crop.width, crop.height, inner)), blend: 'dest-in' },
      ])
      .png()
      .toBuffer();
  }
  return sharp(Buffer.from(plan.backdropSvg))
    .resize(plan.side, plan.side)
    .flatten({ background: '#ffffff' })
    .composite([
      {
        input: layer,
        left: plan.fit === 'cover' ? plan.box.left : place.left,
        top: plan.fit === 'cover' ? plan.box.top : place.top,
        blend: plan.multiply ? 'multiply' : 'over',
      },
    ])
    .jpeg({ quality: 88, mozjpeg: true })
    .toBuffer();
}
