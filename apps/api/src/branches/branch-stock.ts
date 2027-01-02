import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { acrossBranches, visibleBranchIds } from './branch-scope';

/**
 * SSD-SUC-001 stage E3 (BR-SUC-030, BR-SUC-031) — which stock an operation looks at:
 * - VISIBLE: what the person is looking at. The business client already limits it to their branches.
 * - TIENDA: the branch that prepares the orders of the online store (D-SUC-10 A).
 * - a branch: the one of the sale or the order, whoever operates it. Without one (a row older than
 *   branches) it is VISIBLE.
 * - a deposit: the one being counted or loaded.
 * Every reader and writer of stock says which one; none of them decides it by itself.
 */
export type StockOf =
  'VISIBLE' | 'TIENDA' | { sucursalId: string | null | undefined } | { ubicacionId: string };

/** The lots of that stock. */
export function lotsOf(of: StockOf): Prisma.LoteWhereInput {
  if (of === 'VISIBLE') return {};
  if (of === 'TIENDA') return { Ubicacion: { Sucursal: { atiendeTienda: true } } };
  if ('ubicacionId' in of) return { ubicacionId: of.ubicacionId };
  return of.sucursalId ? { Ubicacion: { sucursalId: of.sucursalId } } : {};
}

/** VISIBLE for a read nested in another model, which the business client does not limit. */
export function visibleLots(businessId: string): Prisma.LoteWhereInput {
  const ids = visibleBranchIds(businessId);
  return ids ? { Ubicacion: { sucursalId: { in: ids } } } : {};
}

/** The orders that hold units of that stock: the ones its branch prepares. */
export function ordersOf(of: StockOf): Prisma.PedidoWhereInput {
  if (of === 'VISIBLE') return {};
  if (of === 'TIENDA') return { Sucursal: { atiendeTienda: true } };
  if ('ubicacionId' in of) return { Sucursal: { Ubicacion: { some: { id: of.ubicacionId } } } };
  return of.sucursalId ? { sucursalId: of.sucursalId } : {};
}

/**
 * The checkouts that hold units of that stock. Their order will be born in the branch that serves
 * the store, so they hold nothing anywhere else.
 */
export function checkoutsOf(of: StockOf): Prisma.CheckoutPedidoWhereInput {
  if (of === 'VISIBLE' || of === 'TIENDA') return {};
  const branch: Prisma.SucursalWhereInput | null =
    'ubicacionId' in of
      ? { Ubicacion: { some: { id: of.ubicacionId } } }
      : of.sucursalId
        ? { id: of.sucursalId }
        : null;
  return branch ? { Empresa: { Sucursal: { some: { ...branch, atiendeTienda: true } } } } : {};
}

/** The transfers that take units from that stock: the ones that leave its deposit. */
export function transfersFrom(of: StockOf): Prisma.TransferenciaStockWhereInput {
  if (of === 'VISIBLE') return {};
  if (of === 'TIENDA') return { Origen: { Sucursal: { atiendeTienda: true } } };
  if ('ubicacionId' in of) return { origenId: of.ubicacionId };
  return of.sucursalId ? { Origen: { sucursalId: of.sucursalId } } : {};
}

/**
 * Reads the stock of the online store. The branch the person works in does not count: whoever
 * builds a cart in the chat of another branch sells what the store's branch has.
 */
export const storeStock = <T>(read: (of: 'TIENDA') => PromiseLike<T>): Promise<T> =>
  acrossBranches(() => read('TIENDA'));

/** The scoped client or a transaction. */
type DepositReader = Pick<ReturnType<CompanyScopedPrismaService['forCompany']>, 'ubicacion'>;

/**
 * The deposit where goods enter in a branch: its main one, or the oldest. Undefined without a
 * branch: the database then puts the lot in the main deposit of the business, as always.
 */
export async function depositOf(
  db: DepositReader,
  businessId: string,
  sucursalId: string | null | undefined,
): Promise<string | undefined> {
  if (!sucursalId) return undefined;
  const deposit = await db.ubicacion.findFirst({
    where: { businessId, sucursalId, activo: true },
    orderBy: [{ principal: 'desc' }, { createdAt: 'asc' }],
    select: { id: true },
  });
  if (!deposit) throw new ConflictException('Esa sucursal no tiene un depósito activo.');
  return deposit.id;
}
