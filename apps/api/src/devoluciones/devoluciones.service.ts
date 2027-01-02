import { valuationCost } from '../catalog/product-cost';
import { lockOpenRegisterForCash } from '../cash-register/cash-lock';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  CreateDevolucionDto,
  ExchangeDevolucionDto,
  CreateDevolucionItemDto,
  ProcessRefundDto,
  RETURN_REASONS,
  ReceiveDevolucionDto,
} from './dto';
import { ReturnNotifierService } from './return-notifier.service';
import { SalesService } from '../sales/sales.service';
import { InventoryService } from '../inventory/inventory.service';
import { methodLabel } from '../payments/payment-methods';
import { branchWhere } from '../branches/branch-scope';
import { lotsOf } from '../branches/branch-stock';

/**
 * OR-B4-034: a sale can be returned up to 10 days after it was made. OR-B4-035 rule 4: each
 * Business can change it (Empresa.configuracion.devoluciones.plazoDias); this is the default.
 */
export const RETURN_WINDOW_DAYS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

const DESTINATION_NOTE = {
  REINGRESO: 'Destino: vuelve a la venta',
  DESCARTE: 'Destino: descarte',
} as const;

const round2 = (n: number) => Math.round(n * 100) / 100;
const money = (n: number) =>
  `$ ${n.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** OR-B4-035 rule 6 — the stored reason: the fixed label plus the comment, if any. */
export const reasonText = (item: Pick<CreateDevolucionItemDto, 'motivoCodigo' | 'motivo'>) => {
  const label = RETURN_REASONS[item.motivoCodigo];
  const comment = item.motivo?.trim();
  return comment ? `${label}: ${comment}` : label;
};

/**
 * OR-B4-035 — a return closed without a refund (cancelled, or rejected after inspection) is
 * stored as PROCESADA with a RECHAZADO refund whose result starts with one of these.
 */
/** OR-B4-035 rule 2 — the payment method of the credit a return leaves on an exchange sale. */
export const EXCHANGE_METHOD = 'cambio';

export const CLOSED_PREFIX = { CANCEL: 'Cancelada', REJECT: 'Rechazada tras inspección' } as const;

/**
 * Customer returns (OR-B4-034), registered by the team from the original sale:
 *   SOLICITADA → AUTORIZADA → RECIBIDA (each product inspected: back on sale or discarded)
 *   → PROCESADA (refund by the method the sale was paid with).
 * A return never edits the Sale (workshop item 392). Stock moves only when a product is
 * received and inspected back on sale, into the lots the sale took it from. A cash refund
 * leaves the open register as a 'Devolucion' movement; other methods are recorded for the
 * team to return by hand (Wapsell does not move that money).
 * Every query is scoped by the Business explicitly.
 */
@Injectable()
export class DevolucionesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: ReturnNotifierService,
    private readonly sales: SalesService,
    private readonly inventory: InventoryService,
  ) {}

  private readonly include = {
    Cliente: { select: { id: true, nombre: true } },
    Venta: { select: { id: true, numero: true, createdAt: true } },
    DevolucionClienteItem: {
      include: { VentaItem: { select: { Producto: { select: { nombre: true } } } } },
      orderBy: { createdAt: 'asc' as const },
    },
    Reembolso: true,
  } satisfies Prisma.DevolucionClienteInclude;

  private view(
    row: Prisma.DevolucionClienteGetPayload<{ include: DevolucionesService['include'] }>,
  ) {
    return {
      id: row.id,
      numero: row.numeroDevolucion,
      estado: row.estado,
      ventaId: row.ventaId,
      ventaNumero: row.Venta.numero,
      ventaFecha: row.ventaFecha,
      cliente: row.Cliente,
      motivo: row.motivo,
      observaciones: row.observaciones,
      montoReembolsable: row.montoReembolsable.toString(),
      fechaSolicitud: row.fechaSolicitud,
      fechaAutorizacion: row.fechaAutorizacion,
      fechaRecibida: row.fechaRecibida,
      fechaProcesada: row.fechaProcesada,
      items: row.DevolucionClienteItem.map((item) => ({
        id: item.id,
        ventaItemId: item.ventaItemId,
        productoId: item.productoId,
        producto: item.VentaItem.Producto.nombre,
        cantidad: Number(item.cantidad),
        precioDevuelto: item.precioDevuelto.toString(),
        monto: item.montoLineaDevuelto.toString(),
        motivo: item.motivo,
        destino: item.observaciones,
      })),
      reembolso: row.Reembolso
        ? {
            estado: row.Reembolso.estado,
            metodo: row.Reembolso.metodoReembolso,
            monto: row.Reembolso.montoActual.toString(),
            resultado: row.Reembolso.resultado,
          }
        : null,
    };
  }

  private async load(companyId: string, id: string) {
    const row = await this.prisma.devolucionCliente.findFirst({
      where: { id, businessId: companyId, ...branchWhere(companyId) },
      include: this.include,
    });
    if (!row) throw new NotFoundException('Devolución no encontrada');
    return row;
  }

  /** What each line of the sale is worth per unit, after the customer's discount. */
  private unitNet(item: {
    precioUnitario: Prisma.Decimal;
    cantidad: Prisma.Decimal;
    descuentoItem: Prisma.Decimal;
    descuentoFidelizacionPorcentaje: Prisma.Decimal | null;
  }) {
    const qty = Number(item.cantidad);
    const pct = item.descuentoFidelizacionPorcentaje
      ? Number(item.descuentoFidelizacionPorcentaje)
      : 0;
    const lineTotal =
      Number(item.precioUnitario) * qty * (1 - pct / 100) - Number(item.descuentoItem);
    return qty > 0 ? lineTotal / qty : 0;
  }

  /** OR-B4-035 rule 4 — the Business's return window, in days. */
  async windowDays(companyId: string): Promise<number> {
    const business = await this.prisma.empresa.findUnique({
      where: { id: companyId },
      select: { configuracion: true },
    });
    const config = (business?.configuracion ?? {}) as { devoluciones?: { plazoDias?: unknown } };
    const days = Number(config.devoluciones?.plazoDias);
    return Number.isInteger(days) && days > 0 ? days : RETURN_WINDOW_DAYS;
  }

  async settings(companyId: string) {
    return { plazoDias: await this.windowDays(companyId), predeterminado: RETURN_WINDOW_DAYS };
  }

  async updateSettings(companyId: string, userId: string, plazoDias: number) {
    const before = await this.windowDays(companyId);
    await this.prisma.$transaction(async (tx) => {
      const business = await tx.empresa.findUniqueOrThrow({
        where: { id: companyId },
        select: { configuracion: true },
      });
      const config = { ...((business.configuracion ?? {}) as Record<string, unknown>) };
      config.devoluciones = {
        ...((config.devoluciones ?? {}) as Record<string, unknown>),
        plazoDias,
      };
      await tx.empresa.update({
        where: { id: companyId },
        data: { configuracion: config as Prisma.InputJsonValue },
      });
      await tx.auditLog.create({
        data: {
          businessId: companyId,
          usuarioId: userId,
          accion: 'UPDATE',
          entidadAfectada: 'Empresa.devoluciones',
          entidadId: companyId,
          valoresAnteriores: { plazoDias: before },
          valoresPosteriores: { plazoDias },
        },
      });
    });
    return this.settings(companyId);
  }

  /**
   * Registered by the team (OR-B4-034). `canOverride` (Owner/Admin) lets it go past the
   * window with a recorded reason (OR-B4-035 rule 5).
   */
  async create(
    companyId: string,
    userId: string,
    dto: CreateDevolucionDto,
    now = new Date(),
    canOverride = false,
  ) {
    return this.register(companyId, { userId, canOverride }, dto, now);
  }

  /**
   * OR-B4-035 rule 1 — the store customer asks for it from «Mis compras». Only a sale made to
   * that customer; it arrives «Por autorizar» like any other.
   */
  async createForCustomer(
    companyId: string,
    customerId: string,
    dto: Omit<CreateDevolucionDto, 'clienteId'>,
    now = new Date(),
  ) {
    const sale = await this.prisma.venta.findFirst({
      where: { id: dto.ventaId, businessId: companyId, clienteId: customerId },
      select: { id: true },
    });
    if (!sale) throw new NotFoundException('Compra no encontrada');
    return this.register(companyId, { customerId }, { ...dto, clienteId: undefined }, now);
  }

  /**
   * OR-B4-035 rule 1 — the store customer's purchases (sales made to them) with what can still
   * be returned of each line and the returns they already have.
   */
  async customerPurchases(companyId: string, customerId: string, now = new Date()) {
    const window = await this.windowDays(companyId);
    const sales = await this.prisma.venta.findMany({
      where: { businessId: companyId, clienteId: customerId, estado: { not: 'ANULADA' } },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { VentaItem: { include: { Producto: { select: { nombre: true } } } } },
    });
    const returns = await this.prisma.devolucionCliente.findMany({
      where: { businessId: companyId, ventaId: { in: sales.map((s) => s.id) } },
      include: this.include,
      orderBy: { createdAt: 'asc' },
    });
    return sales.map((sale) => {
      const own = returns.filter((r) => r.ventaId === sale.id);
      const returned = new Map<string, number>();
      for (const r of own.filter((x) => x.Reembolso?.estado !== 'RECHAZADO')) {
        for (const item of r.DevolucionClienteItem) {
          returned.set(
            item.ventaItemId,
            (returned.get(item.ventaItemId) ?? 0) + Number(item.cantidad),
          );
        }
      }
      const days = Math.floor((now.getTime() - sale.createdAt.getTime()) / DAY_MS);
      return {
        id: sale.id,
        numero: sale.numero,
        fecha: sale.createdAt,
        total: sale.total.toString(),
        diasParaDevolver: Math.max(0, window - days),
        devolvible: days <= window,
        items: sale.VentaItem.map((item) => ({
          ventaItemId: item.id,
          producto: item.Producto.nombre,
          cantidad: Number(item.cantidad),
          disponible: Number(item.cantidad) - (returned.get(item.id) ?? 0),
          precio: round2(this.unitNet(item)).toFixed(2),
        })),
        devoluciones: own.map((r) => {
          const v = this.view(r);
          return {
            id: v.id,
            numero: v.numero,
            estado: v.estado,
            reembolso: v.reembolso,
            fechaSolicitud: v.fechaSolicitud,
            montoReembolsable: v.montoReembolsable,
            items: v.items.map((i) => ({ producto: i.producto, cantidad: i.cantidad })),
          };
        }),
      };
    });
  }

  private async register(
    companyId: string,
    actor: { userId?: string; customerId?: string; canOverride?: boolean },
    dto: CreateDevolucionDto,
    now: Date,
  ) {
    const userId = actor.userId ?? null;
    const sale = await this.prisma.venta.findFirst({
      where: { id: dto.ventaId, businessId: companyId, ...branchWhere(companyId) },
      include: { VentaItem: true },
    });
    if (!sale) throw new NotFoundException('Venta no encontrada');
    if (sale.estado === 'ANULADA') throw new ConflictException('La venta está anulada');
    const days = Math.floor((now.getTime() - sale.createdAt.getTime()) / DAY_MS);
    const window = await this.windowDays(companyId);
    const lateReason = dto.fuera_de_plazo?.trim();
    const late = days > window;
    if (late && !(actor.canOverride && lateReason)) {
      throw new ConflictException(
        `Pasaron ${days} días desde la venta: se aceptan devoluciones hasta ${window} días después.` +
          (actor.canOverride
            ? ' Para registrarla igual, indicá el motivo.'
            : actor.userId
              ? ' Solo el Owner o un administrador puede registrarla fuera de plazo.'
              : ''),
      );
    }

    const clienteId = sale.clienteId ?? dto.clienteId;
    if (!clienteId) {
      throw new BadRequestException(
        'La venta fue a consumidor final: indicá a qué cliente corresponde la devolución.',
      );
    }
    const customer = await this.prisma.cliente.findFirst({
      where: { id: clienteId, businessId: companyId },
      select: { id: true },
    });
    if (!customer) throw new NotFoundException('Cliente no encontrado');

    const returned = await this.prisma.devolucionClienteItem.groupBy({
      by: ['ventaItemId'],
      where: {
        DevolucionCliente: {
          ventaId: sale.id,
          businessId: companyId,
          // A cancelled or rejected return (OR-B4-035) took nothing back.
          NOT: { Reembolso: { is: { estado: 'RECHAZADO' } } },
        },
      },
      _sum: { cantidad: true },
    });
    const returnedOf = new Map(returned.map((r) => [r.ventaItemId, Number(r._sum.cantidad ?? 0)]));
    const saleItemOf = new Map(sale.VentaItem.map((item) => [item.id, item]));
    const seen = new Set<string>();

    const lines = dto.items.map((item) => {
      const saleItem = saleItemOf.get(item.ventaItemId);
      if (!saleItem) throw new BadRequestException('Uno de los productos no es de esta venta');
      if (seen.has(item.ventaItemId))
        throw new BadRequestException('Un producto está repetido en la devolución');
      seen.add(item.ventaItemId);
      const available = Number(saleItem.cantidad) - (returnedOf.get(item.ventaItemId) ?? 0);
      if (item.cantidad > available) {
        throw new BadRequestException(
          available > 0
            ? `Se pueden devolver como máximo ${available} unidades de ese producto.`
            : 'Ese producto ya se devolvió completo.',
        );
      }
      const unit = round2(this.unitNet(saleItem));
      return {
        ventaItemId: saleItem.id,
        productoId: saleItem.productoId,
        cantidad: new Prisma.Decimal(item.cantidad),
        precioUnitarioOriginal: saleItem.precioUnitario,
        precioDevuelto: new Prisma.Decimal(unit),
        descuentoItem: new Prisma.Decimal(0),
        montoLineaDevuelto: new Prisma.Decimal(round2(unit * item.cantidad)),
        motivo: reasonText(item),
      };
    });
    const total = round2(lines.reduce((sum, l) => sum + Number(l.montoLineaDevuelto), 0));

    const created = await this.prisma.$transaction(
      async (tx) => {
        const last = await tx.devolucionCliente.aggregate({
          where: { businessId: companyId },
          _max: { numeroDevolucion: true },
        });
        const row = await tx.devolucionCliente.create({
          data: {
            businessId: companyId,
            clienteId,
            ventaId: sale.id,
            // A customer request has no team member behind it: creadoPorId (no FK) keeps the
            // Customer and createdBy (FK to Usuario) stays empty.
            creadoPorId: userId ?? (actor.customerId as string),
            createdBy: userId,
            ...(actor.customerId ? { observaciones: 'Pedida por el cliente desde la tienda' } : {}),
            ...(late ? { observaciones: `Fuera de plazo (${days} días): ${lateReason}` } : {}),
            numeroDevolucion: (last._max.numeroDevolucion ?? 0) + 1,
            ventaFecha: sale.createdAt,
            diasDesdeVenta: days,
            montoTotal: new Prisma.Decimal(total),
            montoReembolsable: new Prisma.Decimal(total),
            motivo: dto.motivo_general?.trim() || lines.map((l) => l.motivo).join('; '),
            DevolucionClienteItem: { create: lines },
          },
        });
        await tx.auditLog.create({
          data: {
            businessId: companyId,
            usuarioId: userId,
            accion: 'CREATE',
            entidadAfectada: 'DevolucionCliente',
            entidadId: row.id,
            valoresPosteriores: {
              ventaId: sale.id,
              total,
              items: lines.length,
              ...(actor.customerId ? { origen: 'tienda', clienteId: actor.customerId } : {}),
              ...(late ? { fueraDePlazo: { dias: days, plazo: window, motivo: lateReason } } : {}),
            },
            ventaId: sale.id,
          },
        });
        return row;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    await this.notifier.notify(
      companyId,
      clienteId,
      created.id,
      'solicitada',
      `Registramos tu devolución #${created.numeroDevolucion} de la venta ${sale.numero ?? ''}. ` +
        'Te avisamos cuando la autoricemos.',
    );
    return this.view(await this.load(companyId, created.id));
  }

  async list(companyId: string, query: { estado?: string; limit?: number; offset?: number } = {}) {
    const where: Prisma.DevolucionClienteWhereInput = {
      businessId: companyId,
      ...branchWhere(companyId),
      ...(query.estado
        ? { estado: query.estado as Prisma.EnumEstadoDevolucionFilter['equals'] }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.devolucionCliente.findMany({
        where,
        include: this.include,
        orderBy: { createdAt: 'desc' },
        take: Math.min(Number(query.limit) || 50, 100),
        skip: Number(query.offset) || 0,
      }),
      this.prisma.devolucionCliente.count({ where }),
    ]);
    return { items: rows.map((row) => this.view(row)), total };
  }

  async get(companyId: string, id: string) {
    return this.view(await this.load(companyId, id));
  }

  async authorize(companyId: string, id: string, userId: string, notes?: string) {
    const row = await this.load(companyId, id);
    if (row.estado !== 'SOLICITADA') throw new ConflictException('La devolución ya fue autorizada');
    await this.prisma.$transaction([
      this.prisma.devolucionCliente.updateMany({
        where: { id, businessId: companyId, estado: 'SOLICITADA' },
        data: {
          estado: 'AUTORIZADA',
          fechaAutorizacion: new Date(),
          ...(notes?.trim() ? { observaciones: notes.trim() } : {}),
        },
      }),
      this.prisma.auditLog.create({
        data: {
          businessId: companyId,
          usuarioId: userId,
          accion: 'AUTORIZAR',
          entidadAfectada: 'DevolucionCliente',
          entidadId: id,
          ventaId: row.ventaId,
        },
      }),
    ]);
    await this.notifier.notify(
      companyId,
      row.clienteId,
      id,
      'autorizada',
      `Autorizamos tu devolución #${row.numeroDevolucion}. Acercanos los productos para revisarlos.`,
    );
    return this.view(await this.load(companyId, id));
  }

  /**
   * The products are back and inspected. Each one says where it goes: REINGRESO returns the
   * units to the lots the sale took them from (newest first); DESCARTE keeps them out of the
   * available stock (workshop items 394, 395, 420).
   */
  async receive(companyId: string, id: string, userId: string, dto: ReceiveDevolucionDto) {
    const row = await this.load(companyId, id);
    if (row.estado !== 'AUTORIZADA') {
      throw new ConflictException(
        row.estado === 'SOLICITADA'
          ? 'Primero hay que autorizar la devolución'
          : 'La devolución ya fue recibida',
      );
    }
    const destinationOf = new Map(dto.items.map((i) => [i.itemId, i.destino]));
    if (
      row.DevolucionClienteItem.some((item) => !destinationOf.has(item.id)) ||
      destinationOf.size !== row.DevolucionClienteItem.length
    ) {
      throw new BadRequestException('Indicá el destino de cada producto devuelto');
    }

    await this.prisma.$transaction(
      async (tx) => {
        for (const item of row.DevolucionClienteItem) {
          const destino = destinationOf.get(item.id)!;
          await tx.devolucionClienteItem.update({
            where: { id: item.id },
            data: { observaciones: DESTINATION_NOTE[destino] },
          });
          if (destino === 'REINGRESO') {
            await this.restock(
              tx,
              companyId,
              row.ventaId,
              row.id,
              row.numeroDevolucion,
              item.productoId,
              Number(item.cantidad),
              userId,
            );
          }
        }
        const updated = await tx.devolucionCliente.updateMany({
          where: { id, businessId: companyId, estado: 'AUTORIZADA' },
          data: {
            estado: 'RECIBIDA',
            fechaRecibida: new Date(),
            ...(dto.condition_check?.trim()
              ? {
                  observaciones: [row.observaciones, dto.condition_check.trim()]
                    .filter(Boolean)
                    .join(' · '),
                }
              : {}),
          },
        });
        if (updated.count !== 1)
          throw new ConflictException('La devolución cambió mientras se recibía');
        await tx.auditLog.create({
          data: {
            businessId: companyId,
            usuarioId: userId,
            accion: 'RECIBIR',
            entidadAfectada: 'DevolucionCliente',
            entidadId: id,
            valoresPosteriores: Object.fromEntries(destinationOf),
            ventaId: row.ventaId,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    await this.notifier.notify(
      companyId,
      row.clienteId,
      id,
      'recibida',
      `Recibimos y revisamos los productos de tu devolución #${row.numeroDevolucion}. Falta el reembolso.`,
    );
    return this.view(await this.load(companyId, id));
  }

  /** Puts units back into the lots the sale deducted them from (newest movement first). */
  private async restock(
    tx: Prisma.TransactionClient,
    companyId: string,
    saleId: string,
    returnId: string,
    returnNumber: number | null,
    productId: string,
    quantity: number,
    userId: string,
  ) {
    const outflows = await tx.movimientoStock.findMany({
      where: {
        businessId: companyId,
        productoId: productId,
        referenciaId: saleId,
        tipoMovimiento: 'SALIDA',
        loteId: { not: null },
      },
      orderBy: { createdAt: 'desc' },
    });
    // ADR-DAT-009: what comes back is valued at the product's average cost.
    const costed = await tx.producto.findFirst({
      where: { id: productId, businessId: companyId },
      select: { costo: true, costoPromedio: true },
    });
    const productCost = costed ? valuationCost(costed) : null;
    let remaining = quantity;
    const targets: Array<{ loteId: string; cantidad: number }> = [];
    for (const out of outflows) {
      if (remaining <= 0) break;
      const back = Math.min(remaining, Number(out.cantidad));
      targets.push({ loteId: out.loteId as string, cantidad: back });
      remaining -= back;
    }
    if (remaining > 0) {
      // The sale's movements cover less than what comes back (e.g. data loaded before
      // movements existed): the rest goes to the product's newest lot, in the branch that sold it.
      const sale = await tx.venta.findFirst({
        where: { id: saleId, businessId: companyId },
        select: { sucursalId: true },
      });
      const newest = await tx.lote.findFirst({
        where: {
          businessId: companyId,
          productoId: productId,
          ...lotsOf({ sucursalId: sale?.sucursalId }),
        },
        orderBy: [{ vencimiento: { sort: 'desc', nulls: 'last' } }, { createdAt: 'desc' }],
      });
      if (!newest)
        throw new ConflictException('El producto no tiene lotes donde reingresar el stock');
      targets.push({ loteId: newest.id, cantidad: remaining });
    }
    // D-INV-01 A: Inventory writes the lots and the movements.
    await this.inventory.returnToLots(
      tx,
      companyId,
      targets.map((target) => ({
        productId,
        lotId: target.loteId,
        quantity: target.cantidad,
        // ADR-DAT-009: what comes back enters at the product's current cost.
        unitCost: productCost,
      })),
      {
        cause: 'DEVOLUCION',
        reason: `Devolución${returnNumber ? ` #${returnNumber}` : ''}`,
        referenceId: returnId,
        userId,
      },
    );
  }

  /**
   * Refund by the method the sale was paid with (workshop item 398), never more than what
   * was collected for the sale minus what other returns of it already refunded. Cash leaves
   * the open register; other methods are recorded as PENDIENTE_MANUAL for the team to
   * return through the bank or Mercado Pago.
   */
  async processRefund(companyId: string, id: string, userId: string, dto: ProcessRefundDto) {
    const row = await this.load(companyId, id);
    if (row.estado !== 'RECIBIDA') {
      throw new ConflictException(
        row.estado === 'PROCESADA'
          ? 'La devolución ya fue reembolsada'
          : 'Primero hay que recibir los productos',
      );
    }
    const { maximum, method, paidBy } = await this.refundBasis(companyId, row);
    if (dto.splits) {
      return this.splitRefund(companyId, row, userId, dto, maximum, paidBy);
    }
    if (dto.amount !== undefined && round2(dto.amount) > maximum) {
      throw new BadRequestException(`Se pueden devolver como máximo ${money(maximum)}.`);
    }
    const amount = dto.amount === undefined ? maximum : round2(dto.amount);
    const partial = amount < maximum;
    const notes = dto.notes?.trim();

    await this.prisma.$transaction(
      async (tx) => {
        let estado: 'EXITO' | 'PENDIENTE_MANUAL' = 'EXITO';
        let resultado: string;
        if (amount === 0) {
          resultado = 'La venta no tenía cobros: no hay dinero para devolver';
        } else if (method === 'efectivo') {
          const { cajaId, aperturaCajaId } = await this.openRegister(tx, companyId);
          await tx.movimientoCaja.create({
            data: {
              businessId: companyId,
              cajaId,
              aperturaCajaId,
              usuarioId: userId,
              tipo: 'Devolucion',
              monto: new Prisma.Decimal(amount),
              descripcion: `Devolución${row.numeroDevolucion ? ` #${row.numeroDevolucion}` : ''} de la venta ${row.Venta.numero ?? row.ventaId}`,
              referenciaId: row.id,
            },
          });
          resultado = partial
            ? 'Devuelto en parte, en efectivo desde la caja'
            : 'Devuelto en efectivo desde la caja';
        } else {
          estado = 'PENDIENTE_MANUAL';
          resultado = `Devolver${partial ? ' en parte' : ''} por ${method ? methodLabel(method) : 'el medio original'} fuera de Wapsell`;
        }
        await tx.reembolso.create({
          data: {
            devolucionClienteId: row.id,
            businessId: companyId,
            estado,
            montoReembolsable: row.montoReembolsable,
            montoActual: new Prisma.Decimal(amount),
            metodoReembolso: method,
            resultado: notes ? `${resultado} · ${notes}` : resultado,
            procesadoEn: estado === 'EXITO' ? new Date() : null,
          },
        });
        const updated = await tx.devolucionCliente.updateMany({
          where: { id, businessId: companyId, estado: 'RECIBIDA' },
          data: { estado: 'PROCESADA', fechaProcesada: new Date() },
        });
        if (updated.count !== 1)
          throw new ConflictException('La devolución cambió mientras se reembolsaba');
        await tx.auditLog.create({
          data: {
            businessId: companyId,
            usuarioId: userId,
            accion: 'REEMBOLSO',
            entidadAfectada: 'DevolucionCliente',
            entidadId: id,
            valoresPosteriores: { monto: amount, maximo: maximum, metodo: method, estado },
            ventaId: row.ventaId,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    await this.notifier.notify(
      companyId,
      row.clienteId,
      id,
      'reembolsada',
      this.refundNotice(row.numeroDevolucion, amount, method),
    );
    return this.view(await this.load(companyId, id));
  }

  /**
   * What a received return can give back: its value, never more than what was collected for
   * the sale minus what earlier returns of it already used; and the method to give it back by
   * (the sale's largest payment, leaving aside credit from an exchange).
   */
  private async refundBasis(
    companyId: string,
    row: { ventaId: string; montoReembolsable: Prisma.Decimal },
  ) {
    const payments = await this.prisma.pago.findMany({
      where: { businessId: companyId, ventaId: row.ventaId, estado: 'APROBADO' },
      orderBy: { monto: 'desc' },
    });
    const collected = payments.reduce((sum, p) => sum + Number(p.monto), 0);
    const previous = await this.prisma.reembolso.aggregate({
      where: {
        businessId: companyId,
        DevolucionCliente: { ventaId: row.ventaId },
        estado: { in: ['EXITO', 'PENDIENTE_MANUAL'] },
      },
      _sum: { montoActual: true },
    });
    const maximum = round2(
      Math.max(
        0,
        Math.min(Number(row.montoReembolsable), collected - Number(previous._sum.montoActual ?? 0)),
      ),
    );
    const method = payments.find((p) => p.medio !== EXCHANGE_METHOD)?.medio ?? null;
    const paidBy = new Map<string, number>();
    for (const p of payments.filter((x) => x.medio !== EXCHANGE_METHOD)) {
      paidBy.set(p.medio, round2((paidBy.get(p.medio) ?? 0) + Number(p.monto)));
    }
    return { maximum, method, paidBy };
  }

  /**
   * OR-B4-035 rule 7 — refund by several methods: cash leaves the register, the rest is left
   * for the team to return by hand. One refund record (method `mixto` when more than one) with
   * the detail in its result.
   */
  private async splitRefund(
    companyId: string,
    row: Awaited<ReturnType<DevolucionesService['load']>>,
    userId: string,
    dto: ProcessRefundDto,
    maximum: number,
    paidBy: Map<string, number>,
  ) {
    const splits = new Map<string, number>();
    for (const split of dto.splits ?? []) {
      splits.set(split.metodo, round2((splits.get(split.metodo) ?? 0) + split.monto));
    }
    for (const [metodo, monto] of splits) {
      const paid = paidBy.get(metodo);
      if (paid === undefined)
        throw new BadRequestException(`La venta no se pagó con ${methodLabel(metodo)}.`);
      if (monto > paid) {
        throw new BadRequestException(
          `Con ${methodLabel(metodo)} se pagaron ${money(paid)}: no se puede devolver más.`,
        );
      }
    }
    const amount = round2([...splits.values()].reduce((sum, m) => sum + m, 0));
    if (amount > maximum) {
      throw new BadRequestException(`Se pueden devolver como máximo ${money(maximum)}.`);
    }
    const cash = splits.get('efectivo') ?? 0;
    const manual = [...splits].filter(([metodo]) => metodo !== 'efectivo');
    const detail = [...splits]
      .map(([metodo, monto]) => `${money(monto)} por ${methodLabel(metodo)}`)
      .join(' + ');
    const estado: 'EXITO' | 'PENDIENTE_MANUAL' = manual.length > 0 ? 'PENDIENTE_MANUAL' : 'EXITO';
    const notes = dto.notes?.trim();
    const resultado =
      `Devuelto ${amount < maximum ? 'en parte ' : ''}por varios medios: ${detail}` +
      (manual.length > 0 ? ' (lo que no es efectivo, fuera de Wapsell)' : '') +
      (notes ? ` · ${notes}` : '');

    await this.prisma.$transaction(
      async (tx) => {
        if (cash > 0) {
          const { cajaId, aperturaCajaId } = await this.openRegister(tx, companyId);
          await tx.movimientoCaja.create({
            data: {
              businessId: companyId,
              cajaId,
              aperturaCajaId,
              usuarioId: userId,
              tipo: 'Devolucion',
              monto: new Prisma.Decimal(cash),
              descripcion: `Devolución #${row.numeroDevolucion} de la venta ${row.Venta.numero ?? row.ventaId} (parte en efectivo)`,
              referenciaId: row.id,
            },
          });
        }
        await tx.reembolso.create({
          data: {
            devolucionClienteId: row.id,
            businessId: companyId,
            estado,
            montoReembolsable: row.montoReembolsable,
            montoActual: new Prisma.Decimal(amount),
            metodoReembolso: splits.size === 1 ? [...splits.keys()][0] : 'mixto',
            resultado,
            procesadoEn: estado === 'EXITO' ? new Date() : null,
          },
        });
        const updated = await tx.devolucionCliente.updateMany({
          where: { id: row.id, businessId: companyId, estado: 'RECIBIDA' },
          data: { estado: 'PROCESADA', fechaProcesada: new Date() },
        });
        if (updated.count !== 1)
          throw new ConflictException('La devolución cambió mientras se reembolsaba');
        await tx.auditLog.create({
          data: {
            businessId: companyId,
            usuarioId: userId,
            accion: 'REEMBOLSO',
            entidadAfectada: 'DevolucionCliente',
            entidadId: row.id,
            valoresPosteriores: {
              monto: amount,
              maximo: maximum,
              medios: Object.fromEntries(splits),
              estado,
            },
            ventaId: row.ventaId,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    await this.notifier.notify(
      companyId,
      row.clienteId,
      row.id,
      'reembolsada',
      `Tu devolución #${row.numeroDevolucion} terminó: te devolvemos ${detail}.`,
    );
    return this.view(await this.load(companyId, row.id));
  }

  /** The open register's opening, or CAJA_CERRADA. */
  private async openRegister(tx: Prisma.TransactionClient, companyId: string) {
    // Same Caja lock as the shift count and closing (cash-lock.ts): after the count
    // (EN_ARQUEO) the register only accepts the closing.
    const register = await lockOpenRegisterForCash(tx, companyId);
    if (!register) throw new ConflictException('CAJA_CERRADA');
    return register;
  }

  /**
   * OR-B4-035 rule 2 — exchange instead of refund. A new sale of the products the customer
   * takes is created (stock leaves as in any sale); the return's credit pays it as a
   * `cambio` payment. If the new products cost more, the customer pays the difference by
   * the method chosen; if less, the rest of the credit is given back like a refund.
   * The sale is created with a key tied to the return, so a retry reuses it.
   */
  async exchange(companyId: string, id: string, userId: string, dto: ExchangeDevolucionDto) {
    const row = await this.load(companyId, id);
    if (row.estado !== 'RECIBIDA') {
      throw new ConflictException(
        row.estado === 'PROCESADA'
          ? 'La devolución ya está cerrada'
          : 'Primero hay que recibir los productos',
      );
    }
    const { maximum, method } = await this.refundBasis(companyId, row);
    const quote = await this.sales.quote(
      { canal: 'presencial', clienteId: row.clienteId, items: dto.items },
      companyId,
    );
    const total = round2(Number(quote.total));
    const credit = round2(Math.min(maximum, total));
    const difference = round2(total - credit);
    const leftover = round2(maximum - credit);
    if (difference > 0 && !dto.medio) {
      throw new BadRequestException(
        `Los productos nuevos cuestan ${money(difference)} más: elegí cómo paga la diferencia.`,
      );
    }
    if ((difference > 0 && dto.medio === 'efectivo') || (leftover > 0 && method === 'efectivo')) {
      await this.openRegister(this.prisma, companyId);
    }

    const sale = await this.sales.create(
      {
        canal: 'presencial',
        clienteId: row.clienteId,
        items: dto.items,
        idempotencyKey: `cambio-${row.id}`,
      },
      companyId,
      userId,
    );
    const saleLabel = `#${sale.numero ?? sale.id.slice(0, 8)}`;

    let estado: 'EXITO' | 'PENDIENTE_MANUAL' = 'EXITO';
    let resultado = `Cambio por la venta ${saleLabel}`;
    await this.prisma.$transaction(
      async (tx) => {
        if (credit > 0) {
          await tx.pago.create({
            data: {
              businessId: companyId,
              usuarioId: userId,
              ventaId: sale.id,
              monto: new Prisma.Decimal(credit),
              medio: EXCHANGE_METHOD,
              estado: 'APROBADO',
              referencia: `Devolución #${row.numeroDevolucion}`,
            },
          });
        }
        if (leftover > 0 && method === 'efectivo') {
          const { cajaId, aperturaCajaId } = await this.openRegister(tx, companyId);
          await tx.movimientoCaja.create({
            data: {
              businessId: companyId,
              cajaId,
              aperturaCajaId,
              usuarioId: userId,
              tipo: 'Devolucion',
              monto: new Prisma.Decimal(leftover),
              descripcion: `Resto de la devolución #${row.numeroDevolucion} (cambio por la venta ${saleLabel})`,
              referenciaId: row.id,
            },
          });
          resultado += ` · se devolvieron ${money(leftover)} en efectivo`;
        } else if (leftover > 0) {
          estado = 'PENDIENTE_MANUAL';
          resultado += ` · devolver ${money(leftover)} por ${method ? methodLabel(method) : 'el medio original'} fuera de Wapsell`;
        } else if (difference > 0) {
          resultado += ` · el cliente paga ${money(difference)} de diferencia`;
        }
        await tx.reembolso.create({
          data: {
            devolucionClienteId: row.id,
            businessId: companyId,
            estado,
            montoReembolsable: row.montoReembolsable,
            // The whole credit used (applied to the new sale + given back), so later returns
            // of the original sale count it as already returned.
            montoActual: new Prisma.Decimal(maximum),
            metodoReembolso: leftover > 0 ? method : EXCHANGE_METHOD,
            resultado,
            procesadoEn: estado === 'EXITO' ? new Date() : null,
          },
        });
        const updated = await tx.devolucionCliente.updateMany({
          where: { id, businessId: companyId, estado: 'RECIBIDA' },
          data: { estado: 'PROCESADA', fechaProcesada: new Date() },
        });
        if (updated.count !== 1) throw new ConflictException('La devolución cambió mientras tanto');
        await tx.auditLog.create({
          data: {
            businessId: companyId,
            usuarioId: userId,
            accion: 'CAMBIO',
            entidadAfectada: 'DevolucionCliente',
            entidadId: id,
            valoresPosteriores: {
              ventaNueva: sale.id,
              total,
              credito: credit,
              diferencia: difference,
              resto: leftover,
            },
            ventaId: row.ventaId,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );

    let pendiente = 0;
    if (difference > 0 && dto.medio) {
      try {
        await this.sales.createPayment(
          sale.id,
          {
            medio: dto.medio,
            monto: difference,
            montoRecibido: dto.montoRecibido,
            referencia: dto.referencia,
          },
          companyId,
          userId,
        );
      } catch {
        // The exchange is done; the difference stays as the new sale's balance to charge
        // from Ventas.
        pendiente = difference;
      }
    }
    await this.notifier.notify(
      companyId,
      row.clienteId,
      id,
      'cambio',
      `Tu devolución #${row.numeroDevolucion} terminó: la cambiamos por otros productos (venta ${saleLabel}).`,
    );
    return {
      ...this.view(await this.load(companyId, id)),
      ventaNueva: {
        id: sale.id,
        numero: sale.numero,
        total: total.toFixed(2),
        credito: credit.toFixed(2),
        diferencia: difference.toFixed(2),
        resto: leftover.toFixed(2),
        pendiente: pendiente.toFixed(2),
      },
    };
  }

  private refundNotice(numero: number | null, amount: number, method: string | null) {
    if (amount === 0) return `Tu devolución #${numero} terminó.`;
    if (method === 'efectivo') {
      return `Tu devolución #${numero} terminó: te devolvimos ${money(amount)} en efectivo.`;
    }
    return `Tu devolución #${numero} terminó: te devolvemos ${money(amount)} por ${method ? methodLabel(method) : 'el medio con que pagaste'}.`;
  }

  /**
   * OR-B4-035 rule 10 — cancel, with a reason, while nothing moved yet (SOLICITADA or
   * AUTORIZADA): no stock, no money.
   */
  async cancel(companyId: string, id: string, userId: string, motivo: string) {
    const row = await this.load(companyId, id);
    if (row.estado !== 'SOLICITADA' && row.estado !== 'AUTORIZADA') {
      throw new ConflictException('Solo se puede cancelar antes de recibir los productos');
    }
    const reason = motivo.trim();
    await this.close(companyId, row, userId, 'CANCELAR', `${CLOSED_PREFIX.CANCEL}: ${reason}`);
    await this.notifier.notify(
      companyId,
      row.clienteId,
      id,
      'cancelada',
      `Cancelamos tu devolución #${row.numeroDevolucion}. Motivo: ${reason}`,
    );
    return this.view(await this.load(companyId, id));
  }

  /**
   * OR-B4-035 rule 3 — after inspecting the products the Business rejects the return: no
   * money, the products go back to the customer, so the stock does not move.
   */
  async reject(companyId: string, id: string, userId: string, motivo: string) {
    const row = await this.load(companyId, id);
    if (row.estado !== 'AUTORIZADA') {
      throw new ConflictException(
        row.estado === 'SOLICITADA'
          ? 'Primero hay que autorizar la devolución'
          : 'La devolución ya fue recibida',
      );
    }
    const reason = motivo.trim();
    await this.close(companyId, row, userId, 'RECHAZAR', `${CLOSED_PREFIX.REJECT}: ${reason}`);
    await this.notifier.notify(
      companyId,
      row.clienteId,
      id,
      'rechazada',
      `Revisamos los productos de tu devolución #${row.numeroDevolucion} y no podemos aceptarla: ${reason}. Te los devolvemos.`,
    );
    return this.view(await this.load(companyId, id));
  }

  /** Closes a return without refunding it: PROCESADA plus a RECHAZADO refund of 0. */
  private async close(
    companyId: string,
    row: Awaited<ReturnType<DevolucionesService['load']>>,
    userId: string,
    accion: 'CANCELAR' | 'RECHAZAR',
    resultado: string,
  ) {
    await this.prisma.$transaction(
      async (tx) => {
        const updated = await tx.devolucionCliente.updateMany({
          where: { id: row.id, businessId: companyId, estado: row.estado },
          data: { estado: 'PROCESADA', fechaProcesada: new Date() },
        });
        if (updated.count !== 1) throw new ConflictException('La devolución cambió mientras tanto');
        await tx.reembolso.create({
          data: {
            devolucionClienteId: row.id,
            businessId: companyId,
            estado: 'RECHAZADO',
            montoReembolsable: row.montoReembolsable,
            montoActual: new Prisma.Decimal(0),
            resultado,
          },
        });
        await tx.auditLog.create({
          data: {
            businessId: companyId,
            usuarioId: userId,
            accion,
            entidadAfectada: 'DevolucionCliente',
            entidadId: row.id,
            valoresPosteriores: { resultado },
            ventaId: row.ventaId,
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
  }
}
