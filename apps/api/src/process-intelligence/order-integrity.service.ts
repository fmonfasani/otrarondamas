import { Injectable } from '@nestjs/common';
import { EstadoPedido } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { AuditRow, buildOrderEventLog, OrderEvent } from './order-event-log';

/**
 * Process Platform, phase 0 addendum 2 (A2.2): the invariants of the Order to Cash process,
 * checked read-only over one Business (RLS-scoped client). Nothing here writes.
 *
 * - INV-1: an ENTREGADO order has exactly one sale; no other order has one.
 * - INV-3: the stock an order has out of the business (its exits minus what came back) is its
 *   items once the goods left (EN_CAMINO, ENTREGADO), and zero in every other state.
 * - INV-7: every cash movement that names a reference names a sale or a payment of this Business.
 */
export interface Violation {
  invariant: 'INV-1' | 'INV-3' | 'INV-7';
  id: string;
  detail: string;
}

const OUT: ReadonlySet<EstadoPedido> = new Set<EstadoPedido>(['EN_CAMINO', 'ENTREGADO']);
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

type Db = ReturnType<CompanyScopedPrismaService['forCompany']>;
interface OrderFacts {
  id: string;
  estado: EstadoPedido;
  Venta: { id: string } | null;
  PedidoItem: { productoId: string; cantidad: unknown }[];
}
type PerProduct = Map<string, number>;

const add = (map: PerProduct, productoId: string, amount: number) =>
  map.set(productoId, round4((map.get(productoId) ?? 0) + amount));

@Injectable()
export class OrderIntegrityService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async check(companyId: string): Promise<Violation[]> {
    const db = this.prismaFactory.forCompany(companyId);
    const orders: OrderFacts[] = await db.pedido.findMany({
      where: { empresaId: companyId },
      select: {
        id: true,
        estado: true,
        Venta: { select: { id: true } },
        PedidoItem: { select: { productoId: true, cantidad: true } },
      },
    });
    return [
      ...this.saleOfDelivered(orders),
      ...(await this.stockOut(db, companyId, orders)),
      ...(await this.cashReferences(db, companyId)),
    ];
  }

  /** INV-1: delivered ⇔ one sale. */
  private saleOfDelivered(orders: OrderFacts[]): Violation[] {
    const violations: Violation[] = [];
    for (const order of orders) {
      const delivered = order.estado === 'ENTREGADO';
      if (delivered === Boolean(order.Venta)) continue;
      violations.push({
        invariant: 'INV-1',
        id: order.id,
        detail: delivered ? 'entregado sin venta' : `venta con pedido en ${order.estado}`,
      });
    }
    return violations;
  }

  /** INV-3: what is out of the business per product matches the order's state. */
  private async stockOut(db: Db, companyId: string, orders: OrderFacts[]): Promise<Violation[]> {
    const movements = await db.movimientoStock.findMany({
      where: { empresaId: companyId, referenciaId: { in: orders.map((o) => o.id) } },
      select: { referenciaId: true, productoId: true, tipoMovimiento: true, cantidad: true },
    });
    const out = new Map<string, PerProduct>();
    for (const m of movements) {
      if (!m.referenciaId) continue;
      const perProduct = out.get(m.referenciaId) ?? new Map<string, number>();
      add(perProduct, m.productoId, (m.tipoMovimiento === 'Salida' ? 1 : -1) * Number(m.cantidad));
      out.set(m.referenciaId, perProduct);
    }
    return orders.flatMap((order) => this.stockMismatches(order, out.get(order.id) ?? new Map()));
  }

  private stockMismatches(order: OrderFacts, actual: PerProduct): Violation[] {
    const expected: PerProduct = new Map();
    if (OUT.has(order.estado))
      for (const item of order.PedidoItem) add(expected, item.productoId, Number(item.cantidad));
    const products = new Set([...expected.keys(), ...actual.keys()]);
    return [...products]
      .filter((p) => (expected.get(p) ?? 0) !== (actual.get(p) ?? 0))
      .map((p) => ({
        invariant: 'INV-3' as const,
        id: order.id,
        detail: `${order.estado}: producto ${p} afuera ${actual.get(p) ?? 0}, esperado ${expected.get(p) ?? 0}`,
      }));
  }

  /** INV-7: cash movement references name a sale or a payment of this Business. */
  private async cashReferences(db: Db, companyId: string): Promise<Violation[]> {
    const cash = await db.movimientoCaja.findMany({
      where: { empresaId: companyId, referenciaId: { not: null } },
      select: { id: true, referenciaId: true },
    });
    const referenced = cash.flatMap((c) =>
      c.referenciaId ? [{ id: c.id, ref: c.referenciaId }] : [],
    );
    if (!referenced.length) return [];
    const refs = [...new Set(referenced.map((c) => c.ref))];
    const [sales, payments] = await Promise.all([
      db.venta.findMany({
        where: { empresaId: companyId, id: { in: refs } },
        select: { id: true },
      }),
      db.pago.findMany({ where: { empresaId: companyId, id: { in: refs } }, select: { id: true } }),
    ]);
    const known = new Set([...sales, ...payments].map((r) => r.id));
    return referenced
      .filter((c) => !known.has(c.ref))
      .map((c) => ({
        invariant: 'INV-7' as const,
        id: c.id,
        detail: `referencia ${c.ref} no es una venta ni un pago del negocio`,
      }));
  }

  /** The Order to Cash event log of this Business (A2.3), read-only. */
  async eventLog(companyId: string): Promise<OrderEvent[]> {
    const db = this.prismaFactory.forCompany(companyId);
    const orders = await db.pedido.findMany({
      where: { empresaId: companyId },
      select: { id: true, createdAt: true },
    });
    const audit: AuditRow[] = await db.auditLog.findMany({
      where: { empresaId: companyId, entidadAfectada: 'Pedido' },
      select: {
        entidadId: true,
        accion: true,
        usuarioId: true,
        createdAt: true,
        motivo: true,
        valoresAnteriores: true,
        valoresPosteriores: true,
      },
    });
    return buildOrderEventLog(orders, audit);
  }
}
