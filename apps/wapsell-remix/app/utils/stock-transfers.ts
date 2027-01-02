import { allows, type ViewerLike } from './viewer';

/** SSD-SUC-001 P-SUC-07 — goods from one branch to another, as the API gives them. */
export type TransferState =
  | 'SOLICITADA'
  | 'APROBADA'
  | 'PREPARANDO'
  | 'EN_TRANSITO'
  | 'RECIBIDA_PARCIAL'
  | 'CON_DIFERENCIA'
  | 'RECIBIDA'
  | 'CERRADA'
  | 'RECHAZADA'
  | 'CANCELADA';
export type TransferStep = 'aprobar' | 'rechazar' | 'preparar' | 'despachar' | 'recibir' | 'resolver' | 'cancelar';
type Named = { id: string; nombre: string } | null;

/** One lot that was sent. */
export interface SentLot {
  id: string;
  numeroLote: string;
  vencimiento: string | null;
  cantidad: number;
  recibido: number;
  daniado: number;
  faltante: number;
  perdido: number;
  aparecido: number;
  devuelto: number;
}

export interface TransferItem {
  id: string;
  productoId: string;
  nombre: string;
  codigoInterno: string;
  unidadBase: string;
  solicitado: number;
  aprobado: number | null;
  despachado: number;
  recibido: number;
  daniado: number;
  faltante: number;
  lotes: SentLot[];
}

export interface Transfer {
  id: string;
  numero: number;
  estado: TransferState;
  version: number;
  nota: string | null;
  motivo: string | null;
  createdAt: string;
  origen: Named;
  destino: Named;
  /** What this person may do now: the screen offers only this. */
  pasos: TransferStep[];
  items: TransferItem[];
  historial: Array<{
    id: string;
    hacia: TransferState;
    detalle: { paso?: string; motivo?: string } | null;
    createdAt: string;
    usuario: { nombre: string };
  }>;
}

export const TRANSFER_VIEWS = ['enviar', 'recibir', 'todas'] as const;
export type TransferView = (typeof TRANSFER_VIEWS)[number];

export interface TransferList {
  filas: Array<{
    id: string;
    numero: number;
    estado: TransferState;
    createdAt: string;
    origen: Named;
    destino: Named;
    productos: number;
    unidades: number;
  }>;
  cantidades: Record<TransferView, number>;
  pagina: number;
  porPagina: number;
}

/** GET /inventario/transferencias/sucursales. */
export interface TransferBranch {
  id: string;
  nombre: string;
  /** The person works there. */
  propia: boolean;
  puedeRecibir: boolean;
}

export const TRANSFER_STATES: Record<TransferState, { label: string; tone: string }> = {
  SOLICITADA: { label: 'Pedida', tone: 'warning' },
  APROBADA: { label: 'Aprobada', tone: 'info' },
  PREPARANDO: { label: 'Preparando', tone: 'info' },
  EN_TRANSITO: { label: 'En camino', tone: 'info' },
  RECIBIDA_PARCIAL: { label: 'Recibida en parte', tone: 'warning' },
  CON_DIFERENCIA: { label: 'Con diferencia', tone: 'danger' },
  RECIBIDA: { label: 'Recibida', tone: 'success' },
  CERRADA: { label: 'Cerrada', tone: 'success' },
  RECHAZADA: { label: 'Rechazada', tone: 'muted' },
  CANCELADA: { label: 'Cancelada', tone: 'muted' },
};

/** Who may ask for goods (the API still decides). */
export const mayAskTransfer = (viewer: ViewerLike) => allows(viewer, 'STOCK_TRANSFER_REQUEST', ['OWNER', 'ADMIN', 'GESTOR_DE_STOCK']);

export const quantity = (value: number) => value.toLocaleString('es-AR', { maximumFractionDigits: 3 });

/** How long ago it was asked, in days: what tells an old one apart. */
export function ageOf(createdAt: string, now = Date.now()): string {
  const days = Math.floor((now - new Date(createdAt).getTime()) / 86_400_000);
  if (days <= 0) return 'hoy';
  return days === 1 ? 'hace 1 día' : `hace ${days} días`;
}

export type Parsed<T> = { ok: true; body: T } | { ok: false; message: string };
const fail = (message: string): { ok: false; message: string } => ({ ok: false, message });

/** «1,5» or «1.5»; empty is 0; NaN when it is not a quantity. */
export function quantityOf(value: unknown): number {
  const text = typeof value === 'string' ? value.trim() : '';
  if (text === '') return 0;
  return /^\d+([.,]\d{1,3})?$/.test(text) ? Number(text.replace(',', '.')) : Number.NaN;
}
const BAD_QUANTITY = 'Revisá las cantidades: van en números, con hasta 3 decimales.';

const textOf = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

/** «Pedir mercadería»: one row per product, `producto` and `cantidad` in the same order. */
export function requestBodyFrom(form: FormData): Parsed<Record<string, unknown>> {
  const origin = textOf(form, 'origen');
  const destination = textOf(form, 'destino');
  if (!origin || !destination) return fail('Elegí de qué sucursal sale y a cuál va.');
  if (origin === destination) return fail('Elegí dos sucursales distintas.');
  const quantities = form.getAll('cantidad').map(quantityOf);
  const items = form.getAll('producto').map((productoId, i) => ({ productoId: String(productoId), cantidad: quantities[i] }));
  if (items.length === 0) return fail('Agregá al menos un producto.');
  if (items.some((item) => !(item.cantidad > 0))) return fail('Cada producto lleva una cantidad mayor a cero, con hasta 3 decimales.');
  const nota = textOf(form, 'nota');
  return {
    ok: true,
    body: {
      origenSucursalId: origin,
      destinoSucursalId: destination,
      ...(nota ? { nota } : {}),
      items,
      idempotencyKey: textOf(form, 'clave'),
    },
  };
}

/** What a step sends. Each quantity is a field named `<what>:<id>`. */
export function stepBodyFrom(step: TransferStep, form: FormData): Parsed<Record<string, unknown>> {
  const motivo = textOf(form, 'motivo');
  const read = { version: Number(form.get('version')), idempotencyKey: textOf(form, 'clave') };
  const base = { ...read, ...(motivo ? { motivo } : {}) };
  const rows = (names: readonly string[]) => {
    const byId = new Map<string, Record<string, number>>();
    for (const [key, value] of form.entries()) {
      const [name, id] = key.split(':');
      if (!id || !names.includes(name)) continue;
      byId.set(id, { ...byId.get(id), [name]: quantityOf(value) });
    }
    return [...byId];
  };
  const wrong = (list: Array<[string, Record<string, number>]>) => list.some(([, values]) => Object.values(values).some(Number.isNaN));
  if (step === 'aprobar') {
    const items = rows(['aprobado']);
    if (wrong(items)) return fail(BAD_QUANTITY);
    return { ok: true, body: { ...read, items: items.map(([itemId, values]) => ({ itemId, ...values })) } };
  }
  if (step === 'recibir' || step === 'resolver') {
    const lots = rows(step === 'recibir' ? ['recibido', 'daniado', 'faltante'] : ['perdido', 'aparecido', 'devuelto']);
    if (wrong(lots)) return fail(BAD_QUANTITY);
    const difference = lots.some(([, v]) => (v.daniado ?? 0) + (v.faltante ?? 0) > 0);
    if (!motivo && (step === 'resolver' || difference)) return fail('Escribí el motivo.');
    return { ok: true, body: { ...base, lotes: lots.map(([loteId, values]) => ({ loteId, ...values })) } };
  }
  if (step === 'rechazar' && !motivo) return fail('Escribí el motivo.');
  return { ok: true, body: base };
}

/** To the thousandth, so 0.3 − 0.1 reads 0.2. */
const round = (value: number) => Math.round(value * 1000) / 1000;
export const pendingOf = (lot: SentLot) => round(lot.cantidad - lot.recibido - lot.daniado - lot.faltante);
export const differenceOf = (lot: SentLot) => round(lot.daniado + lot.faltante);

/** SUC-V07: whether what is being typed adds up, before saving it. */
export function receptionText(lots: readonly SentLot[], typed: Readonly<Record<string, string>>): { ok: boolean; text: string } {
  let received = 0;
  let difference = 0;
  let pending = 0;
  for (const lot of lots) {
    const value = (name: string, fallback = '') => quantityOf(typed[`${name}:${lot.id}`] ?? fallback);
    const good = value('recibido', String(pendingOf(lot)));
    const bad = value('daniado') + value('faltante');
    const rest = round(pendingOf(lot) - good - bad);
    if (Number.isNaN(rest)) return { ok: false, text: BAD_QUANTITY };
    if (rest < 0) return { ok: false, text: `Del lote ${lot.numeroLote} faltaban llegar ${quantity(pendingOf(lot))}: anotaste ${quantity(round(good + bad))}.` };
    received += good;
    difference += bad;
    pending += rest;
  }
  const parts = [`Entran ${quantity(round(received))}`];
  if (difference > 0) parts.push(`${quantity(round(difference))} quedan como diferencia`);
  parts.push(pending > 0 ? `${quantity(round(pending))} siguen en camino` : 'no queda nada en camino');
  return { ok: true, text: `${parts.join(', ')}.` };
}

export const STEP_DONE: Record<TransferStep, string> = {
  aprobar: 'Aprobada. La mercadería quedó reservada hasta que salga.',
  rechazar: 'Rechazaste el pedido.',
  preparar: 'En preparación.',
  despachar: 'Despachada. Ya no está en el stock del origen.',
  recibir: 'Anotamos lo que llegó.',
  resolver: 'Resolviste la diferencia.',
  cancelar: 'Cancelaste la transferencia. Lo reservado quedó libre.',
};
const HISTORY: Record<string, string> = {
  pedir: 'Pidió la mercadería',
  aprobar: 'Aprobó',
  rechazar: 'Rechazó',
  preparar: 'Empezó a preparar',
  despachar: 'Despachó',
  recibir: 'Recibió',
  resolver: 'Resolvió la diferencia',
  cancelar: 'Canceló',
};
export const historyText = (event: Transfer['historial'][number]) =>
  HISTORY[event.detalle?.paso ?? ''] ?? TRANSFER_STATES[event.hacia].label;
export const isStep = (value: string): value is TransferStep => Object.hasOwn(STEP_DONE, value);
