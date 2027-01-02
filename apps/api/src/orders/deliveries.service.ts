import { soldAs } from '../catalog/presentations';
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomInt, timingSafeEqual } from 'node:crypto';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { WITH_STORED_ROLE, storedRoleAllows } from '../authorization/canonical-permissions';
import { recordAudit } from '../auditoria/audit-catalog';
import { lockOpenRegisterForCash } from '../cash-register/cash-lock';
import { locationOf } from '../negocio/ubicacion';
import { OrderNoticeService } from '../customer-notices/order-notice.service';
import { OrderEventsService } from './order-events.service';
import { OrdersService } from './orders.service';
import { StreetRoutesService } from './street-routes.service';
import { ASSIGNABLE_STATES } from './order-states';

/** After this many wrong codes the delivery locks: no code, no delivery (OR-B4-054 #5). */
export const CODE_ATTEMPTS = 5;
/** A courier's position is kept at most this often while carrying an order. */
const POSITION_EVERY_MS = 5_000;
/** The live map draws at most this many deliveries. */
const ON_THE_WAY_LIMIT = 50;
/** Orders a courier may be given: ready, already given (to change who), or back after a failure. */
/** The courier's own deliveries still to do. */
const CARRYING = ['ASIGNADO', 'EN_CAMINO'] as const;

const newCode = () => String(randomInt(0, 10_000)).padStart(4, '0');

const sameCode = (given: string, kept: string) => {
  const a = Buffer.from(given.padEnd(8));
  const b = Buffer.from(kept.padEnd(8));
  return a.length === b.length && timingSafeEqual(a, b);
};

/** The fee is earned once the courier went out: delivered, or cancelled after a failed delivery. */
const EARNED: Prisma.PedidoWhereInput = {
  repartidorId: { not: null },
  pagoRepartidorId: null,
  salioAt: { not: null },
  costoEnvio: { gt: 0 },
  estado: { in: ['ENTREGADO', 'CANCELADO'] },
};

/**
 * Fase 5 (OR-B4-054) — couriers. The store gives a ready delivery to a team member; they go out,
 * share where they are, and deliver it only with the code the customer tells them (5 tries). The
 * delivery fee is 100 % theirs: the store pays it and marks it paid. Every query is scoped to one
 * Business (CompanyScopedPrismaService); a courier only ever reaches the orders given to them.
 */
@Injectable()
export class DeliveriesService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly orders: OrdersService,
    @Optional() private readonly events?: OrderEventsService,
    @Optional() private readonly notices?: OrderNoticeService,
    @Optional() private readonly routes?: StreetRoutesService,
  ) {}

  /** The team members who can carry an order, couriers first, and who is out now. */
  async couriers(companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const [people, busy] = await Promise.all([
      db.usuario.findMany({
        where: { activo: true, estadoLegajo: 'APROBADO' },
        select: { id: true, nombre: true, rol: true, ...WITH_STORED_ROLE },
        orderBy: { nombre: 'asc' },
      }),
      db.pedido.findMany({
        where: { estado: { in: [...CARRYING] }, repartidorId: { not: null } },
        select: { repartidorId: true },
      }),
    ]);
    const carrying = new Map<string, number>();
    for (const row of busy) {
      if (row.repartidorId)
        carrying.set(row.repartidorId, (carrying.get(row.repartidorId) ?? 0) + 1);
    }
    return people
      .filter((person) => storedRoleAllows(person, 'DELIVERIES_OWN'))
      .map(({ id, nombre, rol }) => ({ id, nombre, rol, llevando: carrying.get(id) ?? 0 }))
      .sort((a, b) => Number(b.rol === 'REPARTIDOR') - Number(a.rol === 'REPARTIDOR'));
  }

  /** The store gives a delivery to a team member; the customer's code is made the first time. */
  async assign(companyId: string, orderId: string, courierId: string, actorId: string) {
    const order = await this.prismaFactory.forCompany(companyId).$transaction(async (tx) => {
      const current = await tx.pedido.findUnique({ where: { id: orderId } });
      if (!current) throw new NotFoundException('Pedido no encontrado');
      if (current.tipoEntrega !== 'ENVIO') {
        throw new BadRequestException('Este pedido se retira en el local: no lleva repartidor.');
      }
      if (!ASSIGNABLE_STATES.includes(current.estado)) {
        throw new ConflictException('Se asigna cuando el pedido está listo para salir.');
      }
      const courier = await tx.usuario.findFirst({
        where: {
          id: courierId,
          activo: true,
          estadoLegajo: 'APROBADO',
        },
        select: { id: true, nombre: true, ...WITH_STORED_ROLE },
      });
      if (!courier || !storedRoleAllows(courier, 'DELIVERIES_OWN'))
        throw new BadRequestException('Esa persona no puede llevar pedidos de este negocio.');
      const claimed = await tx.pedido.updateMany({
        where: { id: orderId, estado: current.estado },
        data: {
          estado: 'ASIGNADO',
          repartidorId: courier.id,
          codigoEntrega: current.codigoEntrega ?? newCode(),
          intentosCodigo: 0,
        },
      });
      if (claimed.count !== 1)
        throw new ConflictException('El pedido cambió mientras lo asignabas.');
      await recordAudit(tx, companyId, actorId, {
        accion: 'PEDIDO_ASIGNADO',
        entidad: 'Pedido',
        entidadId: orderId,
        antes: { estado: current.estado, repartidorId: current.repartidorId },
        despues: { estado: 'ASIGNADO', repartidorId: courier.id },
      });
      return tx.pedido.findUniqueOrThrow({ where: { id: orderId }, include: { PedidoItem: true } });
    });
    this.events?.changed(companyId, order.id, order.clienteId);
    return { id: order.id, estado: order.estado, repartidorId: order.repartidorId };
  }

  /** What the courier needs for the orders given to them, and what the store owes them. */
  async mine(companyId: string, courierId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const [orders, owed, business] = await Promise.all([
      db.pedido.findMany({
        where: { repartidorId: courierId, estado: { in: [...CARRYING] } },
        orderBy: { createdAt: 'asc' },
        include: {
          Cliente: { select: { nombre: true, telefono: true } },
          PedidoItem: {
            include: {
              Producto: { select: { nombre: true } },
              Presentacion: { select: { nombre: true } },
            },
          },
        },
      }),
      db.pedido.findMany({
        where: { ...EARNED, repartidorId: courierId },
        select: { costoEnvio: true },
      }),
      db.empresa.findUnique({ where: { id: companyId }, select: { nombre: true } }),
    ]);
    const going = orders.find((order) => order.estado === 'EN_CAMINO');
    const seen = going
      ? await db.posicionRepartidor.findFirst({
          where: { pedidoId: going.id, usuarioId: courierId },
          orderBy: { createdAt: 'desc' },
          select: { lat: true, lng: true },
        })
      : null;
    const route = going ? await this.routeLeft(going, seen) : null;
    return {
      negocio: business?.nombre ?? '',
      aCobrar: {
        envios: owed.length,
        monto: owed
          .reduce((sum, order) => sum.add(order.costoEnvio), new Prisma.Decimal(0))
          .toFixed(2),
      },
      entregas: orders.map((order) => ({
        id: order.id,
        numero: order.numero,
        estado: order.estado,
        // The customer's name while the courier carries it; SSD-FUL-001 D-FUL-06 A: the phone
        // only once they are on the way (EN_CAMINO), not while the order waits to leave.
        cliente: order.Cliente?.nombre ?? null,
        telefono: order.estado === 'EN_CAMINO' ? (order.Cliente?.telefono ?? null) : null,
        direccion: order.direccionEntrega,
        indicaciones: order.indicacionesEntrega,
        destino:
          order.latEntrega != null && order.lngEntrega != null
            ? { lat: order.latEntrega, lng: order.lngEntrega }
            : null,
        trayecto: order.id === going?.id ? route : null,
        costoEnvio: order.costoEnvio,
        intentosRestantes: Math.max(0, CODE_ATTEMPTS - order.intentosCodigo),
        items: order.PedidoItem.map((item) => soldAs(item)),
      })),
    };
  }

  /**
   * SSD-FUL-001 FUL-V05 — the store's live map: every delivery on its way, where its courier was
   * last seen and when. Never the delivery code, nor the customer's phone.
   */
  async onTheWay(companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const [business, orders] = await Promise.all([
      db.empresa.findUnique({
        where: { id: companyId },
        select: { nombre: true, configuracion: true },
      }),
      db.pedido.findMany({
        where: { tipoEntrega: 'ENVIO', estado: 'EN_CAMINO' },
        orderBy: { salioAt: 'asc' },
        take: ON_THE_WAY_LIMIT,
        select: {
          id: true,
          numero: true,
          direccionEntrega: true,
          latEntrega: true,
          lngEntrega: true,
          salioAt: true,
          repartidorId: true,
          Repartidor: { select: { nombre: true } },
        },
      }),
    ]);
    const last = await Promise.all(
      orders.map((order) =>
        db.posicionRepartidor.findFirst({
          where: { pedidoId: order.id, usuarioId: order.repartidorId ?? '' },
          orderBy: { createdAt: 'desc' },
          select: { lat: true, lng: true, createdAt: true },
        }),
      ),
    );
    const routes = await Promise.all(orders.map((order, i) => this.routeLeft(order, last[i])));
    const place = locationOf(business?.configuracion ?? null);
    return {
      local: place ? { nombre: business?.nombre ?? '', lat: place.lat, lng: place.lng } : null,
      entregas: orders.map((order, index) => {
        const seen = last[index];
        return {
          id: order.id,
          numero: order.numero,
          repartidor: order.Repartidor?.nombre ?? null,
          direccion: order.direccionEntrega,
          salioAt: order.salioAt,
          destino:
            order.latEntrega != null && order.lngEntrega != null
              ? { lat: order.latEntrega, lng: order.lngEntrega }
              : null,
          posicion: seen ? { lat: seen.lat, lng: seen.lng, at: seen.createdAt } : null,
          trayecto: routes[index],
        };
      }),
    };
  }

  /** D-FUL-07 B: the likely way left along the streets, or null (the screens draw a straight line). */
  private async routeLeft(
    order: { id: string; latEntrega: number | null; lngEntrega: number | null },
    seen: { lat: number; lng: number } | null,
  ) {
    if (!this.routes || !seen || order.latEntrega == null || order.lngEntrega == null) return null;
    return this.routes.left(
      order.id,
      { lat: seen.lat, lng: seen.lng },
      { lat: order.latEntrega, lng: order.lngEntrega },
    );
  }

  /** One of the courier's own orders, in one of the expected states; 404 for anyone else's. */
  private async own(
    companyId: string,
    courierId: string,
    orderId: string,
    states: readonly string[],
  ) {
    const order = await this.prismaFactory
      .forCompany(companyId)
      .pedido.findFirst({ where: { id: orderId, repartidorId: courierId } });
    if (!order) throw new NotFoundException('Esa entrega no es tuya');
    if (!states.includes(order.estado)) {
      throw new ConflictException('La entrega ya no está en ese paso. Actualizá la pantalla.');
    }
    return order;
  }

  /** «Retiré el pedido, salgo»: the order is on its way (its stock leaves the business). */
  async depart(companyId: string, courierId: string, orderId: string) {
    await this.own(companyId, courierId, orderId, ['ASIGNADO']);
    const order = await this.orders.updateStatus(
      orderId,
      companyId,
      { estado: 'EN_CAMINO' },
      courierId,
      {
        byCourier: true,
      },
    );
    await this.notices?.status(companyId, order, 'EN_CAMINO');
    return { id: order.id, estado: order.estado };
  }

  /** Where the courier is now; the customer's screen draws the path. */
  async position(companyId: string, courierId: string, orderId: string, lat: number, lng: number) {
    const order = await this.own(companyId, courierId, orderId, ['EN_CAMINO']);
    const db = this.prismaFactory.forCompany(companyId);
    const last = await db.posicionRepartidor.findFirst({
      where: { pedidoId: orderId, usuarioId: courierId },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    if (last && Date.now() - last.createdAt.getTime() < POSITION_EVERY_MS)
      return { guardada: false };
    await db.posicionRepartidor.create({
      data: { businessId: companyId, pedidoId: orderId, usuarioId: courierId, lat, lng },
    });
    // Only the customer follows the path; the team's board does not reload for it.
    this.events?.changed(companyId, orderId, order.clienteId, false, false);
    return { guardada: true };
  }

  /** «Confirmar entrega» with the customer's code. No code, no delivery; 5 wrong tries lock it. */
  async deliver(companyId: string, courierId: string, orderId: string, code: string) {
    const order = await this.own(companyId, courierId, orderId, ['EN_CAMINO']);
    if (!order.codigoEntrega)
      throw new ConflictException('Este pedido no tiene código de entrega.');
    if (order.intentosCodigo >= CODE_ATTEMPTS) {
      throw new HttpException(
        'Se agotaron los intentos. Pedile al cliente que mire el código en su seguimiento, o marcá que no se pudo entregar.',
        HttpStatus.LOCKED,
      );
    }
    if (!sameCode(code.trim(), order.codigoEntrega)) {
      const db = this.prismaFactory.forCompany(companyId);
      // Atomically claim one of the remaining attempts. A read-then-increment
      // allows concurrent requests to exceed the configured limit.
      const updated = await db.pedido.updateMany({
        where: {
          id: orderId,
          estado: 'EN_CAMINO',
          codigoEntrega: order.codigoEntrega,
          intentosCodigo: { lt: CODE_ATTEMPTS },
        },
        data: { intentosCodigo: { increment: 1 } },
      });

      if (updated.count !== 1) {
        const current = await db.pedido.findUnique({
          where: { id: orderId },
          select: { estado: true, intentosCodigo: true },
        });
        if (!current || current.estado !== 'EN_CAMINO') {
          throw new ConflictException('La entrega ya no está en camino.');
        }
        if (current.intentosCodigo >= CODE_ATTEMPTS) {
          throw new HttpException(
            'Se agotaron los intentos. Pedile al cliente que mire el código en su seguimiento, o marcá que no se pudo entregar.',
            HttpStatus.LOCKED,
          );
        }
        throw new ConflictException('El código cambió mientras lo validabas. Intentá nuevamente.');
      }

      const latest = await db.pedido.findUnique({
        where: { id: orderId },
        select: { intentosCodigo: true },
      });
      const left = Math.max(0, CODE_ATTEMPTS - (latest?.intentosCodigo ?? CODE_ATTEMPTS));
      throw new BadRequestException(
        left > 0
          ? `El código no coincide. Te quedan ${left} intentos.`
          : 'El código no coincide y se agotaron los intentos.',
      );
    }
    const delivered = await this.orders.updateStatus(
      orderId,
      companyId,
      { estado: 'ENTREGADO' },
      courierId,
      {
        byCourier: true,
      },
    );
    await this.notices?.status(companyId, delivered, 'ENTREGADO');
    return { id: delivered.id, estado: delivered.estado };
  }

  /** «No se pudo entregar»: the goods come back; the store sends it again or cancels it. */
  async failed(companyId: string, courierId: string, orderId: string, motivo: string) {
    await this.own(companyId, courierId, orderId, ['EN_CAMINO']);
    const order = await this.orders.updateStatus(
      orderId,
      companyId,
      { estado: 'ENTREGA_FALLIDA' },
      courierId,
      {
        byCourier: true,
      },
    );
    await recordAudit(this.prismaFactory.forCompany(companyId), companyId, courierId, {
      accion: 'ENTREGA_NO_REALIZADA',
      entidad: 'Pedido',
      entidadId: orderId,
      despues: { motivo },
    });
    await this.notices?.status(companyId, order, 'ENTREGA_FALLIDA');
    return { id: order.id, estado: order.estado };
  }

  /** «A pagar a cada repartidor»: the fees earned and not yet paid, per courier. */
  async owed(companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const earned = await db.pedido.findMany({
      where: EARNED,
      select: { repartidorId: true, costoEnvio: true, Repartidor: { select: { nombre: true } } },
    });
    const perCourier = new Map<string, { nombre: string; envios: number; monto: Prisma.Decimal }>();
    for (const order of earned) {
      if (!order.repartidorId) continue;
      const row = perCourier.get(order.repartidorId) ?? {
        nombre: order.Repartidor?.nombre ?? '',
        envios: 0,
        monto: new Prisma.Decimal(0),
      };
      row.envios += 1;
      row.monto = row.monto.add(order.costoEnvio);
      perCourier.set(order.repartidorId, row);
    }
    return [...perCourier].map(([repartidorId, row]) => ({
      repartidorId,
      nombre: row.nombre,
      envios: row.envios,
      monto: row.monto.toFixed(2),
    }));
  }

  /**
   * The store paid a courier everything owed to them now; kept, and those fees are settled.
   * D-FUL-04 A: paid in cash with a shift open, the money leaves the register in the same
   * transaction (a 'PagoRepartidor' movement that points at the payment). Without an open shift, or
   * with the cash already counted, only the payment is kept; `deCaja` in the answer says which.
   */
  async pay(companyId: string, courierId: string, actorId: string, cash = true) {
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(
      async (tx) => {
        // The register first, as every cash write (cash-lock.ts): the count never misses it.
        const register = cash ? await lockOpenRegisterForCash(tx, companyId) : null;
        const due = await tx.pedido.findMany({
          where: { ...EARNED, repartidorId: courierId },
          select: { id: true, costoEnvio: true },
        });
        if (due.length === 0) throw new ConflictException('No hay envíos para pagarle.');
        const total = due.reduce((sum, order) => sum.add(order.costoEnvio), new Prisma.Decimal(0));
        const payout = await tx.pagoRepartidor.create({
          data: {
            businessId: companyId,
            repartidorId: courierId,
            monto: total,
            envios: due.length,
          },
        });
        const settled = await tx.pedido.updateMany({
          where: { id: { in: due.map((order) => order.id) }, pagoRepartidorId: null },
          data: { pagoRepartidorId: payout.id },
        });
        if (settled.count !== due.length)
          throw new ConflictException('Otro pago se hizo al mismo tiempo. Actualizá.');
        if (register) {
          const courier = await tx.usuario.findUnique({
            where: { id: courierId },
            select: { nombre: true },
          });
          const deliveries = due.length === 1 ? '1 envío' : `${due.length} envíos`;
          await tx.movimientoCaja.create({
            data: {
              businessId: companyId,
              cajaId: register.cajaId,
              aperturaCajaId: register.aperturaCajaId,
              usuarioId: actorId,
              tipo: 'PagoRepartidor',
              monto: total,
              descripcion: `Pago a ${courier?.nombre ?? 'repartidor'}, ${deliveries}`.slice(0, 200),
              referenciaId: payout.id,
            },
          });
        }
        const deCaja = register !== null;
        await recordAudit(tx, companyId, actorId, {
          accion: 'REPARTIDOR_PAGADO',
          entidad: 'PagoRepartidor',
          entidadId: payout.id,
          despues: { repartidorId: courierId, envios: due.length, monto: total.toFixed(2), deCaja },
        });
        return { id: payout.id, envios: due.length, monto: total.toFixed(2), deCaja };
      },
      // The lock and the conditional update decide who pays; under Serializable, a sale collected at
      // the same moment would make this payment fail.
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
  }
}
