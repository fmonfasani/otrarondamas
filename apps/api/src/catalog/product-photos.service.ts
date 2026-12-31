import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { recordAudit } from '../auditoria/product-audit';
import {
  MAX_PHOTOS,
  PHOTO_MAX_BYTES,
  photoPath,
  photoStorageDir,
  isCutoutPng,
  reorder,
  retag,
  showsCutout,
  sniffPhoto,
  tagsOf,
  type PhotoVersion,
} from './product-photos';
import { PUBLIC_PRODUCT } from '../moderation/suspension';
import { LAST_PHOTO_OF_PUBLISHED } from './catalog-flags';
import { adjustOf, isNeutral } from './photo-adjust';

type ScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;

// updatedAt and sinFondoAt: the editor of the background (SSD-CAT-FOTO-001 FOTO-V03) checks them.
const PHOTO_SELECT = {
  id: true,
  orden: true,
  mimeType: true,
  sizeBytes: true,
  updatedAt: true,
  sinFondoAt: true,
  // PR-FOTO-04: the adjustment editor starts from what is saved.
  ajuste: true,
  ajusteOrigen: true,
} as const;
/** What the Fotos screen shows of a photo (SSD-CAT-FOTO-001). */
export const GALLERY_SELECT = {
  id: true,
  productoId: true,
  orden: true,
  etiquetas: true,
  textoAlternativo: true,
  sinFondoKey: true,
  sinFondoAt: true,
  usarSinFondo: true,
  ajuste: true,
  ajusteOrigen: true,
  createdAt: true,
  updatedAt: true,
} as const;

/** The folder of the photos; without one, photos are off (like chat files). */
export function requirePhotoDir(): string {
  const dir = photoStorageDir();
  if (!dir) {
    throw new ServiceUnavailableException('Las fotos de productos todavía no están habilitadas.');
  }
  return dir;
}

/** Removes stored files of photos (missing ones are fine); keys outside the folder are ignored. */
async function removeFiles(keys: Array<string | null>) {
  const dir = photoStorageDir();
  if (!dir) return;
  for (const key of keys) {
    const full = key ? photoPath(dir, key) : null;
    if (full) await fs.rm(full, { force: true });
  }
}

/**
 * Sends a product photo: its stored type (checked on upload), no sniffing, shown inline. A photo
 * never changes (a new one gets a new id), so it can be cached for long: privately in the panel,
 * publicly in the store.
 */
export function sendPhoto(
  res: Response,
  file: { path: string; mimeType: string },
  audience: 'private' | 'public' | 'revalidate',
) {
  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader(
    'Cache-Control',
    audience === 'public'
      ? 'public, max-age=31536000, immutable'
      : // PR-FOTO-05: the styled file keeps its URL and is drawn again when the style changes.
        audience === 'revalidate'
        ? 'private, no-cache'
        : 'private, max-age=86400',
  );
  res.sendFile(file.path);
}

/**
 * OR-B4-046 rule 12 — up to 5 photos per product, managed from Mercadería. The files go to the
 * server's volume, outside any web root, named by the Business and a random id; the rows go through
 * the Business's scoped client, so a product of another Business is simply not found. Adding,
 * removing and reordering photos are product edits in the audit trail.
 */
@Injectable()
export class ProductPhotosService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  private async productOf(db: ScopedClient, productId: string) {
    const product = await db.producto.findFirst({
      where: { id: productId },
      select: { id: true, nombre: true, publicado: true },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    return product;
  }

  private audit(
    tx: Parameters<typeof recordAudit>[0],
    companyId: string,
    userId: string,
    product: { id: string; nombre: string },
    before: number,
    after: number,
  ) {
    return recordAudit(tx, companyId, userId, {
      accion: 'PRODUCTO_EDITADO',
      entidad: 'Producto',
      entidadId: product.id,
      antes: { nombre: product.nombre, fotos: before },
      despues: { nombre: product.nombre, fotos: after },
    });
  }

  /** The photos of a product, in order. */
  async list(companyId: string, productId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    await this.productOf(db, productId);
    return db.productoFoto.findMany({
      where: { productoId: productId },
      orderBy: { orden: 'asc' },
      select: PHOTO_SELECT,
    });
  }

  /** Adds a photo at the end. The file is checked by its content; the 6th photo is refused. */
  async add(
    companyId: string,
    userId: string,
    productId: string,
    file: { buffer: Buffer; size: number } | undefined,
  ) {
    if (!file?.buffer?.length) throw new BadRequestException('Elegí una foto.');
    if (file.size > PHOTO_MAX_BYTES) {
      throw new BadRequestException('Cada foto puede pesar hasta 5 MB.');
    }
    const kind = sniffPhoto(file.buffer);
    if (!kind) throw new BadRequestException('Solo se pueden subir fotos JPG, PNG o WebP.');
    const dir = requirePhotoDir();
    const db = this.prismaFactory.forCompany(companyId);
    const product = await this.productOf(db, productId);

    const storageKey = `${companyId}/${randomUUID()}.${kind.ext}`;
    const full = photoPath(dir, storageKey) as string;
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, file.buffer);
    try {
      // Serializable: two uploads at the same time cannot both take the 5th place.
      return await db.$transaction(
        async (tx) => {
          const photos = await tx.productoFoto.findMany({
            where: { productoId: productId },
            orderBy: { orden: 'desc' },
            select: { orden: true },
          });
          if (photos.length >= MAX_PHOTOS) {
            throw new BadRequestException(`Cada producto lleva hasta ${MAX_PHOTOS} fotos.`);
          }
          const photo = await tx.productoFoto.create({
            data: {
              businessId: companyId,
              productoId: productId,
              orden: (photos[0]?.orden ?? -1) + 1,
              storageKey,
              mimeType: kind.mimeType,
              sizeBytes: file.size,
            },
            select: PHOTO_SELECT,
          });
          await this.audit(tx, companyId, userId, product, photos.length, photos.length + 1);
          return photo;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      await fs.rm(full, { force: true });
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException('Se estaban subiendo otras fotos a la vez. Probá de nuevo.');
      }
      throw error;
    }
  }

  /** Removes a photo; the rest keep their order. */
  async remove(companyId: string, userId: string, productId: string, photoId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const product = await this.productOf(db, productId);
    const photos = await db.productoFoto.findMany({
      where: { productoId: productId },
      orderBy: { orden: 'asc' },
      select: { id: true, storageKey: true, sinFondoKey: true, estiloKey: true },
    });
    const gone = photos.find((p) => p.id === photoId);
    if (!gone) throw new NotFoundException('Foto no encontrada');
    const rest = photos.filter((p) => p.id !== photoId);
    // Owner 2026-12-25: a published product always has a photo.
    if (product.publicado && rest.length === 0) {
      throw new BadRequestException(LAST_PHOTO_OF_PUBLISHED);
    }
    await db.$transaction(async (tx) => {
      await tx.productoFoto.delete({ where: { id: photoId } });
      for (const [orden, photo] of rest.entries()) {
        await tx.productoFoto.update({ where: { id: photo.id }, data: { orden } });
      }
      await this.audit(tx, companyId, userId, product, photos.length, rest.length);
    });
    // BR-FOTO-001: removing a photo removes its versions too.
    await removeFiles([gone.storageKey, gone.sinFondoKey, gone.estiloKey]);
    return this.list(companyId, productId);
  }

  /** Puts the given photos first, in that order (the first one is the store's photo). */
  async reorder(companyId: string, userId: string, productId: string, ids: string[]) {
    const db = this.prismaFactory.forCompany(companyId);
    const product = await this.productOf(db, productId);
    const photos = await db.productoFoto.findMany({
      where: { productoId: productId },
      orderBy: { orden: 'asc' },
      select: { id: true },
    });
    const order = reorder(
      photos.map((p) => p.id),
      ids,
    );
    await db.$transaction(async (tx) => {
      for (const [orden, id] of order.entries()) {
        await tx.productoFoto.update({ where: { id }, data: { orden } });
      }
      await this.audit(tx, companyId, userId, product, photos.length, photos.length);
    });
    return this.list(companyId, productId);
  }

  /**
   * SSD-CAT-FOTO-001 PR-FOTO-02: the tags and the alternative text of one photo. When the screen
   * sends the updatedAt it read, a photo changed since then refuses the change (409).
   */
  async update(
    companyId: string,
    userId: string,
    productId: string,
    photoId: string,
    data: {
      etiquetas?: string[];
      textoAlternativo?: string | null;
      usarSinFondo?: boolean;
      ajuste?: unknown;
      ajusteOrigen?: 'MANUAL' | 'IA';
      updatedAt?: string;
    },
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    const product = await this.productOf(db, productId);
    const photo = await db.productoFoto.findFirst({
      where: { id: photoId, productoId: productId },
      select: { etiquetas: true, textoAlternativo: true, ajuste: true, updatedAt: true },
    });
    if (!photo) throw new NotFoundException('No encontramos esa foto.');
    if (data.updatedAt && new Date(data.updatedAt).getTime() !== photo.updatedAt.getTime()) {
      throw new ConflictException('Esta foto cambió mientras la editabas. Volvé a abrirla.');
    }
    const change: Prisma.ProductoFotoUpdateInput = {};
    if (data.etiquetas !== undefined) {
      const tags = tagsOf(data.etiquetas);
      if (!tags) {
        throw new BadRequestException(
          'Cada foto lleva hasta 10 etiquetas, de 1 a 30 letras cada una.',
        );
      }
      change.etiquetas = tags;
    }
    if (data.textoAlternativo !== undefined) {
      change.textoAlternativo = data.textoAlternativo?.trim() || null;
    }
    if (data.usarSinFondo !== undefined) change.usarSinFondo = data.usarSinFondo;
    if (data.ajuste !== undefined) {
      // §24.3: null (or an adjustment that changes nothing) takes it away.
      const ajuste = data.ajuste === null ? null : adjustOf(data.ajuste);
      if (data.ajuste !== null && !ajuste)
        throw new BadRequestException('Ese ajuste no es válido.');
      const kept = ajuste && !isNeutral(ajuste) ? ajuste : null;
      change.ajuste = kept ?? Prisma.DbNull;
      change.ajusteOrigen = kept ? (data.ajusteOrigen ?? 'MANUAL') : null;
    }
    return db.$transaction(async (tx) => {
      const updated = await tx.productoFoto.update({
        where: { id: photoId },
        data: change,
        select: GALLERY_SELECT,
      });
      if (change.etiquetas !== undefined) {
        await recordAudit(tx, companyId, userId, {
          accion: 'PRODUCTO_EDITADO',
          entidad: 'Producto',
          entidadId: product.id,
          antes: { nombre: product.nombre, foto: photoId, etiquetas: photo.etiquetas },
          despues: { nombre: product.nombre, foto: photoId, etiquetas: updated.etiquetas },
        });
      }
      if (change.ajuste !== undefined) {
        await recordAudit(tx, companyId, userId, {
          accion: 'PRODUCTO_EDITADO',
          entidad: 'Producto',
          entidadId: product.id,
          antes: { nombre: product.nombre, foto: photoId, ajuste: photo.ajuste },
          despues: {
            nombre: product.nombre,
            foto: photoId,
            ajuste: updated.ajuste,
            ajusteOrigen: updated.ajusteOrigen,
          },
        });
      }
      return updated;
    });
  }

  /**
   * BR-FOTO-013: adds and takes away tags in up to 100 photos. A photo of another Business is not
   * found by the scoped client, so it is simply not counted; a photo that would end with more
   * than 10 tags is left as it was and counted apart.
   */
  async retagMany(
    companyId: string,
    userId: string,
    ids: string[],
    add: string[],
    remove: string[],
  ) {
    const adding = tagsOf(add);
    const removing = tagsOf(remove);
    if (!adding || !removing || adding.length + removing.length === 0) {
      throw new BadRequestException('Cada etiqueta tiene de 1 a 30 letras.');
    }
    const db = this.prismaFactory.forCompany(companyId);
    const photos = await db.productoFoto.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, etiquetas: true, Producto: { select: { id: true, nombre: true } } },
    });
    let cambiadas = 0;
    let sinLugar = 0;
    await db.$transaction(async (tx) => {
      for (const photo of photos) {
        const next = retag(photo.etiquetas, adding, removing);
        if (!next) {
          sinLugar += 1;
          continue;
        }
        if (next.join('\n') === photo.etiquetas.join('\n')) continue;
        await tx.productoFoto.update({ where: { id: photo.id }, data: { etiquetas: next } });
        await recordAudit(tx, companyId, userId, {
          accion: 'PRODUCTO_EDITADO',
          entidad: 'Producto',
          entidadId: photo.Producto.id,
          antes: { nombre: photo.Producto.nombre, foto: photo.id, etiquetas: photo.etiquetas },
          despues: { nombre: photo.Producto.nombre, foto: photo.id, etiquetas: next },
        });
        cambiadas += 1;
      }
    });
    return { cambiadas, sinLugar, encontradas: photos.length };
  }

  /**
   * SSD-CAT-FOTO-001 PR-FOTO-03: keeps the version without background of a photo (a PNG made in
   * the browser, BR-FOTO-004). The original is never touched (BR-FOTO-001); a previous version is
   * replaced, and its file removed once the new one is saved. When the screen sends the updatedAt
   * it read, a photo changed meanwhile refuses it (409) and the new file is removed.
   */
  async saveCutout(
    companyId: string,
    userId: string,
    productId: string,
    photoId: string,
    file: { buffer: Buffer; size: number } | undefined,
    updatedAt: string | undefined,
  ) {
    if (!file?.buffer?.length) throw new BadRequestException('Falta la foto sin fondo.');
    if (file.size > PHOTO_MAX_BYTES || !isCutoutPng(file.buffer)) {
      throw new BadRequestException(
        'La foto sin fondo tiene que ser PNG de hasta 5 MB y 2000 px de lado.',
      );
    }
    const dir = requirePhotoDir();
    const db = this.prismaFactory.forCompany(companyId);
    const product = await this.productOf(db, productId);
    const photo = await this.photoOf(db, productId, photoId);
    this.assertFresh(photo.updatedAt, updatedAt);

    const storageKey = `${companyId}/${randomUUID()}.png`;
    const full = photoPath(dir, storageKey) as string;
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, file.buffer);
    let previous: string | null = null;
    try {
      const saved = await db.$transaction(async (tx) => {
        const current = await tx.productoFoto.findFirst({
          where: { id: photoId, productoId: productId },
          select: { sinFondoKey: true, updatedAt: true },
        });
        if (!current) throw new NotFoundException('No encontramos esa foto.');
        this.assertFresh(current.updatedAt, updatedAt);
        previous = current.sinFondoKey;
        const updated = await tx.productoFoto.update({
          where: { id: photoId },
          data: { sinFondoKey: storageKey, sinFondoBytes: file.size, sinFondoAt: new Date() },
          select: GALLERY_SELECT,
        });
        await this.cutoutAudit(tx, companyId, userId, product, photoId, Boolean(previous), true);
        return updated;
      });
      await removeFiles([previous]);
      return saved;
    } catch (error) {
      await fs.rm(full, { force: true });
      throw error;
    }
  }

  /** PR-FOTO-03: drops the version without background; the store goes back to the original. */
  async removeCutout(companyId: string, userId: string, productId: string, photoId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const product = await this.productOf(db, productId);
    const photo = await this.photoOf(db, productId, photoId);
    if (!photo.sinFondoKey)
      throw new NotFoundException('Esta foto no tiene una versión sin fondo.');
    const updated = await db.$transaction(async (tx) => {
      const done = await tx.productoFoto.update({
        where: { id: photoId },
        data: { sinFondoKey: null, sinFondoBytes: null, sinFondoAt: null },
        select: GALLERY_SELECT,
      });
      await this.cutoutAudit(tx, companyId, userId, product, photoId, true, false);
      return done;
    });
    await removeFiles([photo.sinFondoKey]);
    return updated;
  }

  private async photoOf(db: ScopedClient, productId: string, photoId: string) {
    const photo = await db.productoFoto.findFirst({
      where: { id: photoId, productoId: productId },
      select: { sinFondoKey: true, updatedAt: true },
    });
    if (!photo) throw new NotFoundException('No encontramos esa foto.');
    return photo;
  }

  private assertFresh(current: Date, read: string | undefined) {
    if (read && new Date(read).getTime() !== current.getTime()) {
      throw new ConflictException('Esta foto cambió mientras la editabas. Volvé a abrirla.');
    }
  }

  private cutoutAudit(
    tx: Parameters<typeof recordAudit>[0],
    companyId: string,
    userId: string,
    product: { id: string; nombre: string },
    photoId: string,
    before: boolean,
    after: boolean,
  ) {
    return recordAudit(tx, companyId, userId, {
      accion: 'PRODUCTO_EDITADO',
      entidad: 'Producto',
      entidadId: product.id,
      antes: { nombre: product.nombre, foto: photoId, sinFondo: before },
      despues: { nombre: product.nombre, foto: photoId, sinFondo: after },
    });
  }

  /**
   * The file of a photo. In the store (`publishedOnly`) only a photo of a published, active
   * product is found; in the panel, any product of the Business.
   */
  async file(
    companyId: string,
    productId: string,
    photoId: string,
    options: { publishedOnly: boolean; version?: PhotoVersion },
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    const photo = await db.productoFoto.findFirst({
      where: {
        id: photoId,
        productoId: productId,
        ...(options.publishedOnly ? { Producto: PUBLIC_PRODUCT } : {}),
      },
      select: {
        storageKey: true,
        mimeType: true,
        sinFondoKey: true,
        sinFondoAt: true,
        usarSinFondo: true,
      },
    });
    if (!photo) throw new NotFoundException('Foto no encontrada');
    // SSD-CAT-FOTO-001: «sin-fondo» only when there is one; «tienda» is what the store shows.
    const version = options.version ?? 'original';
    const cutout =
      (version === 'sin-fondo' && photo.sinFondoKey) || (version === 'tienda' && showsCutout(photo))
        ? photo.sinFondoKey
        : null;
    if (version === 'sin-fondo' && !cutout) throw new NotFoundException('Foto no encontrada');
    const dir = photoStorageDir();
    const full = dir ? photoPath(dir, cutout ?? photo.storageKey) : null;
    if (!full) throw new NotFoundException('Foto no encontrada');
    try {
      await fs.access(full);
    } catch {
      throw new NotFoundException('Foto no encontrada');
    }
    return { path: full, mimeType: cutout ? 'image/png' : photo.mimeType };
  }
}
