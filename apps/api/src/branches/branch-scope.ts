import { AsyncLocalStorage } from 'node:async_hooks';
import { BadRequestException, ConflictException } from '@nestjs/common';

/**
 * SSD-SUC-001 (D-SUC-05 A) — which branches the person of the current request reaches.
 *
 * BranchScopeInterceptor fills it on every request of a business with more than one branch, from the
 * database. companyScopeExtension reads it, so every query of the business client is limited to those
 * branches without each service having to remember it. There is no scope, and nothing changes, when
 * the business has one branch, when the caller is a customer and in background jobs.
 */
export interface BranchInScope {
  id: string;
  estado: 'ACTIVA' | 'SOLO_LECTURA' | 'INACTIVA';
}

export interface BranchScope {
  businessId: string;
  /** Every branch the person may look at, whatever its state. */
  allowed: readonly BranchInScope[];
  /** The branch they chose to work in; null: «Todas las sucursales». */
  selected: string | null;
}

const storage = new AsyncLocalStorage<BranchScope | undefined>();

export const runInBranchScope = <T>(scope: BranchScope | undefined, fn: () => T): T =>
  storage.run(scope, fn);

/** The scope that applies to this business, if any. */
export function currentBranchScope(businessId: string): BranchScope | undefined {
  const scope = storage.getStore();
  return scope?.businessId === businessId ? scope : undefined;
}

/**
 * For what belongs to the whole business and not to a branch (a customer's debt is one, wherever
 * they bought). Async on purpose: Prisma runs a query when it is awaited, so it must be awaited
 * inside.
 */
export const acrossBranches = <T>(fn: () => PromiseLike<T>): Promise<T> =>
  storage.run(undefined, async () => await fn());

/** The branches the current request looks at; undefined: no limit. */
export function visibleBranchIds(businessId: string): string[] | undefined {
  const scope = currentBranchScope(businessId);
  if (!scope) return undefined;
  return scope.selected ? [scope.selected] : scope.allowed.map((branch) => branch.id);
}

/** For queries that do not go through the business client: `where: { businessId, ...branchWhere(businessId) }`. */
export function branchWhere(businessId: string): { sucursalId?: { in: string[] } } {
  const ids = visibleBranchIds(businessId);
  return ids ? { sucursalId: { in: ids } } : {};
}

/** The branch a new operation belongs to, when it can be told; undefined: no scope or not chosen. */
export function operatingBranchId(businessId: string): string | undefined {
  const scope = currentBranchScope(businessId);
  if (!scope) return undefined;
  if (scope.selected) return scope.selected;
  const active = scope.allowed.filter((branch) => branch.estado === 'ACTIVA');
  return active.length === 1 ? active[0].id : undefined;
}

/**
 * BR-SUC-010: looking can be done over all the branches; selling, ordering or buying needs one, and
 * it must be open. Undefined when there is no scope (the database then uses the main branch).
 */
export function requireOperatingBranchId(businessId: string): string | undefined {
  const scope = currentBranchScope(businessId);
  if (!scope) return undefined;
  const id = operatingBranchId(businessId);
  if (!id) throw new BadRequestException('Elegí en qué sucursal estás trabajando.');
  assertBranchOperates(businessId, id);
  return id;
}

/** A branch in read only or closed is looked at, not operated. */
export function assertBranchOperates(businessId: string, id: string | null | undefined): void {
  const scope = currentBranchScope(businessId);
  if (!scope || !id) return;
  const branch = scope.allowed.find((candidate) => candidate.id === id);
  if (branch?.estado !== 'ACTIVA') {
    throw new ConflictException(
      branch?.estado === 'SOLO_LECTURA'
        ? 'Esta sucursal está en solo lectura por el límite de tu plan: se puede mirar, no operar.'
        : 'Esta sucursal está desactivada.',
    );
  }
}

type Where = Record<string, unknown>;
const own = (ids: string[]): Where => ({ sucursalId: { in: ids } });
const through =
  (relation: string) =>
  (ids: string[]): Where => ({ [relation]: own(ids) });

/**
 * How each model is limited to some branches. Models with their own `sucursalId` and the ones that
 * hang from them. Since stage E3 the stock is of each branch: its lots, what moved in them, the
 * units its orders hold and its counts.
 */
export const BRANCH_FILTERS: Readonly<Record<string, (ids: string[]) => Where>> = {
  Venta: own,
  Pedido: own,
  Compra: own,
  DevolucionCliente: own,
  VentaItem: through('Venta'),
  PedidoItem: through('Pedido'),
  Ubicacion: own,
  Lote: through('Ubicacion'),
  // A movement without a lot (older than lots in movements) is the business's, not a branch's.
  MovimientoStock: (ids) => ({
    OR: [{ loteId: null }, { Lote: { Ubicacion: own(ids) } }],
  }),
  SesionInventario: through('Ubicacion'),
  // A transfer is seen from both ends. Its items on their own are only what it holds at the origin
  // (reservations.ts); whoever receives reads them through the transfer.
  TransferenciaStock: (ids) => ({ OR: [{ Origen: own(ids) }, { Destino: own(ids) }] }),
  TransferenciaStockItem: (ids) => ({ Transferencia: { Origen: own(ids) } }),
  // D-SUC-10 A: what the store sold and is not an order yet belongs to the branch that serves it.
  CheckoutPedido: (ids) => ({
    Empresa: { Sucursal: { some: { atiendeTienda: true, id: { in: ids } } } },
  }),
  Pago: (ids) => ({
    OR: [
      { Venta: own(ids) },
      { Pedido: own(ids) },
      // A payment of neither (none today) is the business's, not a branch's.
      { ventaId: null, pedidoId: null },
    ],
  }),
  Reembolso: through('DevolucionCliente'),
  ReembolsoPedido: through('Pedido'),
  RecepcionCompra: through('Compra'),
  PagoProveedor: through('Compra'),
  DevolucionProveedor: through('Compra'),
};

/** Models with `sucursalId` that are not filtered yet, and why. */
export const BRANCH_FILTER_PENDING: Readonly<Record<string, string>> = {
  AuditLog: 'the trail is the Owner’s (all) or one’s own entries',
  PuntoDeVenta: 'read through its branch, in branches.service.ts',
  MembershipSucursal: 'who works where; read only by the Owner',
};

/** Adds the branch limit to a query, without replacing any condition of the caller. */
export function withBranchFilter(
  model: string,
  businessId: string,
  where: Where | undefined,
): Where {
  const filter = BRANCH_FILTERS[model];
  const ids = filter && visibleBranchIds(businessId);
  if (!filter || !ids) return where ?? {};
  const and = where?.AND;
  const previous = and === undefined ? [] : Array.isArray(and) ? and : [and];
  return { ...where, AND: [...previous, filter(ids)] };
}

/**
 * What a person starts in a branch. What is born from an order or a sale takes its branch. An order
 * is not here: all of them come from a checkout of the store, and the database gives them the branch
 * that serves it (D-SUC-10 A), whoever confirmed the payment.
 */
const STARTS_IN_A_BRANCH = new Set(['Venta', 'Compra']);

/** Stamps the branch on a new row. The caller never chooses it. */
export function withBranchStamp(model: string, businessId: string, data: Where): Where {
  if (!currentBranchScope(businessId)) return data;
  if (STARTS_IN_A_BRANCH.has(model)) {
    // The sale of a delivered order: the database gives it the order's branch.
    if (model === 'Venta' && data.pedidoId) return data;
    return { ...data, sucursalId: requireOperatingBranchId(businessId) };
  }
  if (model === 'AuditLog') {
    const id = operatingBranchId(businessId);
    return id && data.sucursalId === undefined ? { ...data, sucursalId: id } : data;
  }
  return data;
}
