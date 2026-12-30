import type { NonCashSummaryData } from '~/components/panel/NonCashSummary';

/**
 * Caja: types and pure helpers shared by the module's tabs (Caja, Movimientos, Arqueo, Cierres).
 */

export interface CashStatus {
  caja: {
    nombre: string;
    estado: 'ABIERTA' | 'EN_ARQUEO' | 'CERRADA';
    fondoFijo: string;
    /** D-CASH-02: the business's own difference threshold (5000 by default). */
    umbralDiferencia?: string;
    /** D-CASH-21: hour (0-23) at which the business day starts. */
    inicioDiaHora?: number;
  };
  aperturaVigente: { montoInicial: string; fechaApertura: string; usuarioId: string } | null;
  /** Last count over the threshold still waiting for an authorization (additive field). */
  arqueoPendiente?: { id: string; diferencia: string } | null;
  /** Alerts about the shifts (never about people, D-CASH-20). Additive field. */
  alertas?: Array<{ codigo: string; mensaje: string }>;
  /** BR-CASH-045: the open shift's transfer and QR payments, information only (additive field). */
  cobrosNoEfectivo?: NonCashSummaryData | null;
  /** BR-CASH-043 / D-CASH-25: with the register closed, the last closing's final amount (additive field). */
  montoSugerido?: number | null;
  /** Owner, 2026-12-17: sales made while the shift is open, in-person and online (additive field). */
  ventasTurno?: ShiftSales | null;
}

/** The shift's sales: count and total, and the same split by channel. */
export interface ShiftSales {
  cantidad: number;
  total: string;
  canales: Array<{ canal: string; cantidad: number; total: string }>;
}

export interface Movement {
  id: string;
  tipo: string;
  monto: string;
  descripcion: string | null;
  createdAt: string;
  /** D-CASH-08: set when this movement reverses another one. */
  revierteMovimientoId?: string | null;
  /** Who registered it (additive fields). */
  usuarioId?: string;
  Usuario?: { nombre: string } | null;
  /** Where it came from (additive field); null for manual movements. */
  origen?: MovementOrigin | null;
}

/**
 * The origin of a movement, as the API resolves it from its reference: the sale (and its
 * channel) behind a collection or a refund, the return number, or the supplier's invoice.
 */
export interface MovementOrigin {
  canal: string | null;
  ventaId: string | null;
  ventaNumero: number | null;
  devolucionNumero: number | null;
  facturaProveedor: string | null;
}

const CHANNELS: Record<string, string> = { presencial: 'Presencial', online: 'Online' };

/** The sale's channel, or a dash when the movement has none. */
export function originChannel(origen?: MovementOrigin | null): string {
  if (!origen?.canal) return '—';
  return CHANNELS[origen.canal] ?? origen.canal;
}

/** The document behind the movement ("Venta #12", "Devolución #4 · Venta #13", "Factura A-1"). */
export function originDocument(origen?: MovementOrigin | null): string | null {
  if (!origen) return null;
  if (origen.facturaProveedor) return `Factura ${origen.facturaProveedor}`;
  let sale: string | null = null;
  if (origen.ventaId) sale = origen.ventaNumero == null ? 'Venta' : `Venta #${origen.ventaNumero}`;
  if (origen.devolucionNumero == null) return sale;
  const refund = `Devolución #${origen.devolucionNumero}`;
  return sale ? `${refund} · ${sale}` : refund;
}

/** D-CASH-15: one row of GET /caja/turnos (the API already filters by role). */
export interface ShiftRow {
  id: string;
  /** D-CASH-21: the business day the shift belongs to (YYYY-MM-DD). */
  diaNegocio?: string;
  abiertoPor: string | null;
  montoInicial: string;
  fechaApertura: string;
  fechaCierre: string | null;
  montoFinal: string | null;
  ultimoArqueo: {
    efectivoEsperado: string;
    efectivoContado: string;
    diferencia: string;
    /** BR-CASH-041: the last count was done by one person alone. */
    sinRelevo?: boolean;
  } | null;
  movimientos: number;
}

export interface StaffUser {
  id: string;
  nombre: string;
  /** D-CASH-05: whether the person already created their cash PIN. */
  tienePin?: boolean;
  /** BR-CASH-041: whether the person may open the register, so they can relieve whoever counts. */
  puedeAbrirCaja?: boolean;
}

export interface CashCount {
  id: string;
  efectivoEsperado: string;
  efectivoContado: string;
  diferencia: string;
}

/** POST /caja/arqueo answers the stored count plus whether the difference needs an authorization. */
export interface CashCountAnswer {
  arqueo: CashCount;
  requiereAutorizacion: boolean;
}

export type CashActionData = {
  ok: boolean;
  message: string;
  count?: CashCount;
  requiereAutorizacion?: boolean;
  /** Count whose difference still waits for an authorization (kept so a failed attempt can be retried). */
  pendingCountId?: string;
};

/**
 * After a shift count the API leaves the register EN_ARQUEO (the opening is still current) and
 * only accepts closing it; it is neither open for movements nor closed for a new opening.
 */
export function cashState(estado: string | undefined) {
  if (estado === 'ABIERTA') return { key: 'open', label: 'Abierta', tone: 'ws-chip--success' } as const;
  if (estado === 'EN_ARQUEO') return { key: 'counted', label: 'En arqueo', tone: 'ws-chip--warning' } as const;
  return { key: 'closed', label: 'Cerrada', tone: 'ws-chip--muted' } as const;
}

/** Manual movement types accepted by POST /caja/movimientos (RegisterMovementDto). */
export const MOVEMENT_TYPES = [
  { value: 'Ingreso', label: 'Ingreso de efectivo' },
  { value: 'Egreso', label: 'Egreso' },
  { value: 'Gasto', label: 'Gasto' },
  { value: 'Retiro', label: 'Retiro' },
];

/** D-CASH-08: manual movements can be reversed once; a reversal is not reversed again. */
export function canReverse(movement: Movement, movements: ReadonlyArray<Movement>): boolean {
  if (!MOVEMENT_TYPES.some((type) => type.value === movement.tipo)) return false;
  if (movement.revierteMovimientoId) return false;
  return !movements.some((other) => other.revierteMovimientoId === movement.id);
}

/** D-CASH-11: Argentine bills offered for the optional count by denomination. */
export const BILL_DENOMINATIONS = [20000, 10000, 2000, 1000, 500, 200, 100, 50, 20, 10] as const;

/** Lines of the optional count by denomination (fields `billete_<value>`), and their total. */
export function billsFromForm(form: { get(name: string): FormDataEntryValue | null }) {
  const lines: Array<{ denominacion: number; cantidad: number }> = [];
  for (const denominacion of BILL_DENOMINATIONS) {
    const raw = String(form.get(`billete_${denominacion}`) ?? '').trim();
    if (!raw) continue;
    const cantidad = Number(raw);
    if (!Number.isInteger(cantidad) || cantidad < 0) return { error: true as const, lines: [], total: 0 };
    if (cantidad > 0) lines.push({ denominacion, cantidad });
  }
  const total = lines.reduce((sum, line) => sum + line.denominacion * line.cantidad, 0);
  return { error: false as const, lines, total };
}

/**
 * Cash that leaves the drawer; a cash refund (Devolucion) and a supplier paid in cash
 * (PagoProveedor, D-CASH-23) or a courier (PagoRepartidor, D-FUL-04) are also outflows, as the API counts them.
 */
export const OUTFLOWS = new Set(['Egreso', 'Gasto', 'Retiro', 'Devolucion', 'PagoProveedor', 'PagoRepartidor']);
const TYPE_LABELS: Record<string, string> = {
  Devolucion: 'Devolución',
  DeudaCobro: 'Cobro de deuda',
  PagoProveedor: 'Pago a proveedor',
  PagoRepartidor: 'Pago a repartidor',
};
/** The type of a movement in words; the manual ones already are. */
export const movementTypeLabel = (tipo: string) => TYPE_LABELS[tipo] ?? tipo;
export const REASON_REQUIRED = new Set(['Egreso', 'Gasto', 'Retiro']);

/** The shift's numbers for the cards: what came in, what went out, and the cash the drawer should hold. */
export function shiftTotals(initial: number, movements: ReadonlyArray<{ tipo: string; monto: string }>) {
  let inflow = 0;
  let outflow = 0;
  for (const movement of movements) {
    const value = Number(movement.monto) || 0;
    if (OUTFLOWS.has(movement.tipo)) outflow += value;
    else inflow += value;
  }
  return { inflow, outflow, expected: initial + inflow - outflow };
}

/** The count still waiting for an authorization, from the last action answer (the API does not list it yet). */
export function pendingAuthorization(result: { requiereAutorizacion?: boolean; count?: { id?: string }; pendingCountId?: string } | undefined) {
  if (!result) return undefined;
  if (result.pendingCountId) return result.pendingCountId;
  return result.requiereAutorizacion ? result.count?.id : undefined;
}

/**
 * BR-CASH-041 (D-CASH-22): with nobody else in the team who may open the register, whoever counts
 * does it alone, without someone receiving the shift nor a PIN.
 */
export function countsAlone(candidates: StaffUser[]): boolean {
  return candidates.every((user) => user.puedeAbrirCaja === false);
}

/**
 * BR-CASH-043 / D-CASH-25: the opening amount starts from the last closing; a different amount
 * needs a reason (the API asks the same). False without a previous closing.
 */
export function openingNeedsReason(suggested: number | null | undefined, montoInicial: number): boolean {
  if (suggested === null || suggested === undefined || !Number.isFinite(suggested)) return false;
  return Math.round(suggested * 100) !== Math.round(montoInicial * 100);
}

/** The last `limit` movements, newest first (the API lists them oldest first). */
export function latestMovements<T>(movements: ReadonlyArray<T>, limit: number): T[] {
  return movements.slice(-limit).reverse();
}

/** Who opened the current shift, from the shift list (the row without a closing). */
export function currentShiftOwner(shifts: ReadonlyArray<ShiftRow>): string | null {
  return shifts.find((shift) => shift.fechaCierre === null)?.abiertoPor ?? null;
}

/** Movimientos tab: the type and person filters, read from the URL (empty means all). */
export function movementFilters(params: URLSearchParams): { tipo: string; usuario: string } {
  return { tipo: params.get('tipo')?.trim() ?? '', usuario: params.get('usuario')?.trim() ?? '' };
}

/** The movements that match the filters; the shift totals still use the full list. */
export function filterMovements<T extends Pick<Movement, 'tipo' | 'usuarioId'>>(
  movements: ReadonlyArray<T>,
  filters: { tipo: string; usuario: string },
): T[] {
  return movements.filter(
    (movement) =>
      (!filters.tipo || movement.tipo === filters.tipo) && (!filters.usuario || movement.usuarioId === filters.usuario),
  );
}

/** The filter options: «all» first, then the types and the people present in the shift. */
export function movementFilterOptions(movements: ReadonlyArray<Movement>): {
  types: Array<{ value: string; label: string }>;
  people: Array<{ value: string; label: string }>;
} {
  const types = [...new Set(movements.map((movement) => movement.tipo))].sort((a, b) => a.localeCompare(b, 'es'));
  const people = new Map<string, string>();
  for (const movement of movements) {
    if (movement.usuarioId && !people.has(movement.usuarioId)) {
      people.set(movement.usuarioId, movement.Usuario?.nombre ?? 'Sin nombre');
    }
  }
  return {
    types: [{ value: '', label: 'Todos los tipos' }, ...types.map((tipo) => ({ value: tipo, label: movementTypeLabel(tipo) }))],
    people: [
      { value: '', label: 'Todas las personas' },
      ...[...people].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, 'es')),
    ],
  };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Cierres tab: the business-day range from the URL (AAAA-MM-DD, both optional). `query` is what
 * goes to GET /caja/turnos; with a bad range it is empty and `error` says why (the API answers 400).
 */
export function shiftDateFilter(params: URLSearchParams): {
  desde: string;
  hasta: string;
  query: string;
  error: string | null;
} {
  const desde = params.get('desde')?.trim() ?? '';
  const hasta = params.get('hasta')?.trim() ?? '';
  if ((desde && !DAY.test(desde)) || (hasta && !DAY.test(hasta))) {
    return { desde, hasta, query: '', error: 'Las fechas van como AAAA-MM-DD.' };
  }
  if (desde && hasta && desde > hasta) {
    return { desde, hasta, query: '', error: '«Desde» no puede ser posterior a «Hasta».' };
  }
  const query = new URLSearchParams({ ...(desde ? { desde } : {}), ...(hasta ? { hasta } : {}) }).toString();
  return { desde, hasta, query, error: null };
}
