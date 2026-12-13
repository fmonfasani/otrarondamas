import { soldAs } from '../catalog/presentations';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { EstadoPedido, Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { reservedByProduct } from '../inventory/reservations';
import { recordAudit } from '../auditoria/audit-catalog';
import { UpdateOrderStatusDto } from './dto/update-order-status.dto';
import {
  ACCEPT_MINUTES,
  CANCELLABLE_STATES,
  CHANGE_ANSWER_HOURS,
  NEXT_STATES,
  stockLeaves,
  stockReturns,
} from './order-states';
import { OrderEventsService } from './order-events.service';
import { OrderRefundsService } from '../payments/mercadopago/order-refunds.service';

/**
 * Fase 4: the time of each step the customer follows, kept the first time it happens (an order
 * sent again after a failed delivery keeps when it first left).
 */
function stepTimes(
  order: {
    aceptadoAt: Date | null;
    listoAt: Date | null;
    salioAt: Date | null;
    entregadoAt: Date | null;
  },
  to: string,
  now: Date,
) {
  if (to === 'CONFIRMADO' && !order.aceptadoAt) return { aceptadoAt: now };
  if (to === 'LISTO' && !order.listoAt) return { listoAt: now };
  if (to === 'EN_CAMINO' && !order.salioAt) return { salioAt: now };
  if (to === 'ENTREGADO' && !order.entregadoAt) return { entregadoAt: now };
  return {};
}

/** Fase 5: the steps of a delivery only its courier takes. */
const COURIER_STEPS: readonly string[] = ['EN_CAMINO', 'ENTREGADO', 'ENTREGA_FALLIDA'];

/** Fase 3: the orders on the live board — every one still to be accepted, made or delivered. */
export /** Entregas (panel): the most recent deliveries read at once. */
const DELIVERIES_LIMIT = 500;

const BOARD_STATES = [
  'RECIBIDO',
  'CONFIRMADO',
  'EN_PREPARACION',
  'LISTO',
  'ASIGNADO',
  'EN_CAMINO',
  'ENTREGA_FALLIDA',
  // P04-V03: still the store's to follow while the customer answers the change.
  'REQUIERE_MODIFICACION',
] as const;

// Same pattern as inventory.service.ts: the real types of the company-scoped client.
type CompanyScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type CompanyScopedTx = Parameters<Parameters<CompanyScopedClient['$transaction']>[0]>[0];
type OrderItem = { productoId: string; cantidad: Prisma.Decimal; Producto: { nombre: string } };

/** Quantities in Decimal(18,4): sums of Numbers are rounded back to 4 places. */
const round4 = (n: number) => Math.round(n * 1e4) / 1e4;

/** What an order asks for, per product (a product may come in more than one line). */
function wantedOf(items: OrderItem[]) {
  const wanted = new Map<string, { nombre: string; cantidad: number }>();
  for (const item of items) {
    const current = wanted.get(item.productoId);
    wanted.set(item.productoId, {
      nombre: item.Producto.nombre,
      cantidad: round4((current?.cantidad ?? 0) + Number(item.cantidad)),
    });
  }
  return wanted;
}

/**
 * Phase 4 of the Online Store (RF-06): the seller's counterpart — the
 * inbox where they view and manage what came in through the public store
 * (store.controller.ts, canalOrigen='web') or the chat.
 *
 * #168 and OR-B4-049: the order moves along NEXT_STATES (order-states.ts). Confirming reserves
 * the stock; the stock leaves the business at the first of EN_CAMINO / ENTREGADO; a failed delivery
 * brings it back, still reserved; cancelling is possible until the stock leaves.
 */
@Injectable()
export class OrdersService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly inventoryService: InventoryService,
    // Fase 3: the team's open screens hear each change at once.
    @Optional() private readonly events?: OrderEventsService,
    @Optional() private readonly refunds?: OrderRefundsService,
  ) {}

  /**
   * Fase 3 — Pedidos en vivo: what is still to be accepted, made or delivered, oldest first, with
   * what the board shows of each, and whether the store paused taking new orders.
   */
  async board(companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const [business, orders] = await Promise.all([
      db.empresa.findUnique({ where: { id: companyId }, select: { pedidosPausadosHasta: true } }),
      db.pedido.findMany({
        where: { estado: { in: [...BOARD_STATES] } },
        orderBy: { createdAt: 'asc' },
        take: 100,
        include: {
          Cliente: { select: { nombre: true } },
          PedidoItem: {
            include: {
              Producto: { select: { nombre: true } },
              Presentacion: { select: { nombre: true } },
            },
          },
          Pago: { where: { estado: 'APROBADO' }, select: { monto: true } },
          Repartidor: { select: { nombre: true } },
        },
      }),
    ]);
    const pausedUntil = business?.pedidosPausadosHasta ?? null;
    return {
      pausadoHasta: pausedUntil && pausedUntil.getTime() > Date.now() ? pausedUntil : null,
      pedidos: orders.map((order) => ({
        id: order.id,
        numero: order.numero,
        estado: order.estado,
        createdAt: order.createdAt,
        total: order.total,
        costoEnvio: order.costoEnvio,
        pagado: order.Pago.reduce((sum, pago) => sum + Number(pago.monto), 0).toFixed(2),
        tipoEntrega: order.tipoEntrega,
        kmEntrega: order.kmEntrega,
        aceptarAntes: order.aceptarAntes,
        listoEstimado: order.listoEstimado,
        cliente: order.Cliente?.nombre ?? null,
        repartidor: order.Repartidor?.nombre ?? null,
        salioAt: order.salioAt,
        items: order.PedidoItem.map((item) => soldAs(item)),
      })),
    };
  }

  /**
   * Entregas (panel) — the Business's home deliveries, newest first: who takes each one, where
   * it goes, and when it left and arrived. Read-only; only this Business's orders (forCompany).
   * Never the delivery code or the customer's credentials.
   */
  async deliveries(companyId: string, take = DELIVERIES_LIMIT) {
    const db = this.prismaFactory.forCompany(companyId);
    const orders = await db.pedido.findMany({
      where: { tipoEntrega: 'ENVIO' },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Math.max(1, take), DELIVERIES_LIMIT),
      select: {
        id: true,
        numero: true,
        estado: true,
        createdAt: true,
        total: true,
        costoEnvio: true,
        direccionEntrega: true,
        kmEntrega: true,
        repartidorId: true,
        salioAt: true,
        entregadoAt: true,
        Cliente: { select: { nombre: true } },
        Repartidor: { select: { nombre: true } },
      },
    });
    return orders.map((order) => ({
      id: order.id,
      numero: order.numero,
      estado: order.estado,
      createdAt: order.createdAt,
      total: order.total,
      costoEnvio: order.costoEnvio,
      direccion: order.direccionEntrega,
      km: order.kmEntrega,
      cliente: order.Cliente?.nombre ?? null,
      repartidorId: order.repartidorId,
      repartidor: order.Repartidor?.nombre ?? null,
      salioAt: order.salioAt,
      entregadoAt: order.entregadoAt,
    }));
  }

  /**
   * Fase 4 — what the customer sees of their own order while they wait for it: its state, the
   * time of each step, the delivery and its refunds. Never another customer's order (404).
   */
  async trackForCustomer(companyId: string, customerId: string, orderId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const order = await db.pedido.findFirst({
      where: { id: orderId, clienteId: customerId },
      include: {
        PedidoItem: {
          include: {
            Producto: { select: { nombre: true } },
            Presentacion: { select: { nombre: true } },
          },
        },
        ReembolsoPedido: { select: { estado: true, monto: true } },
        Repartidor: { select: { nombre: true } },
      },
    });
    if (!order) throw new NotFoundException('Pedido no encontrado');
    // Fase 5: the path the courier did (kept 30 days), while it is on its way or once delivered.
    const showPath = ['EN_CAMINO', 'ENTREGADO'].includes(order.estado);
    const path = showPath
      ? await db.posicionRepartidor.findMany({
          where: { pedidoId: order.id, usuarioId: order.repartidorId ?? '' },
          orderBy: { createdAt: 'desc' },
          take: 300,
          select: { lat: true, lng: true },
        })
      : [];
    const carrying = ['ASIGNADO', 'EN_CAMINO'].includes(order.estado);
    return {
      // Fase 5: who brings it (first name only) and the code to tell them, only while it is coming.
      repartidor: order.Repartidor ? order.Repartidor.nombre.split(' ')[0] : null,
      codigoEntrega: carrying ? order.codigoEntrega : null,
      recorrido: path.reverse(),
      id: order.id,
      numero: order.numero,
      estado: order.estado,
      total: order.total,
      costoEnvio: order.costoEnvio,
      tipoEntrega: order.tipoEntrega,
      direccionEntrega: order.direccionEntrega,
      indicacionesEntrega: order.indicacionesEntrega,
      // P04-V03: the customer's notes, and what the store asked to change.
      observaciones: order.observaciones,
      motivoModificacion: order.motivoModificacion,
      // The customer's own pin: theirs to see.
      destino:
        order.latEntrega != null && order.lngEntrega != null
          ? { lat: order.latEntrega, lng: order.lngEntrega }
          : null,
      creadoAt: order.createdAt,
      aceptarAntes: order.aceptarAntes,
      listoEstimado: order.listoEstimado,
      aceptadoAt: order.aceptadoAt,
      listoAt: order.listoAt,
      salioAt: order.salioAt,
      entregadoAt: order.entregadoAt,
      reembolsos: order.ReembolsoPedido.map((r) => ({ estado: r.estado, monto: r.monto })),
      items: order.PedidoItem.map((item) => soldAs(item)),
    };
  }

  /** Fase 3 — the store stops taking new orders for 30 minutes, or takes them again (0). */
  async pauseOrders(companyId: string, minutes: 0 | 30, userId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const until = minutes > 0 ? new Date(Date.now() + minutes * 60_000) : null;
    await db.$transaction(async (tx) => {
      await tx.empresa.update({
        where: { id: companyId },
        data: { pedidosPausadosHasta: until },
      });
      await recordAudit(tx, companyId, userId, {
        accion: until ? 'PEDIDOS_PAUSADOS' : 'PEDIDOS_REANUDADOS',
        entidad: 'Empresa',
        entidadId: companyId,
        despues: { pedidosPausadosHasta: until?.toISOString() ?? null },
      });
    });
    return { pausadoHasta: until };
  }

  async list(companyId: string, status?: string) {
    const db = this.prismaFactory.forCompany(companyId);
    return db.pedido.findMany({
      where: status ? { estado: status as never } : {},
      include: {
        Cliente: { select: { nombre: true, email: true, telefono: true } },
        PedidoItem: {
          include: {
            Producto: { select: { nombre: true } },
            Presentacion: { select: { nombre: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async get(id: string, companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const order = await db.pedido.findUnique({
      where: { id },
      include: {
        // Never the customer's store credentials (passwordHash, googleId).
        Cliente: {
          select: {
            id: true,
            nombre: true,
            email: true,
            telefono: true,
            direccion: true,
            esMayorista: true,
          },
        },
        PedidoItem: {
          include: {
            Producto: { select: { nombre: true } },
            Presentacion: { select: { nombre: true } },
          },
        },
        // OR-B4-032: online payments of the order (Mercado Pago), newest first.
        // OR-B4-055: refunds of a paid order the store did not take (kept, with their attempts).
        ReembolsoPedido: {
          select: {
            id: true,
            monto: true,
            motivo: true,
            estado: true,
            intentos: true,
            ultimoError: true,
            realizadoAt: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        Pago: {
          select: { id: true, monto: true, estado: true, medio: true, createdAt: true },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!order) {
      throw new NotFoundException('Pedido no encontrado');
    }
    // Stable, frontend-facing fields (owner decision 2026-11-09), added next to
    // the raw Prisma relations so existing consumers keep working. Amounts and
    // quantities keep the API's Decimal-as-string convention, and `estado` is
    // the real EstadoPedido: clients decide how to display it.
    return {
      ...order,
      cliente: {
        id: order.Cliente.id,
        nombre: order.Cliente.nombre,
        email: order.Cliente.email,
        telefono: order.Cliente.telefono,
      },
      items: order.PedidoItem.map((item) => ({
        productId: item.productoId,
        productName: item.Producto.nombre,
        quantity: item.cantidad,
        price: item.precioUnitario,
        discount: item.descuentoItem,
      })),
    };
  }

  /**
   * #168 and OR-B4-049: moves an order to the next state, with its stock effect.
   * - CONFIRMADO (ORDER_CONFIRM) reserves: each product needs what the order asks for, free of the
   *   other orders' reservations. Nothing physical moves (R8-ORD-002 B1: confirming is not the
   *   stock exit).
   * - The first of EN_CAMINO / ENTREGADO is the stock exit: what the order has not taken out yet
   *   leaves through deductStock (FEFO with a date, FIFO without one), as 'Venta' movements of the
   *   order with their cost.
   * - ENTREGA_FALLIDA brings the goods back to the lots they left from; they stay reserved for the
   *   order until it is sent again, picked up or cancelled.
   * - CANCELADO goes through cancelOrder (the same rules as POST /pedidos/:id/cancel).
   *
   * The transition is claimed with the current state as a predicate inside a SERIALIZABLE
   * transaction: two people moving the same order, or two orders competing for the last units, end
   * with exactly one winner (the other gets a 400 and nothing changes).
   */
  /**
   * Fase 5 (OR-B4-054 #5): a delivery goes out, is delivered or fails only through its courier
   * (`byCourier`): «no code, no delivery», not even from the panel.
   */
  async updateStatus(
    id: string,
    companyId: string,
    dto: UpdateOrderStatusDto,
    userId: string,
    { byCourier = false }: { byCourier?: boolean } = {},
  ) {
    if (dto.estado === 'CANCELADO') {
      return this.cancelOrder(id, companyId, userId);
    }
    if (dto.minutosPreparacion && dto.estado !== 'CONFIRMADO') {
      throw new BadRequestException('El tiempo de preparación se elige al aceptar el pedido.');
    }
    const db = this.prismaFactory.forCompany(companyId);
    try {
      const moved = await db.$transaction(
        async (tx) => {
          const order = await tx.pedido.findUnique({
            where: { id },
            include: {
              PedidoItem: {
                include: {
                  Producto: { select: { nombre: true } },
                  Presentacion: { select: { nombre: true } },
                },
              },
            },
          });
          if (!order) {
            throw new NotFoundException('Pedido no encontrado');
          }
          if (!NEXT_STATES[order.estado].includes(dto.estado)) {
            throw new BadRequestException(
              `El pedido está en estado ${order.estado}, no se puede pasar a ${dto.estado} desde ahí.`,
            );
          }
          if (order.tipoEntrega === 'ENVIO' && COURIER_STEPS.includes(dto.estado) && !byCourier) {
            throw new BadRequestException(
              'Este pedido es un envío: asignale un repartidor. Sale, se entrega con el código del cliente o se marca no entregado desde su pantalla.',
            );
          }
          const claimed = await tx.pedido.updateMany({
            where: { id, estado: order.estado },
            data: {
              estado: dto.estado,
              usuarioId: userId,
              ...(dto.minutosPreparacion
                ? { listoEstimado: new Date(Date.now() + dto.minutosPreparacion * 60_000) }
                : {}),
              ...stepTimes(order, dto.estado, new Date()),
            },
          });
          if (claimed.count !== 1) {
            throw new BadRequestException('El pedido ya fue gestionado por otro usuario.');
          }

          if (dto.estado === 'CONFIRMADO') {
            await this.reserve(tx, companyId, order.id, order.PedidoItem);
          } else if (stockLeaves(order.estado, dto.estado)) {
            await this.takeOut(tx, companyId, order.id, order.PedidoItem, userId);
          } else if (stockReturns(order.estado, dto.estado)) {
            await this.bringBack(tx, companyId, order.id, userId, 'Entrega fallida');
          }
          if (dto.estado === 'ENTREGADO') {
            await this.becomeSale(tx, companyId, order, userId);
          }

          await recordAudit(tx, companyId, userId, {
            accion: 'PEDIDO_ESTADO',
            entidad: 'Pedido',
            entidadId: id,
            antes: { estado: order.estado },
            despues: {
              estado: dto.estado,
              ...(dto.minutosPreparacion ? { minutosPreparacion: dto.minutosPreparacion } : {}),
            },
          });
          return tx.pedido.findUniqueOrThrow({ where: { id }, include: { PedidoItem: true } });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
      this.events?.changed(companyId, moved.id, moved.clienteId ?? null);
      return moved;
    } catch (error) {
      // PostgreSQL SERIALIZABLE can abort the losing concurrent move with SQLSTATE 40001
      // (Prisma P2034): the same order moved twice, or two orders taking the same last units.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new BadRequestException(
          'El pedido ya fue gestionado por otro usuario, o su stock cambió al mismo tiempo. Actualizá y probá de nuevo.',
        );
      }
      throw error;
    }
  }

  /**
   * P2-3: Cancel an order, with an optional reason and audit logging.
   *
   * OR-B4-049 / R8-ORD-002 D1: an order is cancelled before its stock leaves (RECIBIDO,
   * CONFIRMADO, EN_PREPARACION, LISTO, ASIGNADO) or after a failed delivery (ENTREGA_FALLIDA).
   * Cancelling releases the reservation (a CANCELADO order holds nothing) without inventing a
   * movement. Whatever of the order is still out of the business comes back once, at the cost it
   * left with: an order confirmed before stage B3 had its stock deducted when it was confirmed. A
   * failed delivery already brought its goods back, so nothing comes back twice.
   * Once the stock left (EN_CAMINO, ENTREGADO, PARCIALMENTE_ENTREGADO) the answer is 409.
   *
   * - Idempotent: cancelling a CANCELADO order answers 200 with stockReversedItems 0 (owner
   *   decision 2026-11-09), and stock is never reversed twice.
   * - Audit: CANCELAR_ORDEN, with the state, the items and how many lots came back.
   * - Concurrency: SERIALIZABLE; exactly one concurrent cancellation wins, the loser re-reads the
   *   order and answers the idempotent result.
   */
  /**
   * P04-V03 (Owner, 2026-12-10) — before accepting, the store asks the customer to change the order
   * («no hay Fernet, ¿te mando Branca?»). The 3-minute timer stops; the customer has 24 hours to
   * accept it as it is or cancel it (refunded). No stock is reserved yet, so none moves.
   */
  requestChange(id: string, companyId: string, userId: string, motivo: string) {
    return this.moveBeforeAccept(
      id,
      companyId,
      userId,
      'RECIBIDO',
      'REQUIERE_MODIFICACION',
      {
        motivoModificacion: motivo,
        aceptarAntes: new Date(Date.now() + CHANGE_ANSWER_HOURS * 3_600_000),
      },
      motivo,
    );
  }

  /** P04-V03 — the store says no before accepting (the caller queues the refund). */
  reject(id: string, companyId: string, userId: string, motivo?: string) {
    return this.moveBeforeAccept(
      id,
      companyId,
      userId,
      'RECIBIDO',
      'RECHAZADO',
      { aceptarAntes: null },
      motivo,
    );
  }

  /**
   * P04-V03 — the customer accepts the order as the store left it: it is RECIBIDO again and the
   * store has its 3 minutes to accept it. Only their own order (the caller checked it).
   */
  acceptChange(id: string, companyId: string) {
    return this.moveBeforeAccept(id, companyId, null, 'REQUIERE_MODIFICACION', 'RECIBIDO', {
      aceptarAntes: new Date(Date.now() + ACCEPT_MINUTES * 60_000),
    });
  }

  /** One of the P04-V03 moves before the store accepts: claimed atomically and audited. */
  private async moveBeforeAccept(
    id: string,
    companyId: string,
    userId: string | null,
    from: EstadoPedido,
    to: EstadoPedido,
    data: Prisma.PedidoUpdateManyMutationInput,
    motivo?: string,
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    const moved = await db.$transaction(async (tx) => {
      const order = await tx.pedido.findUnique({ where: { id }, select: { estado: true } });
      if (!order) throw new NotFoundException('Pedido no encontrado');
      if (order.estado === to && to === 'RECHAZADO') {
        await this.refunds?.enqueueForOrderInTransaction(
          tx,
          companyId,
          id,
          motivo ?? 'El negocio rechazó el pedido',
        );
        return tx.pedido.findUniqueOrThrow({ where: { id }, include: { PedidoItem: true } });
      }
      if (order.estado !== from) {
        throw new ConflictException(
          from === 'RECIBIDO'
            ? 'Solo se puede pedir un cambio o rechazar un pedido antes de aceptarlo.'
            : 'El pedido ya no está esperando tu respuesta.',
        );
      }
      const claimed = await tx.pedido.updateMany({
        where: { id, estado: from },
        data: { ...data, estado: to, ...(userId ? { usuarioId: userId } : {}) },
      });
      if (claimed.count !== 1)
        throw new ConflictException(
          'El pedido cambió de estado recién. Actualizá y probá de nuevo.',
        );
      await recordAudit(tx, companyId, userId, {
        accion: 'PEDIDO_ESTADO',
        entidad: 'Pedido',
        entidadId: id,
        antes: { estado: from },
        despues: { estado: to, ...(motivo ? { motivo } : {}) },
      });
      if (to === 'RECHAZADO') {
        await this.refunds?.enqueueForOrderInTransaction(
          tx,
          companyId,
          id,
          motivo ?? 'El negocio rechazó el pedido',
        );
      }
      return tx.pedido.findUniqueOrThrow({ where: { id }, include: { PedidoItem: true } });
    });
    this.events?.changed(companyId, moved.id, moved.clienteId ?? null);
    return moved;
  }

  /** `userId` null: cancelled by Wapsell itself (OR-B4-055: not accepted in time, or by the customer). */
  async cancelOrder(
    id: string,
    companyId: string,
    userId: string | null,
    motivo?: string,
  ): Promise<any> {
    const db = this.prismaFactory.forCompany(companyId);

    try {
      const cancelled = await db.$transaction(
        async (tx) => {
          const order = await tx.pedido.findUnique({
            where: { id },
            include: { PedidoItem: true },
          });

          if (!order) {
            throw new NotFoundException('Pedido no encontrado');
          }

          // Idempotency first: an already-cancelled order is a no-op success.
          if (order.estado === 'CANCELADO') {
            await this.refunds?.enqueueForOrderInTransaction(
              tx,
              companyId,
              id,
              motivo || 'El negocio canceló el pedido',
            );
            return {
              ...order,
              stockReversedItems: 0,
            };
          }

          if (!CANCELLABLE_STATES.includes(order.estado)) {
            throw new ConflictException(
              `El pedido está en estado ${order.estado} y no puede ser cancelado: su mercadería ya salió del local. Se cancela antes de que salga, o después de una entrega fallida.`,
            );
          }

          // Atomic state transition: exactly one concurrent cancellation succeeds.
          const transition = await tx.pedido.updateMany({
            where: { id, estado: { not: 'CANCELADO' } },
            data: {
              estado: 'CANCELADO',
              ...(userId ? { usuarioId: userId } : {}),
              updatedAt: new Date(),
            },
          });

          if (transition.count === 0) {
            // Another concurrent request already cancelled it: settled below.
            throw new ConcurrentCancellation();
          }

          const stockReversedItems = await this.bringBack(
            tx,
            companyId,
            id,
            userId,
            `Reversión por cancelación de pedido: ${motivo || 'sin motivo especificado'}`,
          );

          await tx.auditLog.create({
            data: {
              empresaId: companyId,
              usuarioId: userId,
              accion: 'CANCELAR_ORDEN',
              entidadAfectada: 'Pedido',
              entidadId: id,
              motivo: motivo || undefined,
              valoresAnteriores: { estado: order.estado },
              valoresPosteriores: {
                estado: 'CANCELADO',
                stockReversedItems,
                itemsCount: order.PedidoItem.length,
              },
            },
          });

          await this.refunds?.enqueueForOrderInTransaction(
            tx,
            companyId,
            id,
            motivo || 'El negocio canceló el pedido',
          );

          const cancelledOrder = await tx.pedido.findUniqueOrThrow({
            where: { id },
            include: { PedidoItem: true },
          });

          return {
            ...cancelledOrder,
            stockReversedItems,
          };
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        },
      );
      // Fase 3: off the live board, at once (and Fase 4: off the customer's tracking).
      this.events?.changed(companyId, id, cancelled.clienteId ?? null);
      return cancelled;
    } catch (error) {
      // PostgreSQL SERIALIZABLE can abort the losing concurrent cancellation
      // with SQLSTATE 40001 (Prisma P2034) before updateMany returns count=0.
      // This is an expected state conflict, not an internal server error.
      const lostRace =
        error instanceof ConcurrentCancellation ||
        (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034');
      if (lostRace) {
        // The winner reversed the stock; answer the same idempotent result a
        // repeated cancel gets, instead of an error.
        const current = await db.pedido.findUnique({
          where: { id },
          include: { PedidoItem: true },
        });
        if (current?.estado === 'CANCELADO') {
          return { ...current, stockReversedItems: 0 };
        }
        throw new ConflictException('El pedido cambió de estado mientras se cancelaba.');
      }
      throw error;
    }
  }

  /** OR-B4-049: confirming reserves; every product needs what the order asks for, free of others. */
  private async reserve(
    tx: CompanyScopedTx,
    companyId: string,
    orderId: string,
    items: OrderItem[],
  ) {
    const wanted = wantedOf(items);
    const productIds = [...wanted.keys()];
    const lots = await tx.lote.findMany({
      where: { businessId: companyId, productoId: { in: productIds } },
      select: { productoId: true, cantidad: true },
    });
    const stock = new Map<string, number>();
    for (const lot of lots) {
      stock.set(lot.productoId, (stock.get(lot.productoId) ?? 0) + Number(lot.cantidad));
    }
    const reserved = await reservedByProduct(tx, productIds, orderId);
    for (const [productId, want] of wanted) {
      const available = round4((stock.get(productId) ?? 0) - (reserved.get(productId) ?? 0));
      if (available < want.cantidad) {
        throw new BadRequestException(
          `Stock insuficiente para «${want.nombre}»: disponible ${Math.max(0, available)}, pedido ${want.cantidad}.`,
        );
      }
    }
  }

  /**
   * OR-B4-056 (amends OR-B2-013): a delivered order becomes a Sale, in the same transaction as the
   * delivery. The Sale copies the order's lines and prices, carries the delivery fee apart from the
   * products (it is the courier's) and takes the order's approved payments, so it is born paid.
   * It moves no stock: the order already took its goods out (OR-B4-049). One Sale per order.
   */
  private async becomeSale(
    tx: CompanyScopedTx,
    companyId: string,
    order: Prisma.PedidoGetPayload<{ include: { PedidoItem: true } }>,
    userId: string,
  ) {
    const already = await tx.venta.findFirst({
      where: { empresaId: companyId, pedidoId: order.id },
    });
    if (already) return already;
    const last = await tx.venta.findFirst({
      where: { empresaId: companyId, numero: { not: null } },
      orderBy: { numero: 'desc' },
      select: { numero: true },
    });
    const numero = (last?.numero ?? 0) + 1;
    const sale = await tx.venta.create({
      data: {
        empresaId: companyId,
        usuarioId: userId,
        clienteId: order.clienteId,
        pedidoId: order.id,
        canal: 'online',
        total: order.total,
        descuento: order.descuento,
        costoEnvio: order.costoEnvio,
        numero,
        estado: 'CONFIRMADA',
        VentaItem: {
          create: order.PedidoItem.map((item) => ({
            productoId: item.productoId,
            // F1c: the sale keeps the presentation and factor the order froze.
            presentacionId: item.presentacionId,
            factor: item.factor,
            cantidad: item.cantidad,
            precioUnitario: item.precioUnitario,
            descuentoItem: item.descuentoItem,
            descuentoFidelizacionPorcentaje: item.descuentoFidelizacionPorcentaje,
            reglaFidelizacionId: item.reglaFidelizacionId,
            ofertaId: item.ofertaId,
            origenPrecio: item.origenPrecio,
          })),
        },
      },
    });
    await tx.pago.updateMany({
      where: { empresaId: companyId, pedidoId: order.id, estado: 'APROBADO', ventaId: null },
      data: { ventaId: sale.id },
    });
    await tx.auditLog.create({
      data: {
        empresaId: companyId,
        usuarioId: userId,
        accion: 'CREATE',
        entidadAfectada: 'Venta',
        entidadId: sale.id,
        valoresPosteriores: {
          numero,
          total: order.total.toString(),
          costoEnvio: order.costoEnvio.toString(),
          canal: 'online',
          pedido: order.numero,
          items: order.PedidoItem.length,
        },
        ventaId: sale.id,
      },
    });
    return sale;
  }

  /** OR-B4-049: the stock exit. What the order has not taken out yet leaves FEFO/FIFO, with its cost. */
  private async takeOut(
    tx: CompanyScopedTx,
    companyId: string,
    orderId: string,
    items: OrderItem[],
    userId: string,
  ) {
    const out = await this.outOf(tx, companyId, orderId);
    for (const [productId, want] of wantedOf(items)) {
      const pending = round4(want.cantidad - (out.get(productId) ?? 0));
      if (pending > 0) {
        await this.inventoryService.deductStock(
          tx,
          companyId,
          productId,
          pending,
          'Venta',
          orderId,
          userId,
        );
      }
    }
  }

  /** What of the order is out of the business, per product: its exits minus what came back. */
  private async outOf(tx: CompanyScopedTx, companyId: string, orderId: string) {
    const movements = await tx.movimientoStock.findMany({
      where: { businessId: companyId, referenciaId: orderId },
      select: { productoId: true, tipoMovimiento: true, cantidad: true },
    });
    const out = new Map<string, number>();
    for (const m of movements) {
      const sign = m.tipoMovimiento === 'Salida' ? 1 : -1;
      out.set(m.productoId, round4((out.get(m.productoId) ?? 0) + sign * Number(m.cantidad)));
    }
    return out;
  }

  /**
   * What of the order is out of the business comes back to the lots it left from, at the cost it
   * left with (ADR-DAT-009). Returns how many lots got something back.
   */
  private async bringBack(
    tx: CompanyScopedTx,
    companyId: string,
    orderId: string,
    userId: string | null,
    reason: string,
  ) {
    const movements = await tx.movimientoStock.findMany({
      where: { businessId: companyId, referenciaId: orderId },
      orderBy: { createdAt: 'asc' },
      select: {
        productoId: true,
        loteId: true,
        tipoMovimiento: true,
        cantidad: true,
        costoUnitario: true,
      },
    });
    const byLot = new Map<
      string,
      { productoId: string; net: number; costo: Prisma.Decimal | null }
    >();
    for (const m of movements) {
      if (!m.loteId) continue;
      const entry = byLot.get(m.loteId) ?? { productoId: m.productoId, net: 0, costo: null };
      if (m.tipoMovimiento === 'Salida') {
        entry.net = round4(entry.net + Number(m.cantidad));
        entry.costo = entry.costo ?? m.costoUnitario;
      } else {
        entry.net = round4(entry.net - Number(m.cantidad));
      }
      byLot.set(m.loteId, entry);
    }

    let lots = 0;
    for (const [loteId, entry] of byLot) {
      if (entry.net <= 0) continue;
      await tx.movimientoStock.create({
        data: {
          businessId: companyId,
          productoId: entry.productoId,
          loteId,
          tipoMovimiento: 'Entrada',
          cantidad: entry.net,
          motivo: reason,
          referenciaId: orderId,
          usuarioId: userId,
          loteVencidoAlMomento: false,
          costoUnitario: entry.costo,
        },
      });
      const added = await tx.lote.updateMany({
        where: { id: loteId, businessId: companyId },
        data: { cantidad: { increment: entry.net } },
      });
      if (added.count !== 1) {
        throw new BadRequestException(`Lote ${loteId} no encontrado al devolver el stock.`);
      }
      lots += 1;
    }
    return lots;
  }
}

// Internal signal: a concurrent request cancelled the order first.
class ConcurrentCancellation extends Error {}
