import { Injectable, NotFoundException } from '@nestjs/common';
import type { FormatoCantidad } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { recordAudit } from '../auditoria/audit-catalog';
import { learnFormat, quantityMeanings, type QuantityExample } from './quantity-format';

type ScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type ScopedTx = Parameters<Parameters<ScopedClient['$transaction']>[0]>[0];
/** The scoped client or one of its transactions: both have the same delegates. */
type Db = Pick<ScopedClient, 'formatoProveedor' | 'productoProveedor' | 'proveedor'>;

const MAX_EXAMPLES = 5;

const VIEW = { cantidad: true, origen: true, ejemplos: true, updatedAt: true } as const;

/**
 * SSD-PROC-DOC-001 D-DOC-07 and DOC-V06: how each supplier writes its quantities. Learned at the
 * first confirmed load that tells it; the person can set it or clear it by hand, and a learned
 * one never replaces one set by hand.
 */
@Injectable()
export class SupplierQuantityFormatService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  private async supplier(db: Db, supplierId: string) {
    const found = await db.proveedor.findUnique({
      where: { id: supplierId },
      select: { id: true },
    });
    if (!found) throw new NotFoundException('Proveedor no encontrado');
  }

  /** DOC-V06: the format of a supplier, or null while it is not known. */
  async get(companyId: string, supplierId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    await this.supplier(db, supplierId);
    return this.current(db, supplierId);
  }

  current(db: Db, supplierId: string) {
    return db.formatoProveedor.findFirst({ where: { proveedorId: supplierId }, select: VIEW });
  }

  /** DOC-V06: set by hand (kept until changed by hand), or `null` to learn it again. */
  async set(
    companyId: string,
    userId: string,
    supplierId: string,
    cantidad: FormatoCantidad | null,
  ) {
    return this.prismaFactory.forCompany(companyId).$transaction(async (tx) => {
      await this.supplier(tx, supplierId);
      const before = await tx.formatoProveedor.findFirst({
        where: { proveedorId: supplierId },
        select: { id: true, cantidad: true, origen: true },
      });
      if (before && !cantidad) await tx.formatoProveedor.delete({ where: { id: before.id } });
      else if (before && cantidad)
        await tx.formatoProveedor.update({
          where: { id: before.id },
          data: { cantidad, origen: 'MANUAL' },
        });
      else if (cantidad)
        await tx.formatoProveedor.create({
          data: { businessId: companyId, proveedorId: supplierId, cantidad, origen: 'MANUAL' },
        });
      if ((before?.cantidad ?? null) !== cantidad || (cantidad && before?.origen !== 'MANUAL')) {
        await recordAudit(tx, companyId, userId, {
          accion: 'PROVEEDOR_FORMATO',
          entidad: 'Proveedor',
          entidadId: supplierId,
          antes: before ? { cantidad: before.cantidad, origen: before.origen } : undefined,
          despues: cantidad ? { cantidad, origen: 'MANUAL' } : undefined,
        });
      }
      return tx.formatoProveedor.findFirst({ where: { proveedorId: supplierId }, select: VIEW });
    });
  }

  /**
   * D-DOC-07, inside the load's transaction: with no format yet, the one the confirmed lines tell.
   * Only lines with the printed quantity count; nothing is saved when they cannot tell.
   */
  async learnWithin(
    tx: ScopedTx,
    companyId: string,
    userId: string,
    supplierId: string,
    examples: QuantityExample[],
  ) {
    const usable = examples.filter((e) => e.texto.trim() !== '');
    if (usable.length === 0) return null;
    const known = await tx.formatoProveedor.findFirst({
      where: { proveedorId: supplierId },
      select: { id: true },
    });
    if (known) return null;
    const cantidad = learnFormat(usable);
    if (!cantidad) return null;
    const ejemplos = usable
      .filter((e) => quantityMeanings(e.texto, e.porBulto)[cantidad]?.unidades != null)
      .slice(0, MAX_EXAMPLES)
      .map((e) => ({ texto: e.texto.trim(), unidades: e.unidades, porBulto: e.porBulto }));
    await tx.formatoProveedor.create({
      data: {
        businessId: companyId,
        proveedorId: supplierId,
        cantidad,
        origen: 'APRENDIDO',
        ejemplos,
      },
    });
    await recordAudit(tx, companyId, userId, {
      accion: 'PROVEEDOR_FORMATO',
      entidad: 'Proveedor',
      entidadId: supplierId,
      despues: { cantidad, origen: 'APRENDIDO', ejemplos },
    });
    return cantidad;
  }

  /** The units in this supplier's box for each product, from its link (F2b presentation). */
  async boxSizes(db: Db, supplierId: string, productIds: string[]) {
    const sizes = new Map<string, number>();
    if (productIds.length === 0) return sizes;
    const links = await db.productoProveedor.findMany({
      where: {
        proveedorId: supplierId,
        productoId: { in: productIds },
        presentacionId: { not: null },
      },
      select: { productoId: true, Presentacion: { select: { factorConversion: true } } },
    });
    for (const link of links) {
      const factor = link.Presentacion ? Number(link.Presentacion.factorConversion) : 0;
      if (factor >= 1) sizes.set(link.productoId, factor);
    }
    return sizes;
  }
}
