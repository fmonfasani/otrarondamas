import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma, TipoIdentificador, UnidadBase } from '@prisma/client';
import type { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import {
  GTIN_TYPES,
  classifyCode,
  gtinTypeOf,
  gtinVariants,
  looksLikeWapsellQr,
} from './product-identifiers';

type CompanyScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type CompanyScopedTx = Parameters<Parameters<CompanyScopedClient['$transaction']>[0]>[0];
export type CodeReader = Pick<
  CompanyScopedTx,
  'producto' | 'presentacion' | 'identificadorProducto' | 'productoProveedor'
>;

export const RESOLVED_PRODUCT_SELECT = {
  id: true,
  nombre: true,
  codigoInterno: true,
  unidadBase: true,
  activo: true,
  publicado: true,
  controlaVencimiento: true,
} as const satisfies Prisma.ProductoSelect;

export type ResolvedProduct = {
  id: string;
  nombre: string;
  codigoInterno: string;
  unidadBase: UnidadBase;
  activo: boolean;
  publicado: boolean;
  controlaVencimiento: boolean;
};

/** What a read code names: a product, and the presentation when it was a box's barcode. */
export type ResolvedCode = {
  producto: ResolvedProduct;
  presentacion: { id: string; nombre: string; factorConversion: number } | null;
  tipoIdentificador: TipoIdentificador;
  /** The code as normalized (the token for a QR). */
  codigo: string;
};

type Candidate = Omit<ResolvedCode, 'codigo'>;

const NOT_FOUND =
  'No encontramos un producto con ese código. Revisá que esté cargado en Mercadería.';

/**
 * Machine-readable reasons for a code that names no product (D-INVQR-09), so the count offers
 * to attach an unknown code and never offers it for a Wapsell QR:
 * - CODIGO_NO_ENCONTRADO: a code this business does not have yet; it can be attached;
 * - QR_NO_ENCONTRADO: a Wapsell QR that is not one of this business's products;
 * - QR_REEMPLAZADO: a Wapsell QR of this business that was replaced.
 */
export type CodeNotFoundReason = 'CODIGO_NO_ENCONTRADO' | 'QR_NO_ENCONTRADO' | 'QR_REEMPLAZADO';

const notFound = (code: CodeNotFoundReason, message = NOT_FOUND) =>
  new NotFoundException({ code, message });

/**
 * SSD-INV-QR-001 §10.4 — resolves a read code inside one business (the scoped client keeps
 * another business's codes out, UAT-11). Where it looks, in this order:
 * - a Wapsell QR (its URL, `WPS-…` or the bare token): IdentificadorProducto QR_WAPSELL;
 * - a valid GTIN: Producto.codigoBarras, Presentacion.codigoBarras (counts its factor) and the
 *   GTINs kept as identifiers, as one code whatever its leading zeros;
 * - any other text: Producto.codigoInterno, supplier and own codes kept as identifiers, and
 *   ProductoProveedor.codigoProveedor.
 * A code that names two products is refused: counting it would be a guess.
 */
export async function resolveCode(db: CodeReader, raw: string): Promise<ResolvedCode> {
  const read = classifyCode(raw);
  if (!read) throw new BadRequestException('Leé o escribí un código.');

  if (read.kind === 'qr') {
    const qr = await db.identificadorProducto.findFirst({
      where: { tipo: 'QR_WAPSELL', valor: read.token },
      select: { activo: true, Producto: { select: RESOLVED_PRODUCT_SELECT } },
    });
    if (qr?.activo) {
      return {
        producto: qr.Producto,
        presentacion: null,
        tipoIdentificador: 'QR_WAPSELL',
        codigo: read.token,
      };
    }
    // A bare 8-character code may also be someone's own code.
    const asText = await byText(db, read.token);
    if (asText.length > 0) return pick(asText, read.token);
    if (qr) {
      throw notFound(
        'QR_REEMPLAZADO',
        'Ese QR fue reemplazado: imprimí la etiqueta nueva del producto.',
      );
    }
    // A bare token-shaped text may be an own code not loaded yet; a printed QR may not.
    throw notFound(looksLikeWapsellQr(raw) ? 'QR_NO_ENCONTRADO' : 'CODIGO_NO_ENCONTRADO');
  }

  if (read.kind === 'gtin') {
    const found = await byGtin(db, read.digits);
    if (found.length > 0) return pick(found, read.digits);
    // A number with a right check digit may still be an internal code.
    const asText = await byText(db, read.digits);
    if (asText.length > 0) return pick(asText, read.digits);
    throw notFound('CODIGO_NO_ENCONTRADO');
  }

  const found = await byText(db, read.value);
  if (found.length > 0) return pick(found, read.value);
  // A URL that is not a Wapsell QR reads as text; it is not a code to attach either.
  throw notFound(looksLikeWapsellQr(raw) ? 'QR_NO_ENCONTRADO' : 'CODIGO_NO_ENCONTRADO');
}

async function byGtin(db: CodeReader, digits: string): Promise<Candidate[]> {
  const variants = gtinVariants(digits);
  const [products, presentations, identifiers] = await Promise.all([
    db.producto.findMany({
      where: { codigoBarras: { in: variants } },
      select: { ...RESOLVED_PRODUCT_SELECT, codigoBarras: true },
    }),
    db.presentacion.findMany({
      where: { codigoBarras: { in: variants }, activo: true },
      select: {
        id: true,
        nombre: true,
        factorConversion: true,
        codigoBarras: true,
        Producto: { select: RESOLVED_PRODUCT_SELECT },
      },
    }),
    db.identificadorProducto.findMany({
      where: { tipo: { in: [...GTIN_TYPES] }, valor: { in: variants }, activo: true },
      select: { tipo: true, Producto: { select: RESOLVED_PRODUCT_SELECT } },
    }),
  ]);
  const own = (code: string | null) => gtinTypeOf(code ?? digits) ?? 'EAN13';
  return [
    ...products.map(({ codigoBarras, ...producto }) => ({
      producto,
      presentacion: null,
      tipoIdentificador: own(codigoBarras),
    })),
    ...presentations.map((p) => ({
      producto: p.Producto,
      presentacion: {
        id: p.id,
        nombre: p.nombre,
        factorConversion: p.factorConversion.toNumber(),
      },
      tipoIdentificador: own(p.codigoBarras),
    })),
    ...identifiers.map((i) => ({
      producto: i.Producto,
      presentacion: null,
      tipoIdentificador: i.tipo,
    })),
  ];
}

async function byText(db: CodeReader, value: string): Promise<Candidate[]> {
  const [products, identifiers, supplierCodes] = await Promise.all([
    db.producto.findMany({
      where: { codigoInterno: { equals: value, mode: 'insensitive' } },
      select: RESOLVED_PRODUCT_SELECT,
    }),
    db.identificadorProducto.findMany({
      where: { tipo: { in: ['PROVEEDOR', 'OTRO'] }, valor: value, activo: true },
      select: { tipo: true, Producto: { select: RESOLVED_PRODUCT_SELECT } },
    }),
    db.productoProveedor.findMany({
      where: { codigoProveedor: { equals: value, mode: 'insensitive' } },
      select: { Producto: { select: RESOLVED_PRODUCT_SELECT } },
    }),
  ]);
  return [
    ...products.map((producto) => ({
      producto,
      presentacion: null,
      tipoIdentificador: 'OTRO' as const,
    })),
    ...identifiers.map((i) => ({
      producto: i.Producto,
      presentacion: null,
      tipoIdentificador: i.tipo,
    })),
    ...supplierCodes.map((s) => ({
      producto: s.Producto,
      presentacion: null,
      tipoIdentificador: 'PROVEEDOR' as const,
    })),
  ];
}

/** One product (and presentation) for the code, or a refusal naming the products it fits. */
function pick(candidates: Candidate[], codigo: string): ResolvedCode {
  const distinct = new Map<string, Candidate>();
  for (const candidate of candidates) {
    const key = `${candidate.producto.id}:${candidate.presentacion?.id ?? ''}`;
    if (!distinct.has(key)) distinct.set(key, candidate);
  }
  const options = [...distinct.values()];
  if (options.length > 1) {
    const names = [...new Set(options.map((o) => `«${o.producto.nombre}»`))].slice(0, 3).join(', ');
    throw new ConflictException(
      `Ese código está cargado en más de un producto (${names}). Corregilo en Mercadería antes de contarlo.`,
    );
  }
  return { ...options[0], codigo };
}
