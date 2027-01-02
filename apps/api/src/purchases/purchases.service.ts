import { lineInBaseUnits } from '../catalog/presentations';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import { CreatePurchaseDto } from './dto/create-purchase.dto';
import { UpdatePurchaseDto } from './dto/update-purchase.dto';
import { ReceivePurchaseDto } from './dto/receive-purchase.dto';
import {
  CreateSupplierPaymentDto,
  type SupplierPaymentMethod,
} from './dto/create-supplier-payment.dto';
import { CreateSupplierReturnDto } from './dto/create-supplier-return.dto';
import { applyEntryCosts } from '../catalog/product-cost';
import { isValidCuit, normalizeCuit } from './cuit';
import { recordAudit, recordAuditMany } from '../auditoria/audit-catalog';
import { lockOpenRegisterForCash } from '../cash-register/cash-lock';
import { argentinaDay } from '../sales/sale-daily-counters';

/**
 * D-CASH-23: the supplier payment method is still free text (the typed method of D-PROC-07 stays
 * in SPEC-PROC-001), so cash is the method written «Efectivo», in any case and without spaces
 * around it.
 */
export function isCashMethod(method: string | null | undefined): boolean {
  return (method ?? '').trim().toLowerCase() === 'efectivo';
}

/** BR-PROC-005: an inactive supplier is not chosen for a new order (its open orders go on). */
function assertSupplierActive(supplier: { activo: boolean; nombre: string }) {
  if (!supplier.activo) {
    throw new ConflictException(
      `${supplier.nombre} está dado de baja. Reactivalo para hacerle un pedido nuevo.`,
    );
  }
}

/**
 * BR-PROC-003 (D-PROC-15): the CUIT is unique among the business's suppliers. Checked here,
 * inside the write's transaction, until its database index exists (SPEC-PROC-001 §36). The answer
 * names the supplier that has it; the panel finds it by its CUIT to offer opening it.
 */
async function assertCuitFree(
  tx: {
    proveedor: { findFirst: (args: object) => Promise<{ id: string; nombre: string } | null> };
  },
  cuit: string | null,
  exceptId?: string,
) {
  if (!cuit) return;
  const owner = await tx.proveedor.findFirst({
    where: { cuit, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    select: { id: true, nombre: true },
  });
  if (owner) {
    throw new ConflictException({
      message: `Ese CUIT ya es de ${owner.nombre}.`,
      code: 'PROVEEDOR_CUIT_DUPLICADO',
    });
  }
}

/** Two writes with the same CUIT at once: the unique index lets one win; the other gets the 409. */
async function cuitRace<T>(write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    if (isUniqueOn(error, 'cuit')) {
      throw new ConflictException({
        message: 'Ese CUIT ya es de otro proveedor.',
        code: 'PROVEEDOR_CUIT_DUPLICADO',
      });
    }
    throw error;
  }
}

/** What the audit trail keeps of a supplier: its own data, without timestamps. */
function supplierAuditView(s: {
  nombre: string;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  cuit: string | null;
  condicionIva: string | null;
  plazoPagoDias: number | null;
}) {
  return {
    nombre: s.nombre,
    email: s.email,
    telefono: s.telefono,
    direccion: s.direccion,
    cuit: s.cuit,
    condicionIva: s.condicionIva,
    plazoPagoDias: s.plazoPagoDias,
  };
}

/** Labels kept in PagoProveedor.medioPago when the client sends only `medio`. */
const METHOD_LABEL: Record<SupplierPaymentMethod, string> = {
  EFECTIVO: 'Efectivo',
  TRANSFERENCIA: 'Transferencia',
  CHEQUE: 'Cheque',
  OTRO: 'Otro',
};

/**
 * D-PROC-07 / BR-PROC-033: the payment method as one of four values. `medio` wins; without it the
 * old free text (`medioPago`) is read the same way the migration filled existing payments.
 * Returns null when neither was sent.
 */
export function supplierPaymentMethod(dto: {
  medio?: SupplierPaymentMethod;
  medioPago?: string;
}): { medio: SupplierPaymentMethod; texto: string } | null {
  if (dto.medio)
    return { medio: dto.medio, texto: dto.medioPago?.trim() || METHOD_LABEL[dto.medio] };
  const text = dto.medioPago?.trim();
  if (!text) return null;
  const lower = text.toLowerCase();
  const medio: SupplierPaymentMethod = isCashMethod(text)
    ? 'EFECTIVO'
    : lower === 'transferencia'
      ? 'TRANSFERENCIA'
      : lower === 'cheque'
        ? 'CHEQUE'
        : 'OTRO';
  return { medio, texto: text };
}

/**
 * OR-B4-052: the supplier's CUIT is kept as its 11 digits and its check digit is verified; an empty
 * one clears it. Fields that were not sent stay as they are.
 */
/**
 * The expected reception date arrives as the web's date field sends it ("2026-12-30", no time),
 * which the DTO accepts as an ISO date but Prisma rejects for a DateTime column. Turned into a
 * Date here; an empty value clears it.
 */
export function expectedReceptionDate(value: string | null | undefined): Date | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value.trim() === '') return null;
  return new Date(value);
}

/**
 * Plan v2 stage H: the day the goods arrived. Today is now; an earlier day is kept at noon in
 * Argentina, so it reads as that day everywhere. Never a day to come, nor more than a year back.
 */
export function receptionDate(day: string, now = new Date()): Date {
  const parsed = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) {
    throw new BadRequestException('La fecha de recepción no es válida.');
  }
  const today = argentinaDay(now);
  if (day > today) throw new BadRequestException('La mercadería no puede llegar después de hoy.');
  if (day === today) return now;
  const yearAgo = argentinaDay(new Date(now.getTime() - 365 * 24 * 60 * 60 * 1000));
  if (day < yearAgo) {
    throw new BadRequestException('La fecha de recepción es de hace más de un año: revisala.');
  }
  return new Date(`${day}T12:00:00-03:00`);
}

function supplierTaxData(dto: { cuit?: string }): { cuit?: string | null } {
  if (dto.cuit === undefined) return {};
  const cuit = normalizeCuit(dto.cuit);
  if (cuit === '') return { cuit: null };
  if (!isValidCuit(cuit)) {
    throw new BadRequestException(
      'El CUIT no es válido: son 11 números y el último es el verificador.',
    );
  }
  return { cuit };
}

/** OR-B4-052: after a reception, what each supplier charges for each product, and when. */
async function recordSupplierCosts(
  tx: CompanyScopedTx,
  companyId: string,
  supplierId: string,
  lines: Array<{ productoId: string; costoUnitario: Prisma.Decimal }>,
) {
  const now = new Date();
  for (const line of lines) {
    // findFirst + create/update: companyScopeExtension has no tenant handling for upsert.
    const link = await tx.productoProveedor.findFirst({
      where: { productoId: line.productoId, proveedorId: supplierId },
      select: { id: true },
    });
    if (link) {
      await tx.productoProveedor.update({
        where: { id: link.id },
        data: { costoUnitario: line.costoUnitario, ultimaCompra: now },
      });
      continue;
    }
    const usual = await tx.productoProveedor.findFirst({
      where: { productoId: line.productoId, habitual: true },
      select: { id: true },
    });
    await tx.productoProveedor.create({
      data: {
        businessId: companyId,
        productoId: line.productoId,
        proveedorId: supplierId,
        costoUnitario: line.costoUnitario,
        ultimaCompra: now,
        habitual: !usual,
      },
    });
  }
}

// Same pattern as sales.service.ts / inventory.service.ts: the client of
// CompanyScopedPrismaService.forCompany() is a dynamic type generated by
// Prisma Client Extensions, it does not fit Prisma.TransactionClient of the
// base client.
type CompanyScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type CompanyScopedTx = Parameters<Parameters<CompanyScopedClient['$transaction']>[0]>[0];

/**
 * RF-12 (purchases and suppliers), Phase 1 of the agreed scope: CRUD of
 * Proveedor, create/issue a Compra, and confirm its receipt (total or
 * partial) generating real Lote + MovimientoStock.
 *
 * Outside this phase (see docs/scaffolding-notas.md): supplier payments,
 * attaching invoices/documentation, supplier returns. RF-12 asks to
 * 'keep cost history per product and purchase' — CompraItem.costoUnitario
 * already records it, nothing separate is added yet.
 */
@Injectable()
export class PurchasesService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  // --- Proveedores -------------------------------------------------

  async listSuppliers(companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    return db.proveedor.findMany({ orderBy: { nombre: 'asc' } });
  }

  async createSupplier(companyId: string, dto: CreateSupplierDto, userId: string | null = null) {
    const db = this.prismaFactory.forCompany(companyId);
    // Explicit Prisma.ProveedorUncheckedCreateInput: without this annotation,
    // through the generic type returned by companyScopeExtension, TypeScript
    // cannot resolve the Exact<XOR<...>> that Prisma requires for `create`
    // (same pattern as catalog.controller.ts with Producto). businessId is still
    // passed here (redundant with what the extension injects, but same
    // criterion already used in sales.service.ts: more explicit in code that
    // ends up in the database, less 'trusting the extension's magic').
    const data: Prisma.ProveedorUncheckedCreateInput = {
      ...dto,
      ...supplierTaxData(dto),
      businessId: companyId,
    };
    return cuitRace(
      db.$transaction(async (tx) => {
        await assertCuitFree(tx, data.cuit ?? null);
        const created = await tx.proveedor.create({ data });
        // D-PROC-17: every supplier write leaves its audit entry.
        await recordAudit(tx, companyId, userId, {
          accion: 'PROVEEDOR_CREADO',
          entidad: 'Proveedor',
          entidadId: created.id,
          despues: supplierAuditView(created),
        });
        return created;
      }),
    );
  }

  async updateSupplier(
    companyId: string,
    id: string,
    dto: UpdateSupplierDto,
    userId: string | null = null,
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    const existing = await db.proveedor.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Proveedor no encontrado');
    }
    const data = { ...dto, ...supplierTaxData(dto) };
    return cuitRace(
      db.$transaction(async (tx) => {
        if (data.cuit) await assertCuitFree(tx, data.cuit, id);
        const updated = await tx.proveedor.update({ where: { id }, data });
        await recordAudit(tx, companyId, userId, {
          accion: 'PROVEEDOR_EDITADO',
          entidad: 'Proveedor',
          entidadId: id,
          antes: supplierAuditView(existing),
          despues: supplierAuditView(updated),
        });
        return updated;
      }),
    );
  }

  /**
   * D-PROC-15 / BR-PROC-005: the supplier stops being offered for new orders and in the
   * suggestion; its history, catalog and open orders stay as they are.
   */
  async deactivateSupplier(companyId: string, id: string, motivo: string, userId: string | null) {
    const db = this.prismaFactory.forCompany(companyId);
    const existing = await db.proveedor.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Proveedor no encontrado');
    if (!existing.activo) throw new ConflictException('El proveedor ya está dado de baja.');
    return db.$transaction(async (tx) => {
      const updated = await tx.proveedor.update({
        where: { id },
        data: { activo: false, bajaMotivo: motivo, bajaAt: new Date() },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'PROVEEDOR_BAJA',
        entidad: 'Proveedor',
        entidadId: id,
        antes: { activo: true },
        despues: { activo: false },
        motivo,
      });
      return updated;
    });
  }

  /** D-PROC-15: back to active; the reason of the last deactivation stays in the audit trail. */
  async reactivateSupplier(companyId: string, id: string, userId: string | null) {
    const db = this.prismaFactory.forCompany(companyId);
    const existing = await db.proveedor.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Proveedor no encontrado');
    if (existing.activo) throw new ConflictException('El proveedor ya está activo.');
    return db.$transaction(async (tx) => {
      const updated = await tx.proveedor.update({
        where: { id },
        data: { activo: true, bajaMotivo: null, bajaAt: null },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'PROVEEDOR_REACTIVADO',
        entidad: 'Proveedor',
        entidadId: id,
        antes: { activo: false, bajaMotivo: existing.bajaMotivo },
        despues: { activo: true },
      });
      return updated;
    });
  }

  // --- Compras -------------------------------------------------------

  async listPurchases(companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    return db.compra.findMany({
      include: { CompraItem: true, Proveedor: true },
      orderBy: { fechaOrden: 'desc' },
    });
  }

  async getPurchase(companyId: string, id: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const purchase = await db.compra.findUnique({
      where: { id },
      include: {
        // F1c: the box each line was bought in, so receipts can be counted in boxes.
        CompraItem: { include: { Presentacion: { select: { nombre: true } } } },
        Proveedor: true,
        RecepcionCompra: true,
      },
    });
    if (!purchase) {
      throw new NotFoundException('Compra no encontrada');
    }
    return purchase;
  }

  /**
   * Creates the purchase order in BORRADOR status. It does not reserve or
   * modify stock — that only happens in receivePurchase(). Like
   * SalesService.create(), products are resolved BEFORE the transaction so
   * the whole order can be validated at once.
   *
   * TODO: it does not validate duplicate productoId within dto.items — a
   * Compra with two CompraItem of the same product is valid today in the
   * schema (without @@unique([compraId, productoId])) but has no clear use
   * case and complicates receivePurchase() by not being able to assume 'one
   * product, one item'. The constraint is not added without confirming that
   * allowing it is really unnecessary (e.g. two different batches of the
   * same product in a single order).
   */
  async createPurchase(companyId: string, dto: CreatePurchaseDto, userId: string) {
    const db = this.prismaFactory.forCompany(companyId);

    const supplier = await db.proveedor.findUnique({ where: { id: dto.proveedorId } });
    if (!supplier) {
      throw new NotFoundException('Proveedor no encontrado');
    }
    assertSupplierActive(supplier);

    const { items, total } = await this.resolveLines(db, dto.items);

    const data: Prisma.CompraUncheckedCreateInput = {
      businessId: companyId,
      proveedorId: dto.proveedorId,
      usuarioId: userId,
      estado: 'BORRADOR',
      total,
      fechaRecepcionEsperada: expectedReceptionDate(dto.fechaRecepcionEsperada),
      CompraItem: {
        create: items,
      },
    };
    return db.$transaction(async (tx) => {
      const created = await tx.compra.create({ data, include: { CompraItem: true } });
      // D-PROC-17: every order write leaves its audit entry.
      await recordAudit(tx, companyId, userId, {
        accion: 'COMPRA_CREADA',
        entidad: 'Compra',
        entidadId: created.id,
        despues: {
          proveedorId: created.proveedorId,
          total: created.total,
          renglones: items.length,
        },
      });
      return created;
    });
  }

  /**
   * Validates the lines of an order against the business's products and presentations and
   * returns them in base units, with the order total in Decimal (D-PROC-14). Shared by create
   * and by editing a draft (D-PROC-09).
   */
  private async resolveLines(
    db: ReturnType<CompanyScopedPrismaService['forCompany']>,
    lines: CreatePurchaseDto['items'],
  ) {
    const dto = { items: lines };
    const productIds = [...new Set(dto.items.map((i) => i.productoId))];
    const products = await db.producto.findMany({ where: { id: { in: productIds } } });
    const existingProductIds = new Set(products.map((p) => p.id));
    for (const item of dto.items) {
      if (!existingProductIds.has(item.productoId)) {
        throw new NotFoundException(`Producto ${item.productoId} no encontrado`);
      }
    }

    // D-PROC-14: money in Decimal, never JS floats (0.1 + 0.2 is not 0.3).
    const total = dto.items
      .reduce(
        (acc, item) => acc.plus(new Prisma.Decimal(item.cantidadPedida).times(item.costoUnitario)),
        new Prisma.Decimal(0),
      )
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    // Mercadería F1c: an item bought by presentation (10 cajas x12 at $X each) is kept in base
    // units (120 at $X/12), so receiving, stock and costs keep working in base units.
    const productById = new Map(products.map((p) => [p.id, p]));
    const presentationIds = dto.items.flatMap((i) => (i.presentacionId ? [i.presentacionId] : []));
    const presentations = presentationIds.length
      ? await db.presentacion.findMany({ where: { id: { in: presentationIds }, activo: true } })
      : [];
    const presentationById = new Map(presentations.map((p) => [p.id, p]));
    const items = dto.items.map((item) => {
      const product = productById.get(item.productoId)!;
      const presentation = item.presentacionId
        ? (presentationById.get(item.presentacionId) ?? null)
        : null;
      if (item.presentacionId && presentation?.productoId !== product.id) {
        throw new NotFoundException('Presentación no encontrada para ese producto');
      }
      const base = lineInBaseUnits(
        product.unidadBase,
        item.cantidadPedida,
        presentation?.factorConversion ?? null,
      );
      if ('problem' in base) throw new BadRequestException(`${product.nombre}: ${base.problem}`);
      return {
        productoId: item.productoId,
        presentacionId: presentation?.id ?? null,
        factor: base.factor,
        cantidadPedida: base.cantidad,
        costoUnitario: new Prisma.Decimal(item.costoUnitario)
          .dividedBy(base.factor)
          .toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP),
      };
    });

    return { items, total };
  }

  /**
   * BORRADOR -> EMITIDA. Explicit step, separate from createPurchase(): a
   * draft order can still be reviewed/corrected (there is no edit endpoint
   * yet, but the status leaves it prepared) before being considered sent to
   * the supplier. Only a Compra in BORRADOR can be issued — re-issuing an
   * already issued or received one makes no sense.
   */
  async issuePurchase(companyId: string, id: string, userId: string | null = null) {
    const purchase = await this.getPurchase(companyId, id);
    if (purchase.estado !== 'BORRADOR') {
      throw new BadRequestException(
        `Solo se puede emitir una compra en estado BORRADOR (actual: ${purchase.estado})`,
      );
    }
    const db = this.prismaFactory.forCompany(companyId);
    // D-PROC-03: the database numbers the order in this same update (trigger Compra_numerar).
    // Conditional on BORRADOR, so two clicks at once issue it once.
    return db.$transaction(async (tx) => {
      const { count } = await tx.compra.updateMany({
        where: { id, estado: 'BORRADOR' },
        data: { estado: 'EMITIDA' },
      });
      if (count === 0) {
        throw new BadRequestException('Solo se puede emitir una compra en estado BORRADOR');
      }
      const issued = await tx.compra.findUniqueOrThrow({ where: { id } });
      await recordAudit(tx, companyId, userId, {
        accion: 'COMPRA_EMITIDA',
        entidad: 'Compra',
        entidadId: id,
        antes: { estado: 'BORRADOR' },
        despues: { estado: 'EMITIDA', numero: issued.numero },
      });
      return issued;
    });
  }

  /**
   * D-PROC-09 / BR-PROC-016: corrects a draft (supplier, expected date, lines). `items`, when
   * sent, replaces every line. Only a BORRADOR is edited, checked under the order's lock.
   */
  async updatePurchase(
    companyId: string,
    id: string,
    dto: UpdatePurchaseDto,
    userId: string | null = null,
  ) {
    await this.getPurchase(companyId, id);
    const db = this.prismaFactory.forCompany(companyId);
    if (dto.proveedorId) {
      const supplier = await db.proveedor.findUnique({ where: { id: dto.proveedorId } });
      if (!supplier) throw new NotFoundException('Proveedor no encontrado');
      assertSupplierActive(supplier);
    }
    const lines = dto.items ? await this.resolveLines(db, dto.items) : null;
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Compra" WHERE "businessId" = ${companyId} AND "id" = ${id} FOR UPDATE`;
      const current = await tx.compra.findUniqueOrThrow({
        where: { id },
        select: { estado: true, proveedorId: true, total: true, fechaRecepcionEsperada: true },
      });
      if (current.estado !== 'BORRADOR') {
        throw new BadRequestException(
          `Solo se puede editar una compra en estado BORRADOR (actual: ${current.estado})`,
        );
      }
      if (lines) {
        await tx.compraItem.deleteMany({ where: { compraId: id } });
        await tx.compraItem.createMany({
          data: lines.items.map((item) => ({ ...item, businessId: companyId, compraId: id })),
        });
      }
      const updated = await tx.compra.update({
        where: { id },
        data: {
          ...(dto.proveedorId ? { proveedorId: dto.proveedorId } : {}),
          ...(dto.fechaRecepcionEsperada !== undefined
            ? { fechaRecepcionEsperada: expectedReceptionDate(dto.fechaRecepcionEsperada) }
            : {}),
          ...(lines ? { total: lines.total } : {}),
        },
        include: { CompraItem: true },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'COMPRA_EDITADA',
        entidad: 'Compra',
        entidadId: id,
        antes: {
          proveedorId: current.proveedorId,
          total: current.total,
          fechaRecepcionEsperada: current.fechaRecepcionEsperada,
        },
        despues: {
          proveedorId: updated.proveedorId,
          total: updated.total,
          fechaRecepcionEsperada: updated.fechaRecepcionEsperada,
          ...(lines ? { renglones: lines.items.length } : {}),
        },
      });
      return updated;
    });
  }

  /**
   * D-PROC-09 / BR-PROC-017: a draft, or an issued order with nothing received, is cancelled
   * with a reason. It keeps its number (if it had one) and can no longer be received or paid.
   */
  async cancelPurchase(
    companyId: string,
    id: string,
    motivo: string,
    userId: string | null = null,
  ) {
    await this.getPurchase(companyId, id);
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Compra" WHERE "businessId" = ${companyId} AND "id" = ${id} FOR UPDATE`;
      const current = await tx.compra.findUniqueOrThrow({
        where: { id },
        select: { estado: true, _count: { select: { RecepcionCompra: true } } },
      });
      const cancellable =
        current.estado === 'BORRADOR' ||
        (current.estado === 'EMITIDA' && current._count.RecepcionCompra === 0);
      if (!cancellable) {
        throw new BadRequestException(
          `Solo se cancela un borrador o una compra emitida sin recepciones (actual: ${current.estado})`,
        );
      }
      const cancelled = await tx.compra.update({
        where: { id },
        data: { estado: 'CANCELADA', motivoCierre: motivo.trim(), canceladaAt: new Date() },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'COMPRA_CANCELADA',
        entidad: 'Compra',
        entidadId: id,
        antes: { estado: current.estado },
        despues: { estado: 'CANCELADA' },
        motivo: motivo.trim(),
      });
      return cancelled;
    });
  }

  /**
   * D-PROC-09 / BR-PROC-018: a partly received order is closed with a reason when the rest is no
   * longer expected. The saldo stays what was received (D-PROC-04); nothing else changes.
   */
  async closePurchase(companyId: string, id: string, motivo: string, userId: string | null = null) {
    await this.getPurchase(companyId, id);
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Compra" WHERE "businessId" = ${companyId} AND "id" = ${id} FOR UPDATE`;
      const current = await tx.compra.findUniqueOrThrow({
        where: { id },
        select: { estado: true },
      });
      if (current.estado !== 'RECEPCION_PARCIAL') {
        throw new BadRequestException(
          `Solo se cierra con faltante una compra recibida en parte (actual: ${current.estado})`,
        );
      }
      const closed = await tx.compra.update({
        where: { id },
        data: { estado: 'CERRADA', motivoCierre: motivo.trim(), cerradaAt: new Date() },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'COMPRA_CERRADA',
        entidad: 'Compra',
        entidadId: id,
        antes: { estado: 'RECEPCION_PARCIAL' },
        despues: { estado: 'CERRADA', saldo: closed.saldo },
        motivo: motivo.trim(),
      });
      return closed;
    });
  }

  /**
   * Confirms the receipt of goods (RF-12: 'receive goods totally or
   * partially... the physical intake must update the stock when the receipt
   * is confirmed'). For each received item:
   * - Validates that no more than what is missing is received (cantidadPedida
   *   - cantidadRecibida accumulated from previous receipts) — D-10:
   *   'receipt differences are identified', a receipt that leaves
   *   cantidadRecibida > cantidadPedida is not allowed unless that is a
   *   separate business decision (not implemented).
   * - Creates a new Lote with the data declared in the DTO.
   * - Creates an 'Entrada' type MovimientoStock, reason Compra, linked to the
   *   RecepcionCompra (same mechanism SalesService uses for Salida/Venta —
   *   stock movement logic is not duplicated).
   * - Updates CompraItem.cantidadRecibida (accumulated).
   * - Recomputes Compra.estado: RECIBIDA if all items are complete,
   *   RECEPCION_PARCIAL if any is missing.
   *
   * All inside a single $transaction — a receipt that is partial in number
   * of items must never leave the stock and the purchase status out of sync
   * with each other.
   *
   * D-PROC-04 (Owner, 2026-12-19): the debt with the supplier is born here. Each receipt adds
   * what arrived at the line's cost to Compra.saldo, so what was received is what is owed.
   * D-PROC-13: the purchase is locked (FOR UPDATE) and the pending quantity is checked again
   * under the lock, so two receipts at once can never exceed what was ordered; a request with
   * the key of an earlier receipt of this purchase returns that receipt instead of a second one.
   */
  async receivePurchase(
    companyId: string,
    purchaseId: string,
    dto: ReceivePurchaseDto,
    userId: string,
  ) {
    const purchase = await this.getPurchase(companyId, purchaseId);
    if (purchase.estado !== 'EMITIDA' && purchase.estado !== 'RECEPCION_PARCIAL') {
      throw new BadRequestException(
        `No se puede recibir mercadería de una compra en estado ${purchase.estado}`,
      );
    }

    const itemsById = new Map(purchase.CompraItem.map((item) => [item.id, item]));
    for (const receipt of dto.items) {
      const item = itemsById.get(receipt.compraItemId);
      if (!item) {
        throw new NotFoundException(`El item ${receipt.compraItemId} no pertenece a esta compra`);
      }
      const pendingQuantity = Number(item.cantidadPedida) - Number(item.cantidadRecibida);
      if (receipt.cantidadRecibida > pendingQuantity) {
        throw new BadRequestException(
          `El item ${receipt.compraItemId} tiene ${pendingQuantity} unidades pendientes, no se pueden recibir ${receipt.cantidadRecibida}`,
        );
      }
    }

    const db = this.prismaFactory.forCompany(companyId);
    // OR-B4-046 rule 9: only a product that controls expiry needs the lot's date.
    const products = await db.producto.findMany({
      where: { id: { in: purchase.CompraItem.map((item) => item.productoId) } },
      select: { id: true, nombre: true, controlaVencimiento: true },
    });
    const productById = new Map(products.map((p) => [p.id, p]));
    for (const receipt of dto.items) {
      const productId = itemsById.get(receipt.compraItemId)?.productoId;
      const product = productId ? productById.get(productId) : undefined;
      if (product?.controlaVencimiento && !receipt.vencimiento) {
        throw new BadRequestException(
          `«${product.nombre}» controla vencimiento: indicá la fecha del lote.`,
        );
      }
    }
    try {
      return await db.$transaction((tx) =>
        this.receiveWithin(tx, companyId, purchase, itemsById, dto, userId),
      );
    } catch (error) {
      // Two requests with the same key at once: the unique index lets one win; return it.
      if (dto.idempotencyKey && isUniqueOn(error, 'idempotencyKey')) {
        const replay = await this.receptionReplay(db, purchaseId, dto.idempotencyKey);
        if (replay) return replay;
      }
      // Lote is unique per (product, numeroLote, company): reusing a batch number for the
      // same product is a user error, not a server failure.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException(
          'Ya existe un lote con ese número para el producto. Usá otro número de lote.',
        );
      }
      throw error;
    }
  }

  /**
   * The receipt itself, inside the caller's transaction (D-PROC-04, D-PROC-13): it locks the
   * purchase, checks status and pending quantities again under the lock, and writes the reception,
   * costs, lots, movements, the saldo and the audit entry. Also used by the one-step load of a
   * supplier document (SSD-PROC-DOC-001 E1), which receives in the same transaction it creates.
   */
  async receiveWithin(
    tx: CompanyScopedTx,
    companyId: string,
    purchase: { id: string; estado: string; proveedorId: string },
    itemsById: Map<string, { id: string; productoId: string; costoUnitario: Prisma.Decimal }>,
    dto: ReceivePurchaseDto,
    userId: string,
  ) {
    const purchaseId = purchase.id;
    // One receipt at a time per purchase: status and pending quantities are read again under
    // this lock, so the checks above are only a quick answer and these are the ones that count.
    await tx.$queryRaw`SELECT "id" FROM "Compra" WHERE "businessId" = ${companyId} AND "id" = ${purchaseId} FOR UPDATE`;
    if (dto.idempotencyKey) {
      const replay = await this.receptionReplay(tx, purchaseId, dto.idempotencyKey);
      if (replay) return replay;
    }
    const current = await tx.compra.findUniqueOrThrow({
      where: { id: purchaseId },
      select: {
        estado: true,
        CompraItem: { select: { id: true, cantidadPedida: true, cantidadRecibida: true } },
      },
    });
    if (current.estado !== 'EMITIDA' && current.estado !== 'RECEPCION_PARCIAL') {
      throw new BadRequestException(
        `No se puede recibir mercadería de una compra en estado ${current.estado}`,
      );
    }
    const currentById = new Map(current.CompraItem.map((item) => [item.id, item]));
    for (const receipt of dto.items) {
      const item = currentById.get(receipt.compraItemId)!;
      const pending = new Prisma.Decimal(item.cantidadPedida).minus(item.cantidadRecibida);
      if (new Prisma.Decimal(receipt.cantidadRecibida).greaterThan(pending)) {
        throw new BadRequestException(
          `El item ${receipt.compraItemId} tiene ${pending.toString()} unidades pendientes, no se pueden recibir ${receipt.cantidadRecibida}`,
        );
      }
    }

    const receptionPayload: Prisma.RecepcionCompraUncheckedCreateInput = {
      businessId: companyId,
      compraId: purchaseId,
      usuarioId: userId,
      observaciones: dto.observaciones,
      idempotencyKey: dto.idempotencyKey ?? null,
      ...(dto.fechaRecepcion ? { fechaRecepcion: receptionDate(dto.fechaRecepcion) } : {}),
    };
    const reception = await tx.recepcionCompra.create({ data: receptionPayload });

    // OR-B4-046 stage C1: the last cost, the average cost and, when the cost changed, a
    // suggested price for a person to review (D10). Read before the new lots exist.
    const costAudit = await applyEntryCosts(
      tx,
      dto.items.map((receipt) => {
        const item = itemsById.get(receipt.compraItemId)!;
        return {
          productoId: item.productoId,
          cantidad: receipt.cantidadRecibida,
          costoUnitario: item.costoUnitario,
        };
      }),
      'Compra',
    );
    if (costAudit.length > 0) await recordAuditMany(tx, companyId, userId, costAudit);
    // OR-B4-052 (stage D1): the supplier's last cost and purchase date for each product; the
    // first supplier of a product becomes its usual one.
    await recordSupplierCosts(
      tx,
      companyId,
      purchase.proveedorId,
      dto.items.map((receipt) => itemsById.get(receipt.compraItemId)!),
    );

    for (const receipt of dto.items) {
      const item = itemsById.get(receipt.compraItemId)!;

      const batchPayload: Prisma.LoteUncheckedCreateInput = {
        businessId: companyId,
        productoId: item.productoId,
        // Without a number, the reception names the lot (one line per product per reception).
        numeroLote: receipt.numeroLote?.trim() || receptionLotNumber(reception),
        vencimiento: receipt.vencimiento ? new Date(receipt.vencimiento) : null,
        cantidad: receipt.cantidadRecibida,
      };
      const batch = await tx.lote.create({ data: batchPayload });

      await tx.movimientoStock.create({
        data: {
          businessId: companyId,
          productoId: item.productoId,
          loteId: batch.id,
          tipoMovimiento: 'ENTRADA',
          causa: 'COMPRA',
          cantidad: receipt.cantidadRecibida,
          motivo: 'Compra',
          referenciaId: purchaseId,
          usuarioId: userId,
          recepcionCompraId: reception.id,
          // ADR-DAT-009: what enters keeps the cost of the purchase line.
          costoUnitario: item.costoUnitario,
        },
      });

      await tx.compraItem.update({
        where: { id: item.id },
        data: { cantidadRecibida: { increment: receipt.cantidadRecibida } },
      });
    }

    // D-PROC-04: what arrived, at the line's cost, is now owed to the supplier.
    const received = dto.items
      .reduce((acc, receipt) => {
        const item = itemsById.get(receipt.compraItemId)!;
        return acc.plus(new Prisma.Decimal(receipt.cantidadRecibida).times(item.costoUnitario));
      }, new Prisma.Decimal(0))
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

    const newStatus = await this.calculateStatusAfterReception(tx, purchaseId);
    await tx.compra.update({
      where: { id: purchaseId },
      data: { estado: newStatus, saldo: { increment: received } },
    });
    await recordAudit(tx, companyId, userId, {
      accion: 'COMPRA_RECIBIDA',
      entidad: 'RecepcionCompra',
      entidadId: reception.id,
      antes: { estado: purchase.estado },
      despues: {
        compraId: purchaseId,
        estado: newStatus,
        renglones: dto.items.length,
        importe: received,
      },
    });

    const saved = await tx.recepcionCompra.findUniqueOrThrow({
      where: { id: reception.id },
      include: { MovimientoStock: true },
    });
    // D10: how many products came with a cost that leaves a price to review.
    const preciosARevisar = costAudit.filter(
      (entry) => (entry.despues as { precioSugerido: number | null }).precioSugerido !== null,
    ).length;
    return { ...saved, preciosARevisar };
  }

  /** The receipt already recorded with this key for this purchase, or null (D-PROC-13). */
  private async receptionReplay(db: PurchaseReader, purchaseId: string, key: string) {
    const existing = await db.recepcionCompra.findFirst({
      where: { idempotencyKey: key },
      include: { MovimientoStock: true },
    });
    if (!existing) return null;
    if (existing.compraId !== purchaseId) throw new ConflictException('IDEMPOTENCY_KEY_REUSED');
    return { ...existing, preciosARevisar: 0 };
  }

  private async calculateStatusAfterReception(tx: CompanyScopedTx, purchaseId: string) {
    const items = await tx.compraItem.findMany({ where: { compraId: purchaseId } });
    const allComplete = items.every(
      (item) => Number(item.cantidadRecibida) >= Number(item.cantidadPedida),
    );
    return allComplete ? 'RECIBIDA' : 'RECEPCION_PARCIAL';
  }

  // --- Pagos a proveedor -------------------------------------------

  async listPayments(companyId: string, purchaseId: string) {
    const purchase = await this.getPurchase(companyId, purchaseId);
    const db = this.prismaFactory.forCompany(companyId);
    return db.pagoProveedor.findMany({
      where: { compraId: purchase.id },
      orderBy: { fecha: 'desc' },
    });
  }

  /**
   * Records a partial or total payment against a Compra and recomputes
   * totalPagado + saldo of the Compra within the same transaction.
   * Paying more than what is owed (current balance) is not allowed.
   *
   * D-PROC-04/13/14 (Owner, 2026-12-19): saldo is what was received and not yet paid, so a
   * purchase with nothing received has nothing to pay. The purchase is locked and its saldo read
   * again under the lock, in Decimal, so two payments at once can never add up to more than the
   * debt; a request with the key of an earlier payment of this purchase returns that payment.
   *
   * D-CASH-23 / BR-CASH-042 (Owner, 2026-12-17): a cash payment leaves the open register as a
   * 'PagoProveedor' movement in the same transaction, under the same Caja lock as every cash
   * write (cash-lock.ts), pointing at the payment. With the register closed or counted (EN_ARQUEO)
   * a cash payment is refused with CAJA_CERRADA; other methods do not touch the register.
   */
  async createPayment(
    companyId: string,
    purchaseId: string,
    dto: CreateSupplierPaymentDto,
    userId: string,
  ) {
    const purchase = await this.getPurchase(companyId, purchaseId);
    const amount = new Prisma.Decimal(dto.monto).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
    // D-PROC-07 / BR-PROC-033: one of four methods; a cheque or a transfer carries its number.
    const method = supplierPaymentMethod(dto);
    if (!method) throw new BadRequestException('Indicá el medio de pago.');
    if (
      (method.medio === 'CHEQUE' || method.medio === 'TRANSFERENCIA') &&
      !dto.referencia?.trim()
    ) {
      throw new BadRequestException(
        method.medio === 'CHEQUE'
          ? 'Indicá el número de cheque.'
          : 'Indicá el número de operación de la transferencia.',
      );
    }

    const db = this.prismaFactory.forCompany(companyId);
    try {
      return await db.$transaction(async (tx) => {
        // One payment at a time per purchase: the saldo is read again under this lock.
        await tx.$queryRaw`SELECT "id" FROM "Compra" WHERE "businessId" = ${companyId} AND "id" = ${purchaseId} FOR UPDATE`;
        if (dto.idempotencyKey) {
          const replay = await this.paymentReplay(tx, purchaseId, dto.idempotencyKey);
          if (replay) return replay;
        }
        const current = await tx.compra.findUniqueOrThrow({
          where: { id: purchaseId },
          select: { saldo: true, totalPagado: true },
        });
        const balance = new Prisma.Decimal(current.saldo);
        if (amount.greaterThan(balance)) {
          throw new BadRequestException(
            `El monto ($${amount.toFixed(2)}) supera el saldo pendiente ($${balance.toFixed(2)})`,
          );
        }

        // The register is checked first, so a refused cash payment writes nothing.
        const cash = method.medio === 'EFECTIVO';
        const register = cash ? await lockOpenRegisterForCash(tx, companyId) : null;
        if (cash && !register) throw new ConflictException('CAJA_CERRADA');
        const payment = await tx.pagoProveedor.create({
          data: {
            businessId: companyId,
            compraId: purchaseId,
            proveedorId: purchase.proveedorId,
            usuarioId: userId,
            monto: amount,
            medioPago: method.texto,
            medio: method.medio,
            referencia: dto.referencia?.trim() || undefined,
            notas: dto.notas,
            idempotencyKey: dto.idempotencyKey ?? null,
          } as Prisma.PagoProveedorUncheckedCreateInput,
        });

        if (register) {
          const invoice = purchase.numeroFactura ? `, factura ${purchase.numeroFactura}` : '';
          await tx.movimientoCaja.create({
            data: {
              businessId: companyId,
              cajaId: register.cajaId,
              aperturaCajaId: register.aperturaCajaId,
              usuarioId: userId,
              tipo: 'PagoProveedor',
              monto: amount,
              descripcion: `Pago a ${purchase.Proveedor.nombre}${invoice}`.slice(0, 200),
              referenciaId: payment.id,
            },
          });
        }

        await tx.compra.update({
          where: { id: purchaseId },
          data: {
            totalPagado: new Prisma.Decimal(current.totalPagado).plus(amount),
            saldo: balance.minus(amount),
          },
        });

        await recordAudit(tx, companyId, userId, {
          accion: 'PAGO_PROVEEDOR',
          entidad: 'PagoProveedor',
          entidadId: payment.id,
          despues: {
            compraId: purchaseId,
            monto: amount,
            medio: method.medio,
            saldo: balance.minus(amount),
          },
        });
        return payment;
      });
    } catch (error) {
      // Two requests with the same key at once: the unique index lets one win; return it.
      if (dto.idempotencyKey && isUniqueOn(error, 'idempotencyKey')) {
        const replay = await this.paymentReplay(db, purchaseId, dto.idempotencyKey);
        if (replay) return replay;
      }
      throw error;
    }
  }

  /** The payment already recorded with this key for this purchase, or null (D-PROC-13). */
  private async paymentReplay(db: PurchaseReader, purchaseId: string, key: string) {
    const existing = await db.pagoProveedor.findFirst({ where: { idempotencyKey: key } });
    if (!existing) return null;
    if (existing.compraId !== purchaseId) throw new ConflictException('IDEMPOTENCY_KEY_REUSED');
    return existing;
  }

  // --- Devoluciones a proveedor ------------------------------------

  async listReturns(companyId: string, purchaseId: string) {
    const purchase = await this.getPurchase(companyId, purchaseId);
    const db = this.prismaFactory.forCompany(companyId);
    return db.devolucionProveedor.findMany({
      where: { compraId: purchase.id },
      include: { DevolucionProveedorItem: true },
      orderBy: { fecha: 'desc' },
    });
  }

  /**
   * Records a return of goods to the supplier. For each item:

   * - Resolves the earliest-expiring lot linked to this purchase when possible.
   * - Allows an explicit loteId for manual correction, validating tenant,
   *   product, and stock before writing.
   * - Atomically generates a Salida/Devolucion movement and reduces the lot.

   * D-PROC-08 (Owner, 2026-12-19): the return lowers the order's saldo by what was returned at
   * the purchase line's cost (never below 0; any excess is a credit with the supplier, settled by
   * the credit note in step 6). The amount is kept on the return. D-PROC-13: the order is locked
   * and a retried request with the same key returns the first return.
   */
  async createReturn(
    companyId: string,
    purchaseId: string,
    dto: CreateSupplierReturnDto,
    userId: string,
  ) {
    const purchase = await this.getPurchase(companyId, purchaseId);
    const db = this.prismaFactory.forCompany(companyId);

    try {
      return await db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "Compra" WHERE "businessId" = ${companyId} AND "id" = ${purchaseId} FOR UPDATE`;
        if (dto.idempotencyKey) {
          const replay = await this.returnReplay(tx, purchaseId, dto.idempotencyKey);
          if (replay) return replay;
        }
        // Resolve a lot only from receipt movements linked to this purchase.
        // If that evidence is missing, fail closed and require the operator to
        // supply a loteId explicitly instead of silently selecting unrelated stock.
        const reservedByLot = new Map<string, number>();
        const resolvedItems: Array<CreateSupplierReturnDto['items'][number] & { loteId: string }> =
          [];

        const purchasedProductIds = new Set(
          purchase.CompraItem.map((purchaseItem) => purchaseItem.productoId),
        );

        for (const item of dto.items) {
          if (!purchasedProductIds.has(item.productoId)) {
            throw new BadRequestException(
              `El producto ${item.productoId} no pertenece a la compra ${purchaseId}.`,
            );
          }

          let selectedLot: { id: string; cantidad: Prisma.Decimal } | null = null;

          if (item.loteId) {
            // Explicit loteId is the manual-correction path. Validate ownership,
            // product relation and available stock inside the same transaction.
            selectedLot = await tx.lote.findFirst({
              where: {
                id: item.loteId,
                businessId: companyId,
                productoId: item.productoId,
              },
              select: { id: true, cantidad: true },
            });
            if (!selectedLot) {
              throw new BadRequestException(
                `El lote indicado no pertenece a este negocio/producto (${item.productoId}); corregí el lote manualmente.`,
              );
            }
          } else {
            const receiptMovements = await tx.movimientoStock.findMany({
              where: {
                businessId: companyId,
                productoId: item.productoId,
                tipoMovimiento: 'ENTRADA',
                causa: 'COMPRA',
                referenciaId: purchaseId,
                loteId: { not: null },
              },
              select: { loteId: true },
            });
            const candidateIds = [
              ...new Set(
                receiptMovements
                  .map((movement) => movement.loteId)
                  .filter((lotId): lotId is string => lotId !== null),
              ),
            ];

            const candidates = candidateIds.length
              ? await tx.lote.findMany({
                  where: {
                    id: { in: candidateIds },
                    businessId: companyId,
                    productoId: item.productoId,
                  },
                  // Lots with a date first, expiring first; lots without one in arrival order.
                  orderBy: [{ vencimiento: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
                  select: { id: true, cantidad: true },
                })
              : [];

            selectedLot =
              candidates.find(
                (lot) => Number(lot.cantidad) - (reservedByLot.get(lot.id) ?? 0) >= item.cantidad,
              ) ?? null;

            if (!selectedLot) {
              throw new BadRequestException(
                `No se encontró un lote de esta compra con stock suficiente para el producto ${item.productoId}; seleccioná o corregí manualmente el loteId y reintentá.`,
              );
            }
          }

          const available = Number(selectedLot.cantidad) - (reservedByLot.get(selectedLot.id) ?? 0);
          if (available < item.cantidad) {
            throw new BadRequestException(
              `Stock insuficiente en el lote ${selectedLot.id}; corregí manualmente el lote o la cantidad.`,
            );
          }

          reservedByLot.set(
            selectedLot.id,
            (reservedByLot.get(selectedLot.id) ?? 0) + item.cantidad,
          );
          resolvedItems.push({ ...item, loteId: selectedLot.id });
        }

        // D-PROC-08: valued at the purchase line's cost, not at a cost the client sends.
        const lineCost = new Map<string, Prisma.Decimal>();
        for (const line of purchase.CompraItem) {
          if (!lineCost.has(line.productoId)) {
            lineCost.set(line.productoId, new Prisma.Decimal(line.costoUnitario));
          }
        }
        const returnedValue = resolvedItems
          .reduce(
            (acc, item) =>
              acc.plus(new Prisma.Decimal(item.cantidad).times(lineCost.get(item.productoId)!)),
            new Prisma.Decimal(0),
          )
          .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

        const returnRecord = await tx.devolucionProveedor.create({
          data: {
            businessId: companyId,
            compraId: purchaseId,
            proveedorId: purchase.proveedorId,
            usuarioId: userId,
            motivo: dto.motivo,
            importe: returnedValue,
            idempotencyKey: dto.idempotencyKey ?? null,
            DevolucionProveedorItem: {
              create: resolvedItems.map((item) => ({
                productoId: item.productoId,
                loteId: item.loteId,
                cantidad: item.cantidad,
                costoUnitario: item.costoUnitario,
              })),
            },
          } as Prisma.DevolucionProveedorUncheckedCreateInput,
          include: { DevolucionProveedorItem: true },
        });

        for (const item of resolvedItems) {
          const deduction = await tx.lote.updateMany({
            where: {
              id: item.loteId,
              businessId: companyId,
              productoId: item.productoId,
              cantidad: { gte: item.cantidad },
            },
            data: { cantidad: { decrement: item.cantidad } },
          });
          if (deduction.count !== 1) {
            throw new BadRequestException(
              `Stock insuficiente o lote inválido para el producto ${item.productoId}; corregí manualmente el lote o la cantidad.`,
            );
          }

          await tx.movimientoStock.create({
            data: {
              businessId: companyId,
              productoId: item.productoId,
              loteId: item.loteId,
              tipoMovimiento: 'SALIDA',
              causa: 'DEVOLUCION',
              cantidad: item.cantidad,
              motivo: 'Devolucion',
              referenciaId: returnRecord.id,
              usuarioId: userId,
              costoUnitario: item.costoUnitario,
            },
          });
        }

        const current = await tx.compra.findUniqueOrThrow({
          where: { id: purchaseId },
          select: { saldo: true },
        });
        const balance = new Prisma.Decimal(current.saldo);
        await tx.compra.update({
          where: { id: purchaseId },
          data: { saldo: Prisma.Decimal.max(0, balance.minus(returnedValue)) },
        });

        await recordAudit(tx, companyId, userId, {
          accion: 'DEVOLUCION_PROVEEDOR',
          entidad: 'DevolucionProveedor',
          entidadId: returnRecord.id,
          despues: {
            compraId: purchaseId,
            importe: returnedValue,
            renglones: resolvedItems.length,
          },
          motivo: dto.motivo ?? null,
        });
        return returnRecord;
      });
    } catch (error) {
      // Two requests with the same key at once: the unique index lets one win; return it.
      if (dto.idempotencyKey && isUniqueOn(error, 'idempotencyKey')) {
        const replay = await this.returnReplay(db, purchaseId, dto.idempotencyKey);
        if (replay) return replay;
      }
      throw error;
    }
  }

  /** The return already recorded with this key for this purchase, or null (D-PROC-13). */
  private async returnReplay(db: PurchaseReader, purchaseId: string, key: string) {
    const existing = await db.devolucionProveedor.findFirst({
      where: { idempotencyKey: key },
      include: { DevolucionProveedorItem: true },
    });
    if (!existing) return null;
    if (existing.compraId !== purchaseId) throw new ConflictException('IDEMPOTENCY_KEY_REUSED');
    return existing;
  }
}

/**
 * The lot name of a reception when the person did not type one: the day and a piece of the
 * reception's id, so it is unique per product (one line per product in each reception).
 */
function receptionLotNumber(reception: { id: string; fecha?: Date | null; createdAt?: Date }) {
  const day = (reception.fecha ?? reception.createdAt ?? new Date())
    .toISOString()
    .slice(0, 10)
    .replace(/-/g, '');
  return `REC-${day}-${reception.id.slice(0, 6).toUpperCase()}`;
}

/** Reads that work both on the scoped client and inside its transaction. */
type PurchaseReader = Pick<
  CompanyScopedTx,
  'recepcionCompra' | 'pagoProveedor' | 'devolucionProveedor'
>;

/** A unique-index violation (P2002) on the given column. */
function isUniqueOn(error: unknown, column: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  const target = (error.meta as { target?: unknown } | undefined)?.target;
  return Array.isArray(target) ? target.includes(column) : String(target ?? '').includes(column);
}
