import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { arcaView } from './supplier-document-arca.service';
import { recordAudit } from '../auditoria/audit-catalog';
import { argentinaDay } from '../sales/sale-daily-counters';
import { CreateSupplierDocumentDto } from './dto/create-supplier-document.dto';
import {
  applySupplierDocument,
  calendarDay,
  daysBetween,
  documentDueDate,
  documentLabel,
  dueGroup,
  type SupplierDocumentKind,
} from './supplier-documents';

/** Order states a document can be applied to: issued, with or without receptions, or closed. */
export const DOCUMENTABLE = ['EMITIDA', 'RECEPCION_PARCIAL', 'RECIBIDA', 'CERRADA'] as const;
/** Documents that charge the order, so their due date is the order's. */
export const CHARGES = new Set<SupplierDocumentKind>(['FACTURA', 'REMITO', 'NOTA_DEBITO']);

const D = (value: Prisma.Decimal.Value) => new Prisma.Decimal(value);

type CompanyScopedTx = Parameters<
  Parameters<ReturnType<CompanyScopedPrismaService['forCompany']>['$transaction']>[0]
>[0];

/** What a document does to one order, worked out under its lock. */
interface OrderPlan {
  compraId: string;
  importeAplicado: Prisma.Decimal;
  cubre: Prisma.Decimal;
  ajuste: Prisma.Decimal;
  reemplaza: string[];
  saldo: Prisma.Decimal;
}

/**
 * D-PROC-05 / D-PROC-20 (Owner, 2026-12-19) and D-DOC-13 / D-DOC-15 (Owner, 2026-12-28): the
 * documents a supplier issues, applied to its orders, and what is owed and when (PROC-V11, V14).
 * Everything goes through the business's scoped client; each order is locked while its saldo
 * changes, the same lock payments and returns take.
 */
/** Plan v2 stage E: the document's foot by IVA rate and its perceptions, in order. */
const FOOT = {
  DocumentoProveedorIva: { orderBy: { alicuotaPorcentaje: 'desc' as const } },
  DocumentoProveedorPercepcion: { orderBy: { createdAt: 'asc' as const } },
};

/**
 * Plan v2 stage E: the document's foot. Nothing here stops a load (Owner, 2026-12-29: «no
 * bloquees nada»): a rate typed twice adds up into one row, and perceptions one by one that do not
 * add up to the printed total keep both, with a note on the document to check them.
 */
export function fiscalFoot(dto: {
  percepciones?: number;
  ivas?: Array<{ alicuota: number; neto: number; iva: number }>;
  percepcionesDetalle?: Array<{ tipo: string; jurisdiccion?: string; importe: number }>;
}) {
  const byRate = new Map<number, { neto: Prisma.Decimal; iva: Prisma.Decimal }>();
  for (const r of dto.ivas ?? []) {
    const seen = byRate.get(r.alicuota) ?? { neto: D(0), iva: D(0) };
    byRate.set(r.alicuota, { neto: seen.neto.plus(r.neto), iva: seen.iva.plus(r.iva) });
  }
  const detalle = dto.percepcionesDetalle ?? [];
  const sum = detalle.reduce((acc, p) => acc.plus(p.importe), D(0)).toDecimalPlaces(2);
  const printed = dto.percepciones === undefined ? null : D(dto.percepciones);
  const off = detalle.length > 0 && printed !== null && sum.minus(printed).abs().greaterThan(0.01);
  return {
    percepciones: printed ?? sum,
    aviso: off
      ? `Las percepciones por tipo suman $${sum.toFixed(2)} y el total dice $${printed.toFixed(2)}: revisarlas`
      : null,
    ivas: [...byRate].map(([alicuota, r]) => ({
      alicuotaPorcentaje: D(alicuota),
      neto: r.neto,
      iva: r.iva,
    })),
    detalle: detalle.map((p) => ({
      tipo: p.tipo as 'IVA' | 'IIBB' | 'GANANCIAS' | 'OTRA',
      jurisdiccion: p.jurisdiccion || null,
      importe: D(p.importe),
    })),
  };
}

@Injectable()
export class SupplierDocumentsService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async listForSupplier(companyId: string, supplierId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const supplier = await db.proveedor.findUnique({ where: { id: supplierId } });
    if (!supplier) throw new NotFoundException('Proveedor no encontrado');
    const docs = await db.documentoProveedor.findMany({
      where: { proveedorId: supplierId },
      include: { DocumentoProveedorCompra: true, ...FOOT },
      orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
    });
    return docs.map((doc) => this.view(doc));
  }

  /** DOC-V01: the last 100 documents, newest first, with their supplier. */
  async listAll(companyId: string, ids?: string[]) {
    const db = this.prismaFactory.forCompany(companyId);
    const docs = await db.documentoProveedor.findMany({
      // SSD-SRC-001: only the ones a page of the search shows.
      ...(ids ? { where: { id: { in: ids } } } : {}),
      include: {
        DocumentoProveedorCompra: true,
        Proveedor: { select: { nombre: true } },
        DocumentoProveedorAdjunto: { select: { id: true }, orderBy: { orden: 'asc' } },
        ...FOOT,
      },
      orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });
    return docs.map((doc) => ({
      ...this.view(doc),
      proveedor: doc.Proveedor.nombre,
      hojas: doc.DocumentoProveedorAdjunto.map((h) => h.id),
    }));
  }

  async listForPurchase(companyId: string, purchaseId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const purchase = await db.compra.findUnique({ where: { id: purchaseId } });
    if (!purchase) throw new NotFoundException('Compra no encontrada');
    const docs = await db.documentoProveedor.findMany({
      where: { DocumentoProveedorCompra: { some: { compraId: purchaseId } } },
      include: { DocumentoProveedorCompra: true },
      orderBy: [{ fecha: 'desc' }, { createdAt: 'desc' }],
    });
    return docs.map((doc) => this.view(doc));
  }

  /**
   * PROC-V11: registers the document and applies it to its orders in one transaction. The number
   * is unique per supplier, type, letter and point of sale (BR-PROC-028, D-DOC-13); an amount that
   * differs from what was received needs a reason (D-PROC-05); the due date is the date plus the
   * supplier's days to pay unless typed (BR-PROC-029).
   */
  async create(
    companyId: string,
    supplierId: string,
    dto: CreateSupplierDocumentDto,
    userId: string,
  ) {
    if (dto.fecha > argentinaDay(new Date())) {
      throw new BadRequestException('La fecha del documento no puede ser posterior a hoy.');
    }
    if (dto.vencimiento && dto.vencimiento < dto.fecha) {
      throw new BadRequestException('El vencimiento no puede ser anterior a la fecha.');
    }
    const ids = dto.compras.map((c) => c.compraId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Cada orden va una sola vez.');
    }
    const applied = dto.compras.reduce((sum, c) => sum.plus(c.importeAplicado), D(0));
    if (!applied.equals(D(dto.importe))) {
      throw new BadRequestException({
        message: `Lo aplicado a las órdenes ($${applied.toFixed(2)}) tiene que sumar el importe del documento ($${D(dto.importe).toFixed(2)}).`,
        code: 'DOCUMENT_AMOUNT_MISMATCH',
      });
    }

    const db = this.prismaFactory.forCompany(companyId);
    try {
      return await db.$transaction((tx) =>
        this.createWithin(tx, companyId, supplierId, dto, userId),
      );
    } catch (error) {
      // Two loads of the same document at once: the unique index lets one win.
      if (isUniqueOnNumber(error)) {
        throw duplicateError(null);
      }
      throw error;
    }
  }

  /**
   * Locks one order and works out what the document does to it (D-DOC-17). Refuses an order of
   * another supplier, a draft or cancelled order, an invoice of an order with nothing received,
   * and a result that would leave the order in the business's favour.
   */
  private async planOrder(
    tx: CompanyScopedTx,
    companyId: string,
    supplierId: string,
    tipo: SupplierDocumentKind,
    item: { compraId: string; importeAplicado: number },
  ): Promise<OrderPlan> {
    await tx.$queryRaw`SELECT "id" FROM "Compra" WHERE "businessId" = ${companyId} AND "id" = ${item.compraId} FOR UPDATE`;
    const purchase = await tx.compra.findUnique({
      where: { id: item.compraId },
      include: {
        CompraItem: { select: { cantidadRecibida: true, costoUnitario: true } },
        DevolucionProveedor: { select: { importe: true } },
        DocumentoProveedorCompra: {
          select: {
            id: true,
            importeAplicado: true,
            cubre: true,
            reemplazadaAt: true,
            DocumentoProveedor: { select: { tipo: true } },
          },
        },
        _count: { select: { RecepcionCompra: true } },
      },
    });
    if (purchase?.proveedorId !== supplierId) {
      throw new NotFoundException('Compra no encontrada');
    }
    if (!(DOCUMENTABLE as readonly string[]).includes(purchase.estado)) {
      throw new ConflictException(
        'Solo se cargan documentos de órdenes emitidas (no de borradores ni canceladas).',
      );
    }
    if ((tipo === 'FACTURA' || tipo === 'REMITO') && !purchase._count.RecepcionCompra) {
      throw new ConflictException({
        message: 'Primero recibí la mercadería de esa orden y después cargá la factura.',
        code: 'DOCUMENT_NOTHING_RECEIVED',
      });
    }
    const recibido = purchase.CompraItem.reduce(
      (sum, line) => sum.plus(D(line.cantidadRecibida).times(line.costoUnitario)),
      D(0),
    );
    const plan = applySupplierDocument(tipo, item.importeAplicado, {
      recibido,
      saldo: purchase.saldo,
      cargos: purchase.DocumentoProveedorCompra.filter(
        (a) =>
          !a.reemplazadaAt &&
          (a.DocumentoProveedor.tipo === 'FACTURA' || a.DocumentoProveedor.tipo === 'REMITO'),
      ).map((a) => ({
        id: a.id,
        tipo: a.DocumentoProveedor.tipo,
        importeAplicado: a.importeAplicado,
        cubre: a.cubre,
      })),
      devuelto: purchase.DevolucionProveedor.reduce((s, r) => s.plus(r.importe ?? 0), D(0)),
      devueltoCubierto: purchase.DocumentoProveedorCompra.filter(
        (a) => a.DocumentoProveedor.tipo === 'NOTA_CREDITO',
      ).reduce((s, a) => s.plus(a.cubre), D(0)),
    });
    const saldo = D(purchase.saldo).plus(plan.ajuste);
    if (saldo.isNegative()) {
      throw new ConflictException({
        message: `Con este documento la orden quedaría a tu favor ($${saldo.negated().toFixed(2)}). Por ahora no se puede dejar saldo a favor.`,
        code: 'DOCUMENT_EXCEEDS_BALANCE',
      });
    }
    return {
      compraId: item.compraId,
      importeAplicado: D(item.importeAplicado),
      ...plan,
      saldo,
    };
  }

  /**
   * The document and its applications inside the caller's transaction: the number is checked
   * again, each order is locked and planned (D-DOC-17), and the reason is required when the saldo
   * changes. The one-step load (E1) calls it after receiving in the same transaction.
   */
  async createWithin(
    tx: CompanyScopedTx,
    companyId: string,
    supplierId: string,
    dto: Omit<CreateSupplierDocumentDto, 'compras'> & {
      compras: Array<{ compraId: string; importeAplicado: number }>;
    },
    userId: string,
  ) {
    const fecha = calendarDay(dto.fecha);
    const fiscal = fiscalFoot(dto);
    const supplier = await tx.proveedor.findUnique({ where: { id: supplierId } });
    if (!supplier) throw new NotFoundException('Proveedor no encontrado');
    const duplicate = await tx.documentoProveedor.findFirst({
      where: {
        proveedorId: supplierId,
        tipo: dto.tipo,
        letra: dto.letra,
        puntoVenta: dto.puntoVenta,
        numero: dto.numero,
      },
    });
    if (duplicate) throw duplicateError(duplicate.createdAt);

    // Orders in a fixed order, so two documents over the same orders never deadlock.
    const sorted = [...dto.compras].sort((a, b) => a.compraId.localeCompare(b.compraId));
    const plans: OrderPlan[] = [];
    for (const item of sorted) {
      plans.push(await this.planOrder(tx, companyId, supplierId, dto.tipo, item));
    }
    if (plans.some((p) => !p.ajuste.isZero()) && !dto.motivo) {
      throw new BadRequestException({
        message:
          'El importe no coincide con lo recibido. Contá por qué (precio, bonificación, flete…).',
        code: 'DOCUMENT_ADJUSTMENT_REASON_REQUIRED',
      });
    }

    const doc = await tx.documentoProveedor.create({
      data: {
        businessId: companyId,
        proveedorId: supplierId,
        usuarioId: userId,
        tipo: dto.tipo,
        letra: dto.letra,
        puntoVenta: dto.puntoVenta,
        numero: dto.numero,
        fecha,
        vencimiento: dto.vencimiento
          ? calendarDay(dto.vencimiento)
          : documentDueDate(fecha, supplier.plazoPagoDias),
        importe: D(dto.importe),
        cae: dto.cae || null,
        caeVencimiento: dto.caeVencimiento ? calendarDay(dto.caeVencimiento) : null,
        impuestosInternos: D(dto.impuestosInternos ?? 0),
        percepciones: fiscal.percepciones,
        netoNoGravado: D(dto.netoNoGravado ?? 0),
        exento: D(dto.exento ?? 0),
        sinAutorizacion: dto.sinAutorizacion ?? false,
        motivo: dto.motivo || null,
        notas: [dto.notas, fiscal.aviso].filter(Boolean).join('. ') || null,
      },
    });
    // Plan v2 stage E: the foot as printed, for the purchase book (SPEC-ACC-001 §37.3).
    for (const rate of fiscal.ivas) {
      await tx.documentoProveedorIva.create({
        data: { businessId: companyId, documentoId: doc.id, ...rate },
      });
    }
    for (const perception of fiscal.detalle) {
      await tx.documentoProveedorPercepcion.create({
        data: { businessId: companyId, documentoId: doc.id, ...perception },
      });
    }
    const now = new Date();
    for (const plan of plans) {
      if (plan.reemplaza.length) {
        await tx.documentoProveedorCompra.updateMany({
          where: { id: { in: plan.reemplaza } },
          data: { reemplazadaAt: now },
        });
      }
      await tx.documentoProveedorCompra.create({
        data: {
          businessId: companyId,
          documentoId: doc.id,
          compraId: plan.compraId,
          importeAplicado: plan.importeAplicado,
          cubre: plan.cubre,
          ajuste: plan.ajuste,
        },
      });
      if (!plan.ajuste.isZero()) {
        await tx.compra.update({ where: { id: plan.compraId }, data: { saldo: plan.saldo } });
      }
    }
    await recordAudit(tx, companyId, userId, {
      accion: 'DOCUMENTO_PROVEEDOR_CARGADO',
      entidad: 'DocumentoProveedor',
      entidadId: doc.id,
      despues: {
        documento: documentLabel(doc),
        proveedorId: supplierId,
        importe: doc.importe,
        vencimiento: doc.vencimiento,
        sinAutorizacion: doc.sinAutorizacion,
        motivo: doc.motivo,
        compras: plans.map((p) => ({
          compraId: p.compraId,
          importeAplicado: p.importeAplicado,
          ajuste: p.ajuste,
          saldo: p.saldo,
        })),
      },
    });
    const created = await tx.documentoProveedor.findUniqueOrThrow({
      where: { id: doc.id },
      include: { DocumentoProveedorCompra: true, ...FOOT },
    });
    return this.view(created);
  }

  /**
   * PROC-V14 (D-PROC-20): the orders with something to pay, each with its due date: the earliest
   * of the invoices, delivery notes and debit notes applied to it, or, without any, its first
   * reception plus the supplier's days to pay.
   */
  async payables(companyId: string, supplierId?: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const orders = await db.compra.findMany({
      where: {
        saldo: { gt: 0 },
        estado: { in: [...DOCUMENTABLE] },
        ...(supplierId ? { proveedorId: supplierId } : {}),
      },
      include: {
        Proveedor: { select: { id: true, nombre: true, plazoPagoDias: true } },
        RecepcionCompra: {
          select: { fechaRecepcion: true },
          orderBy: { fechaRecepcion: 'asc' },
          take: 1,
        },
        DocumentoProveedorCompra: {
          where: { reemplazadaAt: null },
          include: { DocumentoProveedor: true },
        },
      },
    });
    const today = argentinaDay(new Date());
    const rows = orders.map((order) => {
      const charges = order.DocumentoProveedorCompra.map((a) => a.DocumentoProveedor)
        .filter((doc) => CHARGES.has(doc.tipo))
        .sort((a, b) => a.vencimiento.getTime() - b.vencimiento.getTime());
      const first = charges[0];
      const received = order.RecepcionCompra[0]?.fechaRecepcion;
      let due: Date | null = first?.vencimiento ?? null;
      if (!due && received) {
        due = documentDueDate(calendarDay(argentinaDay(received)), order.Proveedor.plazoPagoDias);
      }
      const dueDay = due ? argentinaDay(due) : today;
      return {
        compraId: order.id,
        numero: order.numero,
        proveedor: { id: order.Proveedor.id, nombre: order.Proveedor.nombre },
        saldo: order.saldo,
        documento: first ? documentLabel(first) : null,
        vencimiento: dueDay,
        diasAtraso: Math.max(0, daysBetween(dueDay, today)),
        grupo: dueGroup(dueDay, today),
      };
    });
    rows.sort((a, b) => a.vencimiento.localeCompare(b.vencimiento));
    const sum = (list: typeof rows) => list.reduce((s, r) => s.plus(r.saldo), D(0));
    return {
      hoy: today,
      total: sum(rows),
      vencido: sum(rows.filter((r) => r.grupo === 'VENCIDO')),
      estaSemana: sum(rows.filter((r) => r.grupo === 'ESTA_SEMANA')),
      ordenes: rows,
    };
  }

  private view(
    doc: Prisma.DocumentoProveedorGetPayload<{ include: { DocumentoProveedorCompra: true } }> &
      Partial<Prisma.DocumentoProveedorGetPayload<{ include: typeof FOOT }>>,
  ) {
    return {
      id: doc.id,
      proveedorId: doc.proveedorId,
      tipo: doc.tipo,
      letra: doc.letra,
      puntoVenta: doc.puntoVenta,
      numero: doc.numero,
      etiqueta: documentLabel(doc),
      fecha: argentinaDay(doc.fecha),
      vencimiento: argentinaDay(doc.vencimiento),
      importe: doc.importe,
      cae: doc.cae,
      sinAutorizacion: doc.sinAutorizacion,
      // Plan v2 stage F: ARCA's answer about the receipt, once asked.
      arca: arcaView(doc),
      motivo: doc.motivo,
      notas: doc.notas,
      createdAt: doc.createdAt,
      // Plan v2 stage E: the foot as printed, for the purchase book (SPEC-ACC-001 §37.3).
      pie: {
        impuestosInternos: doc.impuestosInternos,
        percepciones: doc.percepciones,
        netoNoGravado: doc.netoNoGravado,
        exento: doc.exento,
        ivas: (doc.DocumentoProveedorIva ?? []).map((r) => ({
          alicuota: Number(r.alicuotaPorcentaje),
          neto: r.neto,
          iva: r.iva,
        })),
        percepcionesDetalle: (doc.DocumentoProveedorPercepcion ?? []).map((p) => ({
          tipo: p.tipo,
          jurisdiccion: p.jurisdiccion,
          importe: p.importe,
        })),
      },
      compras: doc.DocumentoProveedorCompra.map((a) => ({
        compraId: a.compraId,
        importeAplicado: a.importeAplicado,
        ajuste: a.ajuste,
        reemplazado: a.reemplazadaAt !== null,
      })),
    };
  }
}

/** A unique-index violation (P2002) of the document number: two loads of it at once. */
function isUniqueOnNumber(error: unknown): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  const target = (error.meta as { target?: unknown } | undefined)?.target;
  if (Array.isArray(target)) return target.includes('numero');
  return typeof target === 'string' && target.includes('numero');
}

function duplicateError(at: Date | null) {
  return new ConflictException({
    message: at
      ? `Ya cargaste este documento el ${argentinaDay(at).split('-').reverse().join('/')}.`
      : 'Ya cargaste este documento.',
    code: 'DOCUMENT_NUMBER_DUPLICATE',
  });
}
