import { randomUUID } from 'crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type OrigenIdentificador } from '@prisma/client';
import { DEFAULT_WEB_APP_URL } from '../auth/password-reset.service';
import { recordAudit, recordAuditMany, type AuditEntry } from '../auditoria/audit-catalog';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { resolveCode } from './code-resolver';
import type { AddIdentifierDto, ExternalType } from './dto/identification.dto';
import {
  LABEL,
  externalCodeOf,
  gtinVariants,
  isGtinType,
  newQrToken,
  normalizeExternal,
  qrLabelCode,
  qrUrl,
} from './product-identifiers';

type CompanyScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type CompanyScopedTx = Parameters<Parameters<CompanyScopedClient['$transaction']>[0]>[0];
type Db = Pick<CompanyScopedTx, 'identificadorProducto' | 'producto' | 'auditLog' | 'empresa'>;

/** Products per page of the identification list. */
export const IDENTIFICATION_PAGE = 50;

export type QrView = { identificadorId: string; token: string; codigo: string; url: string };

export type IdentificationFilter = 'con-qr' | 'sin-qr' | 'sin-codigo';

const QR_ACTIVE = { tipo: 'QR_WAPSELL', activo: true } as const;

const ORIGIN: Record<ExternalType, OrigenIdentificador> = {
  EAN13: 'FABRICANTE',
  EAN8: 'FABRICANTE',
  UPC: 'FABRICANTE',
  GTIN14: 'FABRICANTE',
  PROVEEDOR: 'PROVEEDOR',
  OTRO: 'NEGOCIO',
};

/**
 * SSD-INV-QR-001 §4 and §10.1 (ProductIdentification): the Wapsell QR of each product, the extra
 * codes a product carries, and reading any of them. It extends the catalog: Producto.codigoInterno,
 * Producto.codigoBarras, Presentacion.codigoBarras and ProductoProveedor.codigoProveedor stay where
 * they are and the resolver reads them too.
 */
@Injectable()
export class ProductIdentificationService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  private webBase() {
    return (process.env.WEB_APP_URL || DEFAULT_WEB_APP_URL).replace(/\/+$/, '');
  }

  /** The business's store slug, which the QR URL carries (§4.2). */
  async slugOf(db: Pick<CompanyScopedTx, 'empresa'>, companyId: string) {
    const business = await db.empresa.findUnique({
      where: { id: companyId },
      select: { slug: true },
    });
    if (!business) throw new NotFoundException('Negocio no encontrado');
    return business.slug;
  }

  qrView(identificadorId: string, token: string, slug: string): QrView {
    return {
      identificadorId,
      token,
      codigo: qrLabelCode(token),
      url: qrUrl(this.webBase(), slug, token),
    };
  }

  /** §11 Vista 1: active products with their identification, and the coverage for the KPIs. */
  async list(
    companyId: string,
    options: { search?: string; filtro?: string; familiaId?: string; pagina?: number },
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    const term = options.search?.trim();
    const base: Prisma.ProductoWhereInput = {
      activo: true,
      ...(options.familiaId ? { familiaId: options.familiaId } : {}),
      ...(term
        ? {
            OR: [
              { nombre: { contains: term, mode: 'insensitive' } },
              { codigoInterno: { contains: term, mode: 'insensitive' } },
              { codigoBarras: { contains: term } },
            ],
          }
        : {}),
    };
    const withQr: Prisma.ProductoWhereInput = { IdentificadorProducto: { some: QR_ACTIVE } };
    const withoutQr: Prisma.ProductoWhereInput = { IdentificadorProducto: { none: QR_ACTIVE } };
    // «Sin código de fabricante»: no GTIN on the product, its presentations or its identifiers.
    const withoutGtin: Prisma.ProductoWhereInput = {
      codigoBarras: null,
      Presentacion: { none: { codigoBarras: { not: null } } },
      IdentificadorProducto: {
        none: { tipo: { in: ['EAN13', 'EAN8', 'UPC', 'GTIN14'] }, activo: true },
      },
    };
    const filter =
      options.filtro === 'con-qr'
        ? withQr
        : options.filtro === 'sin-qr'
          ? withoutQr
          : options.filtro === 'sin-codigo'
            ? withoutGtin
            : {};
    const where: Prisma.ProductoWhereInput = { AND: [base, filter] };
    const page = Math.max(1, Math.floor(options.pagina ?? 1));
    const [total, all, conQr, sinCodigo, rows, slug] = await Promise.all([
      db.producto.count({ where }),
      db.producto.count({ where: { activo: true } }),
      db.producto.count({ where: { AND: [{ activo: true }, withQr] } }),
      db.producto.count({ where: { AND: [{ activo: true }, withoutGtin] } }),
      db.producto.findMany({
        where,
        orderBy: { nombre: 'asc' },
        skip: (page - 1) * IDENTIFICATION_PAGE,
        take: IDENTIFICATION_PAGE,
        select: {
          id: true,
          nombre: true,
          codigoInterno: true,
          codigoBarras: true,
          unidadBase: true,
          Familia: { select: { nombre: true } },
          IdentificadorProducto: {
            where: { activo: true },
            select: { id: true, tipo: true, valor: true },
          },
        },
      }),
      this.slugOf(db, companyId),
    ]);
    return {
      total,
      pagina: page,
      porPagina: IDENTIFICATION_PAGE,
      resumen: { productos: all, conQr, sinQr: all - conQr, sinCodigoFabricante: sinCodigo },
      productos: rows.map((p) => {
        const qr = p.IdentificadorProducto.find((i) => i.tipo === 'QR_WAPSELL');
        return {
          id: p.id,
          nombre: p.nombre,
          codigoInterno: p.codigoInterno,
          codigoBarras: p.codigoBarras,
          unidadBase: p.unidadBase,
          familia: p.Familia.nombre,
          qr: qr ? this.qrView(qr.id, qr.valor, slug) : null,
          otrosCodigos: p.IdentificadorProducto.filter((i) => i.tipo !== 'QR_WAPSELL').length,
        };
      }),
    };
  }

  /** §11 Vista 2: everything that identifies one product, and its last label prints. */
  async detail(companyId: string, productoId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const product = await db.producto.findUnique({
      where: { id: productoId },
      select: {
        id: true,
        nombre: true,
        codigoInterno: true,
        codigoBarras: true,
        unidadBase: true,
        activo: true,
        publicado: true,
        Presentacion: {
          where: { activo: true },
          orderBy: { orden: 'asc' },
          select: { id: true, nombre: true, codigoBarras: true, factorConversion: true },
        },
        ProductoProveedor: {
          select: { codigoProveedor: true, Proveedor: { select: { id: true, nombre: true } } },
        },
        IdentificadorProducto: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            tipo: true,
            valor: true,
            origen: true,
            activo: true,
            desactivadoAt: true,
            createdAt: true,
            Proveedor: { select: { id: true, nombre: true } },
          },
        },
      },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    const [slug, prints] = await Promise.all([
      this.slugOf(db, companyId),
      db.trabajoImpresionItem.findMany({
        where: { productoId },
        orderBy: { Trabajo: { createdAt: 'desc' } },
        take: 10,
        select: {
          copias: true,
          Trabajo: {
            select: { id: true, estado: true, anchoPapel: true, createdAt: true, intentos: true },
          },
        },
      }),
    ]);
    const qr = product.IdentificadorProducto.find((i) => i.tipo === 'QR_WAPSELL' && i.activo);
    return {
      producto: {
        id: product.id,
        nombre: product.nombre,
        codigoInterno: product.codigoInterno,
        codigoBarras: product.codigoBarras,
        unidadBase: product.unidadBase,
        activo: product.activo,
        publicado: product.publicado,
      },
      qr: qr ? this.qrView(qr.id, qr.valor, slug) : null,
      presentaciones: product.Presentacion.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        codigoBarras: p.codigoBarras,
        factorConversion: p.factorConversion.toNumber(),
      })),
      codigosProveedor: product.ProductoProveedor.filter((pp) => pp.codigoProveedor).map((pp) => ({
        codigo: pp.codigoProveedor,
        proveedor: pp.Proveedor,
      })),
      identificadores: product.IdentificadorProducto.filter((i) => i.tipo !== 'QR_WAPSELL').map(
        (i) => ({ ...i, nombreTipo: LABEL[i.tipo] }),
      ),
      qrAnteriores: product.IdentificadorProducto.filter(
        (i) => i.tipo === 'QR_WAPSELL' && !i.activo,
      ).map((i) => ({ codigo: qrLabelCode(i.valor), desactivadoAt: i.desactivadoAt })),
      impresiones: prints.map((p) => ({ ...p.Trabajo, copias: p.copias })),
    };
  }

  /**
   * The active QR of each product, created for those without one (§6.1: generating is apart from
   * printing, and printing again never makes another). Safe inside a transaction and against a
   * request racing with it: an insert that collides (a token taken, or another request that just
   * gave the product its QR) is skipped and read back, never retried as a failed statement.
   */
  async ensureQrs(db: Db, companyId: string, productIds: string[], userId: string | null) {
    const ids = [...new Set(productIds)];
    const found = new Map<string, { id: string; valor: string }>();
    const created = new Set<string>();
    for (let attempt = 0; attempt < 5; attempt++) {
      const active = await db.identificadorProducto.findMany({
        where: { ...QR_ACTIVE, productoId: { in: ids } },
        select: { id: true, productoId: true, valor: true },
      });
      for (const qr of active) found.set(qr.productoId, { id: qr.id, valor: qr.valor });
      const missing = ids.filter((id) => !found.has(id));
      if (missing.length === 0) break;
      const rows = missing.map((productoId) => ({
        id: randomUUID(),
        businessId: companyId,
        productoId,
        tipo: 'QR_WAPSELL' as const,
        valor: newQrToken(),
        origen: 'WAPSELL' as const,
      }));
      await db.identificadorProducto.createMany({ data: rows, skipDuplicates: true });
      for (const row of rows) created.add(row.id);
    }
    const lacking = ids.filter((id) => !found.has(id));
    if (lacking.length > 0) {
      throw new ConflictException('No pudimos generar el QR. Probá de nuevo.');
    }
    const fresh = [...found.entries()].filter(([, qr]) => created.has(qr.id));
    if (fresh.length > 0) {
      await recordAuditMany(
        db,
        companyId,
        userId,
        fresh.map(([productoId, qr]) => ({
          accion: 'PRODUCTO_QR_GENERADO',
          entidad: 'Producto',
          entidadId: productoId,
          despues: { codigo: qrLabelCode(qr.valor) },
        })),
      );
    }
    return { qrs: found, creados: fresh.length };
  }

  /** POST /catalogo/productos/:id/qr — idempotent: a product that has its QR keeps it. */
  async generateQr(companyId: string, productoId: string, userId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const product = await db.producto.findUnique({
      where: { id: productoId },
      select: { id: true, nombre: true, activo: true },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    if (!product.activo) {
      throw new BadRequestException(
        `«${product.nombre}» está desactivado: activalo para generar su QR.`,
      );
    }
    const result = await db.$transaction((tx) =>
      this.ensureQrs(tx, companyId, [productoId], userId),
    );
    const qr = result.qrs.get(productoId)!;
    return {
      creado: result.creados > 0,
      qr: this.qrView(qr.id, qr.valor, await this.slugOf(db, companyId)),
    };
  }

  /** §4.3 rules 2-3: attaches a manufacturer, supplier or own code, keeping its origin. */
  async addIdentifier(
    companyId: string,
    productoId: string,
    dto: AddIdentifierDto,
    userId: string,
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    // D-INVQR-09: a code attached from the count comes without its type; it is deduced here,
    // where the GTIN rules live, so the panel does not repeat them.
    let tipo: ExternalType;
    let raw = dto.valor;
    if (dto.tipo) {
      tipo = dto.tipo;
    } else {
      const deduced = externalCodeOf(dto.valor);
      if ('problema' in deduced) throw new BadRequestException(deduced.problema);
      tipo = deduced.tipo;
      raw = deduced.valor;
    }
    const normalized = normalizeExternal(tipo, raw);
    if ('problema' in normalized) throw new BadRequestException(normalized.problema);
    const valor = normalized.valor;
    if (dto.proveedorId && tipo !== 'PROVEEDOR') {
      throw new BadRequestException('Solo un código de proveedor lleva proveedor.');
    }
    const product = await db.producto.findUnique({
      where: { id: productoId },
      select: { id: true, nombre: true, codigoBarras: true },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    if (dto.proveedorId) {
      const supplier = await db.proveedor.findUnique({ where: { id: dto.proveedorId } });
      if (!supplier) throw new NotFoundException('Proveedor no encontrado');
    }

    if (isGtinType(tipo)) {
      const variants = gtinVariants(valor);
      const [owners, boxes, kept] = await Promise.all([
        db.producto.findMany({
          where: { codigoBarras: { in: variants } },
          select: { id: true, nombre: true },
        }),
        db.presentacion.findMany({
          where: { codigoBarras: { in: variants } },
          select: { nombre: true, Producto: { select: { nombre: true } } },
        }),
        db.identificadorProducto.findMany({
          where: { tipo: { in: ['EAN13', 'EAN8', 'UPC', 'GTIN14'] }, valor: { in: variants } },
          select: {
            id: true,
            productoId: true,
            activo: true,
            Producto: { select: { nombre: true } },
          },
        }),
      ]);
      if (owners.some((o) => o.id === productoId)) {
        throw new ConflictException('Ese ya es el código de barras principal del producto.');
      }
      if (owners.length > 0) {
        throw new ConflictException(`Ese código de barras ya es de «${owners[0].nombre}».`);
      }
      if (boxes.length > 0) {
        throw new ConflictException(
          `Ese código es de la presentación «${boxes[0].nombre}» de «${boxes[0].Producto.nombre}».`,
        );
      }
      const other = kept.find((k) => k.productoId !== productoId);
      if (other) {
        throw new ConflictException(`Ese código ya está asociado a «${other.Producto.nombre}».`);
      }
      const mine = kept.find((k) => k.productoId === productoId);
      if (mine?.activo) throw new ConflictException('El producto ya tiene ese código.');
      if (mine) return this.reactivate(db, companyId, productoId, mine.id, userId);
    } else {
      const kept = await db.identificadorProducto.findFirst({
        where: { tipo, valor },
        select: {
          id: true,
          productoId: true,
          activo: true,
          Producto: { select: { nombre: true } },
        },
      });
      if (kept && kept.productoId !== productoId) {
        throw new ConflictException(`Ese código ya está asociado a «${kept.Producto.nombre}».`);
      }
      if (kept?.activo) throw new ConflictException('El producto ya tiene ese código.');
      if (kept) return this.reactivate(db, companyId, productoId, kept.id, userId);
    }

    try {
      const created = await db.$transaction(async (tx) => {
        const row = await tx.identificadorProducto.create({
          data: {
            businessId: companyId,
            productoId,
            tipo,
            valor,
            origen: ORIGIN[tipo],
            proveedorId: dto.proveedorId ?? null,
          },
        });
        await recordAudit(tx, companyId, userId, {
          accion: 'PRODUCTO_IDENTIFICADOR_AGREGADO',
          entidad: 'Producto',
          entidadId: productoId,
          despues: { nombre: product.nombre, tipo: LABEL[tipo], codigo: valor },
        });
        return row;
      });
      return created;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ese código ya está asociado a un producto.');
      }
      throw error;
    }
  }

  private async reactivate(
    db: CompanyScopedClient,
    companyId: string,
    productoId: string,
    identificadorId: string,
    userId: string,
  ) {
    return db.$transaction(async (tx) => {
      const row = await tx.identificadorProducto.update({
        where: { id: identificadorId },
        data: { activo: true, desactivadoAt: null },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'PRODUCTO_IDENTIFICADOR_AGREGADO',
        entidad: 'Producto',
        entidadId: productoId,
        despues: { tipo: LABEL[row.tipo], codigo: row.valor, reactivado: true },
      });
      return row;
    });
  }

  /**
   * Deactivates a code of the product. A deactivated QR never comes back (§4.3 rule 5): the next
   * generation or print gives the product a new one, and its old labels stop resolving.
   */
  async deactivateIdentifier(
    companyId: string,
    productoId: string,
    identificadorId: string,
    userId: string,
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      const current = await tx.identificadorProducto.findFirst({
        where: { id: identificadorId, productoId },
      });
      if (!current) throw new NotFoundException('Código no encontrado');
      if (!current.activo) return current;
      const row = await tx.identificadorProducto.update({
        where: { id: identificadorId },
        data: { activo: false, desactivadoAt: new Date() },
      });
      const entry: AuditEntry = {
        accion: 'PRODUCTO_IDENTIFICADOR_DESACTIVADO',
        entidad: 'Producto',
        entidadId: productoId,
        antes: {
          tipo: LABEL[row.tipo],
          codigo: row.tipo === 'QR_WAPSELL' ? qrLabelCode(row.valor) : row.valor,
        },
      };
      await recordAudit(tx, companyId, userId, entry);
      return row;
    });
  }

  /** POST /catalogo/identificadores/resolver — what a read code names, in this business. */
  resolve(companyId: string, codigo: string) {
    return resolveCode(this.prismaFactory.forCompany(companyId), codigo);
  }

  /**
   * §4.3 rule 7, for the public QR URL: the product page a token opens, only for an active and
   * published product of this business. Nothing else about the product leaves.
   */
  async publicTarget(companyId: string, token: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const qr = await db.identificadorProducto.findFirst({
      where: { ...QR_ACTIVE, valor: token.toUpperCase() },
      select: { Producto: { select: { id: true, activo: true, publicado: true } } },
    });
    if (!qr || !qr.Producto.activo || !qr.Producto.publicado) return { disponible: false as const };
    return { disponible: true as const, productoId: qr.Producto.id };
  }
}
