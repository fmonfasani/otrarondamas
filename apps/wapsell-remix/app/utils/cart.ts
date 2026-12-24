import type { Brand } from './marca';
import { FEW_LEFT, lineKey, MAX_LINES, type CartItemInput, type CartLine } from './store';

/** OR-B4-063 — «Tu carrito»: what the API answers for each store, and the page's pure helpers. */

/** One line at today's price. `cantidad` is as sold: packs when it is a pack. */
export type CartLineToday = {
  productoId: string;
  presentacionId: string | null;
  cantidad: number;
  nombre: string;
  presentacion: string | null;
  unidadBase: string;
  /** Base units in one. */
  factor: number;
  foto: string | null;
  precio: string;
  precioSinDescuento: string | null;
  /** Base units of the product left, shared by all its lines. */
  stock: number;
  estado: 'OK' | 'SIN_STOCK' | 'NO_SE_VENDE';
};

export type CartStoreToday = {
  nombre: string;
  slug: string;
  marca: Brand;
  abiertoAhora: boolean | null;
  entrega: { envio: boolean; retiro: boolean };
  /** Why it cannot be paid online right now, in the customer's words. */
  noCobra: string | null;
  /** OR-B4-065: the buyer blocked it. */
  bloqueada?: boolean;
  /** It is in the buyer's account; otherwise it lives in this browser. */
  guardado: boolean;
  lineas: CartLineToday[];
};

/** A store on the page; `hoy` is null until the API answers for it, or if it left Wapsell. */
export type CartGroup = {
  slug: string;
  nombre: string;
  hoy: Omit<CartStoreToday, 'slug' | 'nombre' | 'lineas'> | null;
  lineas: CartLineShown[];
  /** Its prices of today are on their way. */
  cargando: boolean;
};

/** `bajo`: there was less left than the customer asked for. */
export type CartLineShown = CartLineToday & { bajo?: boolean };

export type CartPicks = { slug: string; items: CartItemInput[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_STORES = 20;
const MAX_QUANTITY = 100_000;

/** One item as the API takes it, or null: one it refuses would leave the whole cart without an answer. */
function pickOf(value: unknown): CartItemInput | null {
  const { productoId, presentacionId, cantidad } = (value ?? {}) as Record<string, unknown>;
  if (typeof productoId !== 'string' || !UUID.test(productoId)) return null;
  if (presentacionId && (typeof presentacionId !== 'string' || !UUID.test(presentacionId))) return null;
  const quantity = typeof cantidad === 'number' ? Math.round(cantidad * 1000) / 1000 : 0;
  if (!(quantity > 0 && quantity <= MAX_QUANTITY)) return null;
  return { productoId, cantidad: quantity, ...(presentacionId ? { presentacionId: presentacionId as string } : {}) };
}

/** What a browser sends to save or to price: only what the API can take, and never a price. */
export function readPicks(value: unknown): CartPicks[] {
  const { tiendas } = (value ?? {}) as { tiendas?: unknown };
  if (!Array.isArray(tiendas)) return [];
  return tiendas.slice(0, MAX_STORES).flatMap((store: { slug?: unknown; items?: unknown } | null) => {
    if (typeof store?.slug !== 'string' || !store.slug || store.slug.length > 120 || !Array.isArray(store.items)) return [];
    const items = store.items.slice(0, MAX_LINES).map(pickOf);
    return [{ slug: store.slug, items: items.filter((item) => item !== null) }];
  });
}

/** Asks for today's prices and stock, and saves what belongs in the account. */
export async function askCart(slug: string, lines: readonly CartLineToday[]): Promise<CartStoreToday | null> {
  const items = lines.map(({ productoId, presentacionId, cantidad }) => ({ productoId, presentacionId, cantidad }));
  const response = await fetch('/carrito/datos', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tiendas: [{ slug, items }] }),
    keepalive: true,
  });
  if (!response.ok) throw new Error(`Cart ${response.status}`);
  const { tiendas } = (await response.json()) as { tiendas: CartStoreToday[] };
  return tiendas[0] ?? null;
}

/** A line of this browser, as it is shown until the API answers. */
export const lineShown = (line: CartLine): CartLineShown => ({
  productoId: line.productoId,
  presentacionId: line.presentacionId ?? null,
  cantidad: line.cantidad,
  nombre: line.nombre,
  presentacion: line.presentacion ?? null,
  unidadBase: '',
  factor: line.factor ?? 1,
  foto: line.foto ?? null,
  precio: line.precio,
  precioSinDescuento: null,
  stock: Number.POSITIVE_INFINITY,
  estado: 'OK',
});

/** The other way: a line of the page, as this browser keeps it. */
export const lineKept = (line: CartLineToday, tienda: string): CartLine => ({
  productoId: line.productoId,
  nombre: line.nombre,
  precio: line.precio,
  cantidad: line.cantidad,
  foto: line.foto,
  tienda,
  ...(line.presentacionId ? { presentacionId: line.presentacionId, presentacion: line.presentacion, factor: line.factor } : {}),
});

export const groupOf = ({ slug, nombre, lineas, ...hoy }: CartStoreToday): CartGroup => ({ slug, nombre, hoy, lineas, cargando: false });

/**
 * A store as the API answered for the lines asked. Nothing leaves the cart by itself: a line the
 * store no longer publishes (or all of them, if the store is gone) stays and says so.
 */
export function groupToday(asked: Pick<CartGroup, 'slug' | 'nombre' | 'lineas'>, today: CartStoreToday | null): CartGroup {
  const found = new Map((today?.lineas ?? []).map((line) => [lineKey(line), line]));
  const lineas = asked.lineas.map((line): CartLineShown => {
    const now = found.get(lineKey(line));
    if (!now) return { ...line, estado: 'NO_SE_VENDE' };
    return now.cantidad < line.cantidad ? { ...now, bajo: true } : now;
  });
  if (!today) return { ...asked, lineas, hoy: null, cargando: false };
  return { ...groupOf(today), lineas };
}

export const byName = (groups: CartGroup[]) => [...groups].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));

const available = (line: CartLineToday) => line.estado === 'OK';

/** Whether it can be paid as it is: answered, everything on sale, and a store that charges online. */
export const payable = ({ hoy, cargando, lineas }: CartGroup) =>
  !cargando && hoy !== null && hoy.noCobra === null && lineas.length > 0 && lineas.every(available);

/** What can be bought today, in money. */
export const groupTotal = ({ lineas }: Pick<CartGroup, 'lineas'>) =>
  lineas.filter(available).reduce((sum, line) => sum + Number(line.precio) * line.cantidad, 0);

/** How many more of this line fit: a bottle and a pack draw on the same stock. */
export function roomFor(line: CartLineToday, lineas: readonly CartLineToday[]): number {
  const taken = lineas
    .filter((other) => other.productoId === line.productoId && available(other))
    .reduce((sum, other) => sum + other.cantidad * other.factor, 0);
  return Math.floor((line.stock - taken) / line.factor + 1e-6);
}

/** What the customer should know about a line; null when there is nothing to say. */
export function lineNotice(line: CartLineShown): string | null {
  if (line.estado === 'NO_SE_VENDE') return 'Ya no está a la venta';
  if (line.estado === 'SIN_STOCK') return 'Sin stock';
  // Lowered to what is left, so its own quantity says it.
  if (line.bajo) return line.cantidad === 1 ? 'Solo queda 1' : `Solo quedan ${line.cantidad}`;
  const left = Math.floor(line.stock / line.factor);
  if (left > FEW_LEFT) return null;
  return left === 1 ? 'Queda 1' : `Quedan ${left}`;
}

export function deliveryText({ envio, retiro }: CartStoreToday['entrega']): string | null {
  if (envio && retiro) return 'Envío o retiro en el local';
  if (envio) return 'Con envío';
  return retiro ? 'Retiro en el local' : null;
}

/** Where paying a store starts: its own page, with this cart, once it knows who buys. */
export function payHref(slug: string, signedIn: boolean): string {
  const enter = `/tienda/${encodeURIComponent(slug)}/cuenta/comprador?volver=carrito`;
  return signedIn ? enter : `/es/auth/login?redirectTo=${encodeURIComponent(enter)}`;
}
