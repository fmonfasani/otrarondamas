import { EstadoPedido, type EstadoTransferenciaStock } from '@prisma/client';
import { checkoutsOf, ordersOf, transfersFrom, type StockOf } from '../branches/branch-stock';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';

// Same pattern as inventory.service.ts: the real types of the company-scoped client.
type CompanyScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type CompanyScopedTx = Parameters<Parameters<CompanyScopedClient['$transaction']>[0]>[0];
// The rest is optional so a reader of orders alone still works (tests, older callers).
type ItemReader = Pick<CompanyScopedTx, 'pedidoItem'> &
  Partial<Pick<CompanyScopedTx, 'checkoutPedido' | 'transferenciaStockItem'>>;

/**
 * OR-B4-049 (R8-ORD-002 B1/D1, OR-B4-012): the orders that hold stock. A confirmed order reserves
 * its units until they leave the business (the first of EN_CAMINO / ENTREGADO), and again after a
 * failed delivery brings them back, until it is sent again or cancelled. Reserved units are not
 * sold to anyone else: at the counter, in the chat or in the store.
 */
export const RESERVING_STATES: EstadoPedido[] = [
  'CONFIRMADO',
  'EN_PREPARACION',
  'LISTO',
  'ASIGNADO',
  'ENTREGA_FALLIDA',
];

/** BR-SUC-033: an approved transfer holds its units at the origin until they leave. */
export const RESERVING_TRANSFERS: EstadoTransferenciaStock[] = ['APROBADA', 'PREPARANDO'];

/**
 * The reservation is computed from the orders and the transfers themselves (no table of its own):
 * each transition moves it, so it cannot drift from their states. `exclude` leaves out one of them
 * (the one being confirmed or approved, which checks the stock the others leave free). An order holds
 * units only in the branch that prepares it (BR-SUC-031): `of` says whose reservations are read.
 */
export async function reservedByProduct(
  db: ItemReader,
  of: StockOf,
  productIds?: string[],
  exclude: { orderId?: string; transferId?: string } = {},
): Promise<Map<string, number>> {
  const reserved = new Map<string, number>();
  if (productIds && productIds.length === 0) return reserved;
  const rows = await db.pedidoItem.findMany({
    where: {
      ...(productIds ? { productoId: { in: productIds } } : {}),
      ...(exclude.orderId ? { pedidoId: { not: exclude.orderId } } : {}),
      Pedido: { estado: { in: RESERVING_STATES }, ...ordersOf(of) },
    },
    select: { productoId: true, cantidad: true },
  });
  for (const row of rows) {
    reserved.set(row.productoId, (reserved.get(row.productoId) ?? 0) + Number(row.cantidad));
  }
  await addWaitingTransfers(db, of, reserved, productIds);
  await addApprovedTransfers(db, of, reserved, productIds, exclude.transferId);
  return reserved;
}

/** BR-SUC-033: the units another branch was promised, until they are sent. */
async function addApprovedTransfers(
  db: ItemReader,
  of: StockOf,
  reserved: Map<string, number>,
  productIds?: string[],
  excludeTransferId?: string,
) {
  if (!db.transferenciaStockItem) return;
  const rows = await db.transferenciaStockItem.findMany({
    where: {
      ...(productIds ? { productoId: { in: productIds } } : {}),
      ...(excludeTransferId ? { transferenciaId: { not: excludeTransferId } } : {}),
      cantidadAprobada: { gt: 0 },
      Transferencia: { estado: { in: RESERVING_TRANSFERS }, ...transfersFrom(of) },
    },
    select: { productoId: true, cantidadAprobada: true },
  });
  for (const row of rows) {
    reserved.set(
      row.productoId,
      (reserved.get(row.productoId) ?? 0) + Number(row.cantidadAprobada),
    );
  }
}

/**
 * D-PAY-25 / BR-PAY-038 (Owner, 2026-12-30): a checkout whose customer said «Ya transferí» holds
 * its units while the business may still confirm it (until confirmarAntes), like a confirmed order.
 * Its lines are the checkout's frozen JSON, in base units.
 */
async function addWaitingTransfers(
  db: ItemReader,
  of: StockOf,
  reserved: Map<string, number>,
  productIds?: string[],
) {
  if (!db.checkoutPedido) return;
  const waiting = await db.checkoutPedido.findMany({
    where: {
      estado: 'ESPERA_TRANSFERENCIA',
      confirmarAntes: { gt: new Date() },
      ...checkoutsOf(of),
    },
    select: { lineas: true },
  });
  const wanted = productIds ? new Set(productIds) : null;
  for (const checkout of waiting) {
    for (const [productoId, cantidad] of checkoutUnits(checkout.lineas)) {
      if (wanted && !wanted.has(productoId)) continue;
      reserved.set(productoId, (reserved.get(productoId) ?? 0) + cantidad);
    }
  }
}

/** The units of each product in a checkout's lines (malformed lines are skipped). */
export function checkoutUnits(lineas: unknown): Map<string, number> {
  const units = new Map<string, number>();
  if (!Array.isArray(lineas)) return units;
  for (const line of lineas as Array<{ productoId?: unknown; cantidad?: unknown }>) {
    const cantidad = Number(line?.cantidad);
    if (typeof line?.productoId !== 'string' || !Number.isFinite(cantidad) || cantidad <= 0) {
      continue;
    }
    units.set(line.productoId, (units.get(line.productoId) ?? 0) + cantidad);
  }
  return units;
}
