import type { Ajuste } from '~/utils/photo-adjust';

/** Pure helpers of the per-Business store (/tienda/:slug). */

export type StoreProduct = {
  productoId: string;
  nombre: string;
  codigoInterno?: string | null;
  unidadBase?: string | null;
  precio: string;
  precioSinDescuento?: string | null;
  descuentoPorcentaje?: number | null;
  /** OR-B4-046: featured products come first and carry a mark. */
  destacado?: boolean;
  /** Its first photo (OR-B4-046 rule 12), if it has any. */
  foto?: string | null;
  /** SSD-CAT-FOTO-001 §24.3: that photo's adjustment, applied when shown; older APIs leave it out. */
  fotoAjuste?: Ajuste | null;
  /** OR-B4-046 §4.4 (stage C3): the offer that sets today's price, and when it ends. */
  oferta?: { id: string; nombre: string; hasta: string } | null;
  disponible: boolean;
  stockTotal: number;
};

/**
 * The last day of an offer, as the customer reads it («hasta el 30/11»). The API keeps the end as
 * the next midnight in Argentina, so the last day is the moment before it.
 */
export function offerUntil(hasta: string): string {
  const last = new Date(new Date(hasta).getTime() - 1);
  const day = new Intl.DateTimeFormat('es-AR', { day: '2-digit', month: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' }).format(last);
  return `hasta el ${day}`;
}

/**
 * One line of the cart, kept the same in the browser and when read back from the server. F1d: a
 * line can be a presentation (pack x6…); then `cantidad` counts packs, `precio` is one pack and
 * `factor` how many units each holds.
 */
export type CartLine = {
  productoId: string;
  nombre: string;
  precio: string;
  cantidad: number;
  presentacionId?: string | null;
  presentacion?: string | null;
  factor?: number;
  /** Its photo and the name of its store, to show the line before the store answers. */
  foto?: string | null;
  tienda?: string;
  /** Added with «+» without seeing the cart: these add to what the account already has. */
  sumar?: boolean;
};

/** F1d — a presentation as the product page offers it. */
export type StorePresentation = { presentacionId: string; nombre: string; factor: number; precio: string; disponible: boolean };

/** The same product in another presentation is another line. */
export const lineKey = (line: { productoId: string; presentacionId?: string | null }) => `${line.productoId}|${line.presentacionId ?? ''}`;
/** Units of the product the line takes from stock. */
export const baseUnits = (line: CartLine) => line.cantidad * (line.factor ?? 1);

export type ServerCart = {
  id: string;
  CartItem?: Array<{
    productoId: string;
    cantidad: string | number;
    /** F1c: the presentation of the line, its name and how many of it (cantidad is in units). */
    presentacionId?: string | null;
    presentacion?: string | null;
    cantidadPresentacion?: number | null;
    factor?: string | number | null;
    Producto?: { nombre?: string; precioMinorista?: string | number } | null;
    /** Stage C3: the price the store charges today (discount or offer), when the API sends it. */
    precio?: string | number | null;
  }>;
};

/** Lines a store's cart holds, as the API checks them. */
export const MAX_LINES = 50;

/** Lines of the customer's cart on the server. */
export function linesFromServer(cart: ServerCart | null | undefined): CartLine[] {
  return (cart?.CartItem ?? []).map((item) => {
    const line: CartLine = {
      productoId: item.productoId,
      nombre: item.Producto?.nombre ?? 'Producto',
      precio: String(item.precio ?? item.Producto?.precioMinorista ?? '0'),
      cantidad: Number(item.cantidad),
    };
    if (!item.presentacionId) return line;
    const packs = Number(item.cantidadPresentacion ?? 0);
    return {
      ...line,
      presentacionId: item.presentacionId,
      presentacion: item.presentacion ?? null,
      cantidad: packs,
      factor: packs > 0 ? Number(item.cantidad) / packs : Number(item.factor ?? 1),
    };
  });
}

/**
 * The cart of a store: what the account has saved, with what this browser holds on top. A line of
 * the browser is the quantity the customer last saw, so it wins for the same product; one added
 * with «+», without seeing the cart, adds to it (OR-B4-063).
 */
export function mergeCarts(browser: CartLine[], server: CartLine[]): CartLine[] {
  const merged = new Map(server.map((line) => [lineKey(line), line]));
  for (const { sumar, ...line } of browser) {
    const saved = sumar ? (merged.get(lineKey(line))?.cantidad ?? 0) : 0;
    merged.set(lineKey(line), { ...line, cantidad: saved + line.cantidad });
  }
  return [...merged.values()];
}

/** Updates the price/name of saved lines with what the catalog shows now. */
export function withCatalogPrices(lines: CartLine[], products: StoreProduct[]): CartLine[] {
  const byId = new Map(products.map((p) => [p.productoId, p]));
  return lines.map((line) => {
    const product = byId.get(line.productoId);
    if (!product) return line;
    // The listing only knows the unit price; a pack keeps the price the product page showed.
    return line.presentacionId ? { ...line, nombre: product.nombre } : { ...line, nombre: product.nombre, precio: product.precio };
  });
}

/** One of this product, or one of the presentation when given, as a line of the cart. */
export function newLine({ productoId, nombre, precio, foto }: StoreProduct, presentation?: StorePresentation | null): CartLine {
  const line: CartLine = { productoId, nombre, precio, cantidad: 1, foto };
  if (!presentation) return line;
  return { ...line, precio: presentation.precio, presentacionId: presentation.presentacionId, presentacion: presentation.nombre, factor: presentation.factor };
}

/** Adds one unit, or one of the presentation when given; never past the product's stock. */
export function addToCart(lines: CartLine[], product: StoreProduct, presentation?: StorePresentation | null): CartLine[] {
  const fresh = newLine(product, presentation);
  const key = lineKey(fresh);
  const usedElsewhere = lines.filter((line) => line.productoId === product.productoId && lineKey(line) !== key).reduce((sum, line) => sum + baseUnits(line), 0);
  const factor = fresh.factor ?? 1;
  const max = Math.floor((product.stockTotal - usedElsewhere) / factor);
  if (!lines.some((line) => lineKey(line) === key)) return max >= 1 ? [...lines, fresh] : lines;
  return lines.map((line) => (lineKey(line) === key ? { ...line, cantidad: Math.max(Math.min(line.cantidad + 1, max), line.cantidad) } : line));
}

/** `key` is the line's {@link lineKey}. */
export function setQuantity(lines: CartLine[], key: string, cantidad: number): CartLine[] {
  return lines.map((line) => (lineKey(line) === key ? { ...line, cantidad } : line)).filter((line) => line.cantidad > 0);
}

/**
 * P04-V03 — one line of the order draft as the customer reviews it: the catalog on screen adds the
 * photo, the price before a discount and how many are left. A product not on screen shows just
 * its saved name and price.
 */
export type DraftLine = CartLine & {
  foto: string | null;
  antes: number | null;
  stock: number | null;
  /** «Quedan 3» when few are left, «Sin stock suficiente» when it asks for more than there is. */
  aviso: string | null;
  importe: number;
};

export const FEW_LEFT = 5;

export function draftLines(lines: CartLine[], products: StoreProduct[]): DraftLine[] {
  const byId = new Map(products.map((p) => [p.productoId, p]));
  return lines.map((line) => {
    const product = byId.get(line.productoId);
    const stock = product ? product.stockTotal : null;
    const before = product?.precioSinDescuento ? Number(product.precioSinDescuento) : null;
    let aviso: string | null = null;
    const units = lines.filter((other) => other.productoId === line.productoId).reduce((sum, other) => sum + baseUnits(other), 0);
    if (product && (!product.disponible || units > product.stockTotal)) aviso = 'Sin stock suficiente';
    else if (stock !== null && stock <= FEW_LEFT) aviso = stock === 1 ? 'Queda 1' : `Quedan ${stock}`;
    return {
      ...line,
      foto: product?.foto ?? null,
      antes: !line.presentacionId && before && before > Number(line.precio) ? before : null,
      stock,
      aviso,
      importe: Number(line.precio) * line.cantidad,
    };
  });
}

/** P04-V03 — what the discounts save on the whole draft (price before minus today's price). */
export const draftSavings = (lines: DraftLine[]) =>
  lines.reduce((sum, line) => sum + (line.antes ? (line.antes - Number(line.precio)) * line.cantidad : 0), 0);

export const cartTotal = (lines: CartLine[]) => lines.reduce((sum, line) => sum + Number(line.precio) * line.cantidad, 0);
export const cartCount = (lines: CartLine[]) => lines.reduce((sum, line) => sum + line.cantidad, 0);

export type CartItemInput = { productoId: string; cantidad: number; presentacionId?: string };

/**
 * Reads the items a form sent (JSON of {productoId, cantidad, presentacionId?}); null when
 * malformed. Prices are never read from the browser: the API takes them from the catalog.
 */
export function parseItems(raw: FormDataEntryValue | null): CartItemInput[] | null {
  let value: unknown;
  try {
    value = JSON.parse(typeof raw === 'string' ? raw : '[]');
  } catch {
    return null;
  }
  if (!Array.isArray(value) || value.length > MAX_LINES) return null;
  const items: CartItemInput[] = [];
  for (const entry of value) {
    const { productoId, cantidad, presentacionId } = (entry ?? {}) as { productoId?: unknown; cantidad?: unknown; presentacionId?: unknown };
    if (typeof productoId !== 'string' || !productoId) return null;
    if (typeof cantidad !== 'number' || !Number.isInteger(cantidad) || cantidad < 1) return null;
    if (presentacionId !== undefined && presentacionId !== null && (typeof presentacionId !== 'string' || !presentacionId)) return null;
    items.push(typeof presentacionId === 'string' ? { productoId, cantidad, presentacionId } : { productoId, cantidad });
  }
  return items;
}

/** The items of a cart as a form sends them; the other side of {@link parseItems}. */
export const itemsJson = (lines: CartLine[]) =>
  JSON.stringify(lines.map(({ productoId, cantidad, presentacionId }) => (presentacionId ? { productoId, cantidad, presentacionId } : { productoId, cantidad })));

/** Saves the cart of a store in the account of the customer signed in there. */
export async function saveStoreCart(slug: string, lines: CartLine[]) {
  const response = await fetch(`/tienda/${encodeURIComponent(slug)}/carrito`, {
    method: 'POST',
    body: new URLSearchParams({ items: itemsJson(lines) }),
    keepalive: true,
  });
  if (!response.ok) throw new Error(`Cart ${response.status}`);
}

/** Up to two initials for the store's mark ("Otra Ronda Más" → "OR"). */
export function storeMark(nombre: string): string {
  const words = nombre.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

/** Order states after the Business confirmed it: from here it can be paid online (OR-B4-032). */
const PAYABLE_STATES = new Set(['CONFIRMADO', 'EN_PREPARACION', 'LISTO', 'ASIGNADO', 'EN_CAMINO', 'ENTREGADO', 'PARCIALMENTE_ENTREGADO']);

/**
 * What the customer can do about paying an order online: pay the rest, wait for the
 * Business to confirm it, or nothing (paid, cancelled, or the store takes no online payments).
 */
export function paymentOf(order: { estado: string; total: string; pagado?: string }, pagosOnline: boolean) {
  const remaining = Math.round((Number(order.total) - Number(order.pagado ?? 0)) * 100) / 100;
  if (remaining <= 0) return { kind: 'paid' as const, remaining: 0 };
  if (!pagosOnline || order.estado === 'CANCELADO') return { kind: 'none' as const, remaining };
  if (PAYABLE_STATES.has(order.estado)) return { kind: 'pay' as const, remaining };
  return { kind: 'wait' as const, remaining };
}

/** Message after coming back from Mercado Pago (?pago=...). The webhook is what records it. */
export const PAYMENT_RETURN: Record<string, { ok: boolean; text: string }> = {
  aprobado: { ok: true, text: '¡Gracias! Mercado Pago aprobó tu pago. Puede tardar unos segundos en verse acá.' },
  pendiente: { ok: true, text: 'Tu pago quedó pendiente en Mercado Pago. Te avisamos acá cuando se acredite.' },
  rechazado: { ok: false, text: 'Mercado Pago no aprobó el pago. Podés intentar de nuevo con otro medio.' },
};

/**
 * OR-B4-055 — `volver=pagar:<checkout>`: after signing in, back to pay that checkout. Only an id
 * (a UUID), never a URL taken from the request.
 */
export function checkoutToPay(volver: string | null): string | null {
  const match = /^pagar:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(volver ?? '');
  return match ? match[1] : null;
}
