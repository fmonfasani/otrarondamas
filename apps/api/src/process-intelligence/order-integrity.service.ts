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

const OUT: readonly EstadoPedido[] = ['EN_CAMINO', 'ENTREGADO'];
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

@Injectable()
export class OrderIntegrityService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async check(companyId: string): Promise<Violation[]> {
    const db = this.prismaFactory.forCompany(companyId);
    const violations: Violation[] = [];

    const orders = await db.pedido.findMany({
      where: { empresaId: companyId },
      select: {
        id: true,
        estado: true,
        Venta: { select: { id: true } },
        PedidoItem: { select: { productoId: true, cantidad: true } },
      },
    });

    // INV-1
    for (const order of orders) {
      const hasSale = Boolean(order.Venta);
      if (order.estado === 'ENTREGADO' && !hasSale)
        violations.push({ invariant: 'INV-1', id: order.id, detail: 'entregado sin venta' });
      if (order.estado !== 'ENTREGADO' && hasSale)
        violations.push({
          invariant: 'INV-1',
          id: order.id,
          detail: `venta con pedido en ${order.estado}`,
        });
    }

    // INV-3
    const movements = await db.movimientoStock.findMany({
      where: { empresaId: companyId, referenciaId: { in: orders.map((o) => o.id) } },
      select: { referenciaId: true, productoId: true, tipoMovimiento: true, cantidad: true },
    });
    const out = new Map<string, Map<string, number>>();
    for (const m of movements) {
      const ref = m.referenciaId;
      if (!ref) continue;
      const perProduct = out.get(ref) ?? new Map<string, number>();
      const sign = m.tipoMovimiento === 'Salida' ? 1 : -1;
      perProduct.set(
        m.productoId,
        round4((perProduct.get(m.productoId) ?? 0) + sign * Number(m.cantidad)),
      );
      out.set(ref, perProduct);
    }
    for (const order of orders) {
      const expected = new Map<string, number>();
      if (OUT.includes(order.estado)) {
        for (const item of order.PedidoItem)
          expected.set(
            item.productoId,
            round4((expected.get(item.productoId) ?? 0) + Number(item.cantidad)),
          );
      }
      const actual = out.get(order.id) ?? new Map<string, number>();
      for (const productoId of new Set([...expected.keys(), ...actual.keys()])) {
        const want = expected.get(productoId) ?? 0;
        const got = actual.get(productoId) ?? 0;
        if (want !== got)
          violations.push({
            invariant: 'INV-3',
            id: order.id,
            detail: `${order.estado}: producto ${productoId} afuera ${got}, esperado ${want}`,
          });
      }
    }

    // INV-7
    const cash = await db.movimientoCaja.findMany({
      where: { empresaId: companyId, referenciaId: { not: null } },
      select: { id: true, referenciaId: true },
    });
    const referenced = cash.flatMap((c) =>
      c.referenciaId ? [{ id: c.id, ref: c.referenciaId }] : [],
    );
    if (referenced.length) {
      const refs = [...new Set(referenced.map((c) => c.ref))];
      const [sales, payments] = await Promise.all([
        db.venta.findMany({
          where: { empresaId: companyId, id: { in: refs } },
          select: { id: true },
        }),
        db.pago.findMany({
          where: { empresaId: companyId, id: { in: refs } },
          select: { id: true },
        }),
      ]);
      const known = new Set([...sales, ...payments].map((r) => r.id));
      for (const c of referenced)
        if (!known.has(c.ref))
          violations.push({
            invariant: 'INV-7',
            id: c.id,
            detail: `referencia ${c.ref} no es una venta ni un pago del negocio`,
          });
    }

    return violations;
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
