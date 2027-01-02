import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type Presentacion, type Producto } from '@prisma/client';
import { recordAudit } from '../auditoria/audit-catalog';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { gtinProblem, normalizeGtin } from './gtin';
import { presentationPrice } from './presentations';
import { isMeasured } from './quantities';
import { lockBarcode } from './barcode-lock';
import type { CreatePresentationDto, UpdatePresentationDto } from './dto/presentation.dto';

type ScopedDb = ReturnType<CompanyScopedPrismaService['forCompany']>;
type ScopedTx = Parameters<Parameters<ScopedDb['$transaction']>[0]>[0];

const isUniqueViolation = (error: unknown) =>
  error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

/**
 * Mercadería F1b (Owner 2026-12-11) — the presentations of a product: «Unidad», «Pack x6»,
 * «Caja x12». Stock stays in base units; a presentation says how many it holds, has its own
 * GTIN (unique in the business, also against products' barcodes) and a price that is calculated
 * from the unit price unless the Owner fixed it. Every query runs on the business's scoped client:
 * a product or presentation of another business is simply not found.
 */
@Injectable()
export class PresentationsService {
  async list(db: ScopedDb, productoId: string) {
    const product = await this.productOf(db, productoId);
    const rows = await db.presentacion.findMany({
      where: { productoId },
      orderBy: [{ orden: 'asc' }, { factorConversion: 'asc' }],
    });
    return rows.map((row) => view(product, row));
  }

  async create(
    db: ScopedDb,
    companyId: string,
    userId: string,
    productoId: string,
    dto: CreatePresentationDto,
  ) {
    const product = await this.productOf(db, productoId);
    this.checkFactor(product, dto.factorConversion);
    const codigoBarras = await this.barcodeOf(db, dto.codigoBarras);
    try {
      return await db.$transaction(async (tx) => {
        await this.barcodeFreeOfProducts(tx, companyId, codigoBarras);
        const created = await tx.presentacion.create({
          data: {
            businessId: companyId,
            productoId,
            nombre: dto.nombre,
            factorConversion: dto.factorConversion,
            codigoBarras,
            precioManual: dto.precioManual ?? null,
            orden: dto.orden ?? 0,
          },
        });
        await recordAudit(tx, companyId, userId, {
          accion: 'PRESENTACION_CREADA',
          entidad: 'Presentacion',
          entidadId: created.id,
          despues: { producto: product.nombre, ...auditFields(created) },
        });
        return view(product, created);
      });
    } catch (error) {
      throw this.conflict(error);
    }
  }

  async update(
    db: ScopedDb,
    companyId: string,
    userId: string,
    productoId: string,
    presentacionId: string,
    dto: UpdatePresentationDto,
  ) {
    const product = await this.productOf(db, productoId);
    const existing = await db.presentacion.findFirst({ where: { id: presentacionId, productoId } });
    if (!existing) throw new NotFoundException('Presentación no encontrada');
    if (dto.factorConversion !== undefined) this.checkFactor(product, dto.factorConversion);
    const codigoBarras =
      dto.codigoBarras === undefined
        ? undefined
        : await this.barcodeOf(db, dto.codigoBarras, presentacionId);
    try {
      return await db.$transaction(async (tx) => {
        await this.barcodeFreeOfProducts(tx, companyId, codigoBarras);
        const updated = await tx.presentacion.update({
          where: { id: presentacionId },
          data: {
            nombre: dto.nombre,
            factorConversion: dto.factorConversion,
            codigoBarras,
            precioManual: dto.precioManual,
            orden: dto.orden,
            activo: dto.activo,
          },
        });
        await recordAudit(tx, companyId, userId, {
          accion: 'PRESENTACION_EDITADA',
          entidad: 'Presentacion',
          entidadId: updated.id,
          antes: { producto: product.nombre, ...auditFields(existing) },
          despues: { producto: product.nombre, ...auditFields(updated) },
        });
        return view(product, updated);
      });
    } catch (error) {
      throw this.conflict(error);
    }
  }

  /**
   * D-CAT-08 A: inside the writing transaction, with the code locked, no product of the business
   * may hold it (the unique index covers the presentations).
   */
  private async barcodeFreeOfProducts(
    tx: ScopedTx,
    companyId: string,
    gtin: string | null | undefined,
  ) {
    if (!gtin) return;
    await lockBarcode(tx, companyId, gtin);
    const product = await tx.producto.findFirst({
      where: { codigoBarras: gtin },
      select: { nombre: true },
    });
    if (product) {
      throw new ConflictException(
        `Ese código de barras ya lo usa el producto «${product.nombre}».`,
      );
    }
  }

  private async productOf(db: ScopedDb, productoId: string): Promise<Producto> {
    const product = await db.producto.findUnique({ where: { id: productoId } });
    if (!product) throw new NotFoundException('Producto no encontrado');
    return product;
  }

  /** Units, packs and boxes hold whole units; kilos, litres and metres up to 3 decimals. */
  private checkFactor(product: Producto, factor: number) {
    if (!isMeasured(product.unidadBase) && !Number.isInteger(factor)) {
      throw new BadRequestException(
        'Este producto se cuenta en unidades: la presentación tiene que traer un número entero.',
      );
    }
  }

  /**
   * A valid GTIN, normalized, not used by another presentation or product of the business.
   * An empty value clears it (null).
   */
  private async barcodeOf(db: ScopedDb, value: string | undefined, selfId?: string) {
    if (value === undefined || value === '') return null;
    const problem = gtinProblem(value);
    if (problem) throw new BadRequestException(problem);
    const gtin = normalizeGtin(value) as string;
    const [presentation, product] = await Promise.all([
      db.presentacion.findFirst({
        where: { codigoBarras: gtin, ...(selfId ? { NOT: { id: selfId } } : {}) },
      }),
      db.producto.findFirst({ where: { codigoBarras: gtin }, select: { nombre: true } }),
    ]);
    if (presentation || product) {
      throw new ConflictException(
        `Ese código de barras ya lo usa ${product ? `el producto «${product.nombre}»` : 'otra presentación'}.`,
      );
    }
    return gtin;
  }

  private conflict(error: unknown) {
    if (!isUniqueViolation(error)) return error;
    const target = String((error as Prisma.PrismaClientKnownRequestError).meta?.target ?? '');
    return new ConflictException(
      target.includes('codigoBarras')
        ? 'Ese código de barras ya lo usa otra presentación.'
        : 'Este producto ya tiene una presentación con ese nombre.',
    );
  }
}

function auditFields(row: Presentacion) {
  return {
    nombre: row.nombre,
    factorConversion: row.factorConversion.toNumber(),
    codigoBarras: row.codigoBarras,
    precioManual: row.precioManual?.toNumber() ?? null,
    orden: row.orden,
    activo: row.activo,
  };
}

/** What the panel reads: the row, with the price it sells at and the calculated one. */
function view(product: Producto, row: Presentacion) {
  return {
    id: row.id,
    productoId: row.productoId,
    nombre: row.nombre,
    factorConversion: row.factorConversion.toString(),
    codigoBarras: row.codigoBarras,
    precioManual: row.precioManual?.toFixed(2) ?? null,
    orden: row.orden,
    activo: row.activo,
    ...presentationPrice(product.precioMinorista, row),
  };
}
