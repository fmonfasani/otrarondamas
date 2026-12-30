import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { planSummary } from './planes';
import { recordAudit } from '../auditoria/audit-catalog';
import { pricingSettingsOf, type PricingSettings } from './pricing-settings';
import { locationOf, type StoreLocation } from './ubicacion';
import { deliveryOf, WAPSELL_DELIVERY, type DeliverySettings } from './envio';
import { readTransfer, transferAudit, transferOf } from './transferencia';
import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { PHOTO_MAX_BYTES, photoPath, sniffPhoto } from '../catalog/product-photos';
import { requirePhotoDir } from '../catalog/product-photos.service';
import {
  brandOf,
  FOOTER_MAX,
  initialsOf,
  logoText,
  LOGO_SHAPES,
  paletteOf,
  PALETTES,
  panelBrand,
  storedBrand,
  type Brand,
  type Cover,
  knownPalette,
  type LogoFill,
  type LogoLetters,
  type LogoShape,
} from './marca';
import { productStyleOf, type ProductStyle } from './publicacion';

/** The logo file: a little smaller than a product photo is enough. */
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;

type UploadedPicture = { buffer: Buffer; size: number };

/** What the Owner changes in «Tu marca» (everything optional; what is missing stays). */
/** The fields that came with a value: a DTO carries the missing ones as undefined. */
const given = (change: object = {}) =>
  Object.fromEntries(Object.entries(change).filter(([, value]) => value !== undefined));

export type BrandChange = {
  paleta?: string;
  /** A generated logo; null removes the logo (an uploaded file is removed with removeLogo). */
  logoGenerado?: {
    texto: string;
    forma: LogoShape;
    relleno?: LogoFill;
    letra?: LogoLetters;
    color?: string | null;
  } | null;
  logoEnComprobantes?: boolean;
  contactoEnComprobantes?: boolean;
  pie?: string;
  /** OR-B4-072: only what changes; the rest of the style stays. */
  publicacion?: Partial<ProductStyle>;
};

/** What a customer can see of the Business: kept in Empresa.configuracion.negocio. */
export type BusinessContact = {
  telefono: string;
  direccion: string;
  horario: string;
  descripcion: string;
};

const CONTACT_KEYS: Array<keyof BusinessContact> = [
  'telefono',
  'direccion',
  'horario',
  'descripcion',
];

/** How the store shows the Catálogo: kept in Empresa.configuracion.tienda (OR-B4-046 rule 3). */
export type StoreSettings = {
  /** Hide published products without stock; otherwise they show «Sin stock». */
  ocultarSinStock: boolean;
  /** Marketplace (Owner, 2026-11-26): shows in Wapsell's explorer; on unless the Owner turns it off. */
  enExplorador: boolean;
};

export function storeSettingsOf(configuracion: Prisma.JsonValue | null): StoreSettings {
  const raw = ((configuracion ?? {}) as { tienda?: Record<string, unknown> }).tienda ?? {};
  return {
    ocultarSinStock: raw.ocultarSinStock === true,
    enExplorador: raw.enExplorador !== false,
  };
}

export function contactOf(configuracion: Prisma.JsonValue | null): BusinessContact {
  const raw = ((configuracion ?? {}) as { negocio?: Record<string, unknown> }).negocio ?? {};
  return Object.fromEntries(
    CONTACT_KEYS.map((k) => [k, typeof raw[k] === 'string' ? (raw[k] as string) : '']),
  ) as BusinessContact;
}

/**
 * Ajustes del negocio — its name and the contact details the store shows. The slug (store
 * address) is not editable here: changing it would break every link already shared.
 */
@Injectable()
export class NegocioService {
  constructor(private readonly prisma: PrismaService) {}

  async get(companyId: string) {
    const business = await this.prisma.empresa.findUnique({
      where: { id: companyId },
      select: { nombre: true, slug: true, configuracion: true },
    });
    if (!business) throw new NotFoundException('Negocio no encontrado');
    return {
      nombre: business.nombre,
      slug: business.slug,
      ...contactOf(business.configuracion),
      ...storeSettingsOf(business.configuracion),
      ...pricingSettingsOf(business.configuracion),
    };
  }

  /** D-PLT-03 — the Business's Wapsell plan, to read: only Wapsell changes it. */
  async plan(companyId: string) {
    const business = await this.prisma.empresa.findUnique({
      where: { id: companyId },
      select: { plan: true, planDesde: true },
    });
    if (!business) throw new NotFoundException('Negocio no encontrado');
    return planSummary(business.plan, business.planDesde);
  }

  /** OR-B4-051 rule 1: the payment-method discounts, kept in configuracion.precios, audited. */
  async updatePricing(companyId: string, userId: string, data: PricingSettings) {
    return this.prisma.$transaction(async (tx) => {
      const business = await tx.empresa.findUnique({
        where: { id: companyId },
        select: { configuracion: true },
      });
      if (!business) throw new NotFoundException('Negocio no encontrado');
      const before = pricingSettingsOf(business.configuracion);
      const after = pricingSettingsOf({ precios: data } as Prisma.JsonValue);
      const current = (business.configuracion ?? {}) as Record<string, unknown>;
      await tx.empresa.update({
        where: { id: companyId },
        data: { configuracion: { ...current, precios: after } as Prisma.InputJsonValue },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'NEGOCIO_DESCUENTOS_MEDIO_PAGO',
        entidad: 'Empresa',
        entidadId: companyId,
        antes: before,
        despues: after,
      });
      return after;
    });
  }

  async update(
    companyId: string,
    userId: string,
    data: { nombre: string } & Partial<BusinessContact> & Partial<StoreSettings>,
  ) {
    const before = await this.get(companyId);
    const nombre = data.nombre.trim();
    const contact = Object.fromEntries(
      CONTACT_KEYS.map((k) => [k, (data[k] ?? before[k]).trim()]),
    ) as BusinessContact;
    const store: StoreSettings = {
      ocultarSinStock: data.ocultarSinStock ?? before.ocultarSinStock,
      enExplorador: data.enExplorador ?? before.enExplorador,
    };
    try {
      await this.prisma.$transaction(async (tx) => {
        const business = await tx.empresa.findUniqueOrThrow({
          where: { id: companyId },
          select: { configuracion: true },
        });
        const current = (business.configuracion ?? {}) as Record<string, unknown>;
        const config = {
          ...current,
          negocio: contact,
          tienda: { ...((current.tienda ?? {}) as Record<string, unknown>), ...store },
        };
        await tx.empresa.update({
          where: { id: companyId },
          data: { nombre, configuracion: config as Prisma.InputJsonValue },
        });
        await tx.auditLog.create({
          data: {
            businessId: companyId,
            usuarioId: userId,
            accion: 'UPDATE',
            entidadAfectada: 'Empresa',
            entidadId: companyId,
            valoresAnteriores: before,
            valoresPosteriores: { nombre, ...contact, ...store },
          },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya hay otro negocio con ese nombre en Wapsell.');
      }
      throw error;
    }
    return this.get(companyId);
  }

  /**
   * Marketplace, step 4 — the store's place on the map, and what to search it from (the address
   * of Ajustes and the city and province of the profile).
   */
  async location(companyId: string) {
    const business = await this.prisma.empresa.findUnique({
      where: { id: companyId },
      select: { configuracion: true },
    });
    if (!business) throw new NotFoundException('Negocio no encontrado');
    const perfil =
      ((business.configuracion ?? {}) as { perfil?: Record<string, unknown> }).perfil ?? {};
    const text = (k: string) => (typeof perfil[k] === 'string' ? (perfil[k] as string) : '');
    return {
      ubicacion: locationOf(business.configuracion),
      sugerida: {
        direccion: contactOf(business.configuracion).direccion,
        ciudad: text('ciudad'),
        provincia: text('provincia'),
      },
    };
  }

  /** The Owner confirms the pin (or removes it with null). Audited. */
  async setLocation(
    companyId: string,
    userId: string,
    data: Omit<StoreLocation, 'confirmadaAt'> | null,
    now = new Date(),
  ) {
    return this.prisma.$transaction(async (tx) => {
      const business = await tx.empresa.findUnique({
        where: { id: companyId },
        select: { configuracion: true },
      });
      if (!business) throw new NotFoundException('Negocio no encontrado');
      const before = locationOf(business.configuracion);
      const after: StoreLocation | null = data
        ? { ...data, direccion: data.direccion.trim(), confirmadaAt: now.toISOString() }
        : null;
      const { ubicacion: _old, ...rest } = (business.configuracion ?? {}) as Record<
        string,
        unknown
      >;
      void _old;
      await tx.empresa.update({
        where: { id: companyId },
        data: {
          configuracion: (after ? { ...rest, ubicacion: after } : rest) as Prisma.InputJsonValue,
        },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'NEGOCIO_UBICACION',
        entidad: 'Empresa',
        entidadId: companyId,
        antes: before,
        despues: after,
      });
      return { ubicacion: after };
    });
  }

  /** OR-B4-054 — the store's delivery and pickup, and whether its pin is on the map. */
  async delivery(companyId: string) {
    const business = await this.prisma.empresa.findUnique({
      where: { id: companyId },
      select: { configuracion: true },
    });
    if (!business) throw new NotFoundException('Negocio no encontrado');
    return {
      envios: deliveryOf(business.configuracion),
      ubicacionConfirmada: locationOf(business.configuracion) !== null,
      minimos: WAPSELL_DELIVERY,
    };
  }

  /**
   * The Owner sets delivery and pickup. Delivery needs the store's pin (the fee is measured from
   * it) and never costs less than Wapsell's fee. Audited.
   */
  async setDelivery(companyId: string, userId: string, data: DeliverySettings) {
    if (!data.envio && !data.retiro) {
      throw new BadRequestException('Ofrecé envío, retiro en el local o los dos.');
    }
    if (data.base < WAPSELL_DELIVERY.base || data.porKm < WAPSELL_DELIVERY.porKm) {
      throw new BadRequestException(
        'El envío no puede costar menos que el de Wapsell: $ 2.500 más $ 500 por km.',
      );
    }
    return await this.prisma.$transaction(async (tx) => {
      const business = await tx.empresa.findUnique({
        where: { id: companyId },
        select: { configuracion: true },
      });
      if (!business) throw new NotFoundException('Negocio no encontrado');
      if (data.envio && !locationOf(business.configuracion)) {
        throw new BadRequestException(
          'Para hacer envíos, primero marcá tu negocio en el mapa: el envío se mide desde ahí.',
        );
      }
      const before = deliveryOf(business.configuracion);
      const after = deliveryOf({ envios: data });
      const config = (business.configuracion ?? {}) as Record<string, unknown>;
      await tx.empresa.update({
        where: { id: companyId },
        data: { configuracion: { ...config, envios: after } as Prisma.InputJsonValue },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'NEGOCIO_ENVIOS',
        entidad: 'Empresa',
        entidadId: companyId,
        antes: before,
        despues: after,
      });
      return { envios: after };
    });
  }

  /** D-PAY-21 — the account the store's customers transfer to, as the Owner left it. */
  async transfer(companyId: string) {
    const business = await this.prisma.empresa.findUnique({
      where: { id: companyId },
      select: { configuracion: true },
    });
    if (!business) throw new NotFoundException('Negocio no encontrado');
    return { transferencia: transferOf(business.configuracion) };
  }

  /**
   * D-PAY-21 / BR-PAY-034 — the Owner sets the transfer account and turns transfers on or off.
   * The CBU/CVU's check digits and the alias format are checked; the audit keeps only whether it
   * is on and the account's last digits.
   */
  async setTransfer(
    companyId: string,
    userId: string,
    input: { activo?: unknown; alias?: unknown; cbu?: unknown; titular?: unknown },
  ) {
    const read = readTransfer(input);
    if ('error' in read) throw new BadRequestException(read.error);
    const after = read.settings;
    return await this.prisma.$transaction(async (tx) => {
      const business = await tx.empresa.findUnique({
        where: { id: companyId },
        select: { configuracion: true },
      });
      if (!business) throw new NotFoundException('Negocio no encontrado');
      const before = transferOf(business.configuracion);
      const config = (business.configuracion ?? {}) as Record<string, unknown>;
      await tx.empresa.update({
        where: { id: companyId },
        data: { configuracion: { ...config, transferencia: after } as Prisma.InputJsonValue },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'NEGOCIO_TRANSFERENCIA',
        entidad: 'Empresa',
        entidadId: companyId,
        antes: transferAudit(before),
        despues: transferAudit(after),
      });
      return { transferencia: after };
    });
  }

  // ---------------------------------------------------------------------------------------------
  // Tu marca (Owner decision 2026-12-01): palette, logo and documents, in configuracion.marca.

  private async brandRow(companyId: string) {
    const business = await this.prisma.empresa.findUnique({
      where: { id: companyId },
      select: { nombre: true, configuracion: true },
    });
    if (!business) throw new NotFoundException('Negocio no encontrado');
    return business;
  }

  /** The brand and the choices the panel offers. */
  async brand(companyId: string) {
    const business = await this.brandRow(companyId);
    return {
      ...panelBrand(brandOf(business.configuracion)),
      opciones: { paletas: PALETTES, formas: LOGO_SHAPES, iniciales: initialsOf(business.nombre) },
    };
  }

  /** Writes the brand and its audit entry in one transaction. */
  private async saveBrand(
    companyId: string,
    userId: string,
    accion: 'NEGOCIO_MARCA' | 'NEGOCIO_LOGO' | 'NEGOCIO_PORTADA',
    change: (current: Brand) => Brand,
  ) {
    return this.prisma.$transaction(async (tx) => {
      const business = await tx.empresa.findUnique({
        where: { id: companyId },
        select: { configuracion: true },
      });
      if (!business) throw new NotFoundException('Negocio no encontrado');
      const before = brandOf(business.configuracion);
      const after = change(before);
      const config = (business.configuracion ?? {}) as Record<string, unknown>;
      await tx.empresa.update({
        where: { id: companyId },
        data: { configuracion: { ...config, marca: storedBrand(after) } as Prisma.InputJsonValue },
      });
      await recordAudit(tx, companyId, userId, {
        accion,
        entidad: 'Empresa',
        entidadId: companyId,
        antes: panelBrand(before),
        despues: panelBrand(after),
      });
      return { before, after };
    });
  }

  async updateBrand(companyId: string, userId: string, data: BrandChange) {
    if (data.paleta !== undefined && !knownPalette(data.paleta)) {
      throw new BadRequestException('Elegí una de las paletas o un color como #1D4ED8.');
    }
    let generated: Brand['logo'] | undefined;
    if (data.logoGenerado === null) generated = null;
    else if (data.logoGenerado) {
      const texto = logoText(data.logoGenerado.texto);
      if (!texto) throw new BadRequestException('Escribí hasta 3 letras o números para tu logo.');
      const { forma, relleno = 'PLENO', letra = 'MODERNA', color = null } = data.logoGenerado;
      const own = color === null ? null : knownPalette(color);
      if (color !== null && !own) {
        throw new BadRequestException('Elegí un color para el logo, como #1D4ED8.');
      }
      generated = { tipo: 'GENERADO', texto, forma, relleno, letra, color: own?.id ?? null };
    }
    const styleColor = data.publicacion?.color ?? null;
    if (styleColor !== null && !knownPalette(styleColor)) {
      throw new BadRequestException('Elegí un color para el fondo, como #1D4ED8.');
    }
    const { before, after } = await this.saveBrand(
      companyId,
      userId,
      'NEGOCIO_MARCA',
      (current) => ({
        ...current,
        paleta: data.paleta !== undefined ? paletteOf(data.paleta) : current.paleta,
        logo: generated !== undefined ? generated : current.logo,
        documentos: {
          logoEnComprobantes: data.logoEnComprobantes ?? current.documentos.logoEnComprobantes,
          contactoEnComprobantes:
            data.contactoEnComprobantes ?? current.documentos.contactoEnComprobantes,
          pie: (data.pie ?? current.documentos.pie).trim().slice(0, FOOTER_MAX),
        },
        publicacion: productStyleOf({ ...current.publicacion, ...given(data.publicacion) }),
      }),
    );
    // A generated logo (or none) replaces an uploaded file: the file goes too.
    if (generated !== undefined) await this.deleteOldFile(logoKey(before), logoKey(after));
    return this.brand(companyId);
  }

  /** Keeps a new picture of the brand and points the brand to it; if that fails, no file is left. */
  private async storeBrandFile(
    companyId: string,
    buffer: Buffer,
    notAPhoto: string,
    save: (file: Cover) => Promise<unknown>,
  ) {
    const kind = sniffPhoto(buffer);
    if (!kind) throw new BadRequestException(notAPhoto);
    const dir = requirePhotoDir();
    const version = randomUUID();
    const storageKey = `marca/${companyId}/${version}.${kind.ext}`;
    const full = photoPath(dir, storageKey) as string;
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, buffer);
    try {
      await save({ storageKey, mimeType: kind.mimeType, version });
    } catch (error) {
      await fs.unlink(full).catch(() => undefined);
      throw error;
    }
  }

  private async saveLogo(companyId: string, userId: string, logo: Brand['logo']) {
    const { before, after } = await this.saveBrand(
      companyId,
      userId,
      'NEGOCIO_LOGO',
      (current) => ({
        ...current,
        logo,
      }),
    );
    await this.deleteOldFile(logoKey(before), logoKey(after));
  }

  private async saveCover(companyId: string, userId: string, portada: Cover | null) {
    const { before, after } = await this.saveBrand(
      companyId,
      userId,
      'NEGOCIO_PORTADA',
      (current) => ({ ...current, portada }),
    );
    await this.deleteOldFile(before.portada?.storageKey, after.portada?.storageKey);
  }

  /** The Owner's own logo: JPG, PNG or WebP (read from its bytes), up to 2 MB. */
  async setLogo(companyId: string, userId: string, file: UploadedPicture | undefined) {
    if (!file?.buffer?.length) throw new BadRequestException('Elegí la imagen de tu logo.');
    if (file.size > LOGO_MAX_BYTES)
      throw new BadRequestException('El logo puede pesar hasta 2 MB.');
    await this.storeBrandFile(
      companyId,
      file.buffer,
      'El logo tiene que ser JPG, PNG o WebP.',
      (stored) => this.saveLogo(companyId, userId, { tipo: 'IMAGEN', ...stored }),
    );
    return this.brand(companyId);
  }

  async removeLogo(companyId: string, userId: string) {
    await this.saveLogo(companyId, userId, null);
    return this.brand(companyId);
  }

  /** The cover (Owner, 2026-12-29): the wide picture of the panel's Inicio, up to 5 MB. */
  async setCover(companyId: string, userId: string, file: UploadedPicture | undefined) {
    if (!file?.buffer?.length) throw new BadRequestException('Elegí la imagen de tu portada.');
    if (file.size > PHOTO_MAX_BYTES)
      throw new BadRequestException('La portada puede pesar hasta 5 MB.');
    await this.storeBrandFile(
      companyId,
      file.buffer,
      'La portada tiene que ser JPG, PNG o WebP.',
      (stored) => this.saveCover(companyId, userId, stored),
    );
    return this.brand(companyId);
  }

  async removeCover(companyId: string, userId: string) {
    await this.saveCover(companyId, userId, null);
    return this.brand(companyId);
  }

  /** The uploaded logo file of a Business, or 404. */
  async logoFile(companyId: string) {
    const { logo } = brandOf((await this.brandRow(companyId)).configuracion);
    return this.brandFile(logo?.tipo === 'IMAGEN' ? logo : null, 'Este negocio no tiene logo');
  }

  /** The cover file of a Business, or 404. */
  async coverFile(companyId: string) {
    const { portada } = brandOf((await this.brandRow(companyId)).configuracion);
    return this.brandFile(portada, 'Este negocio no tiene portada');
  }

  private brandFile(file: Cover | null, missing: string) {
    const full = file && photoPath(requirePhotoDir(), file.storageKey);
    if (!file || !full) throw new NotFoundException(missing);
    return { path: full, mimeType: file.mimeType };
  }

  /** Best effort: the old file is gone once nothing points to it. */
  private async deleteOldFile(before: string | undefined, after: string | undefined) {
    if (!before || before === after) return;
    const full = photoPath(requirePhotoDir(), before);
    if (full) await fs.unlink(full).catch(() => undefined);
  }
}

const logoKey = ({ logo }: Brand) => (logo?.tipo === 'IMAGEN' ? logo.storageKey : undefined);
