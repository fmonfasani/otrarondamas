/** Pure helpers of the counter sale screen (Ventas / POS), wired to /ventas on the API. */
import { allows, type ViewerLike } from './viewer';
import { formatMoney, parseArsNumber } from './format';

export type SearchProduct = {
  id: string;
  nombre: string;
  codigoInterno: string | null;
  precioMinorista: string;
  /** OR-B4-046 §4.4 (stage C3): what the counter charges today, with an offer in force. */
  precioVenta?: string;
  oferta?: { id: string; nombre: string; hasta: string } | null;
  unidadBase: string | null;
  stockDisponible: number;
  /** F1d: the presentations it is sold in, at the counter's price of one. */
  presentaciones?: CounterPresentation[];
  /** F1d: the search was this presentation's barcode (the pack was scanned). */
  presentacionEscaneada?: string | null;
};

export type CounterPresentation = { id: string; nombre: string; factor: number; codigoBarras: string | null; precioVenta: string };

/** The price the counter charges today: the offer's when there is one, else the list price. */
export const counterPrice = (product: SearchProduct) => String(product.precioVenta ?? product.precioMinorista);

/** One line of the sale being built. Prices shown here are only a preview: the API prices it. */
export type SaleLine = {
  productoId: string;
  nombre: string;
  precio: string;
  cantidad: number;
  stock: number;
  /** F1d: a pack line counts packs; `factor` units each, `precio` is one pack. */
  presentacionId?: string | null;
  presentacion?: string | null;
  factor?: number;
  /** D-SAL-06: a manual discount in pesos off the whole line, with its reason. */
  descuento?: string;
  motivo?: string;
};

/** The same product in another presentation is another line. */
export const saleLineKey = (line: { productoId: string; presentacionId?: string | null }) => `${line.productoId}|${line.presentacionId ?? ''}`;

/**
 * Whether one more of this line fits, counting every line of the product in units: a pack needs
 * its whole factor left; a unit line, as before, any stock left (kilos may end in a fraction).
 */
export function canAddOne(lines: SaleLine[], line: SaleLine): boolean {
  const used = lines.filter((l) => l.productoId === line.productoId).reduce((sum, l) => sum + l.cantidad * (l.factor ?? 1), 0);
  const left = line.stock - used;
  return line.presentacionId ? left + 1e-9 >= (line.factor ?? 1) : left > 0;
}

/** The JSON items the sale form sends (no prices: the API prices it). */
export const saleItemsJson = (lines: SaleLine[]) =>
  JSON.stringify(
    lines.map(({ productoId, nombre, cantidad, presentacionId, descuento, motivo }) => {
      const discount = lineDiscount(descuento);
      return {
        productoId,
        nombre,
        cantidad,
        ...(presentacionId ? { presentacionId } : {}),
        ...(discount > 0 ? { descuentoItem: discount, motivoDescuento: (motivo ?? '').trim() } : {}),
      };
    }),
  );

/** D-SAL-06: the typed discount in pesos ("1.500,5" or "1500.5"), 0 when empty or not a number. */
export function lineDiscount(value: string | undefined): number {
  const n = parseArsNumber(value ?? '');
  return n === null || Number.isNaN(n) || n <= 0 ? 0 : round2(n);
}

/** D-SAL-06: who may change the manual-discount cap (SALES_ADJUST). The API decides anyway. */
export const canSetDiscountCap = (viewer: ViewerLike) => allows(viewer, 'SALES_ADJUST', ['OWNER', 'ADMIN']);

/** D-SAL-06: the cap as typed in Ajustes, a percentage from 0 to 100 with up to 2 decimals; null when invalid. */
export function discountCapFrom(raw: FormDataEntryValue | null): number | null {
  const text = String(raw ?? '').trim();
  const n = text === '' ? 0 : parseArsNumber(text);
  if (n === null || Number.isNaN(n) || n < 0 || n > 100) return null;
  return round2(n);
}

export const PAYMENT_METHODS = [
  { value: 'efectivo', label: 'Efectivo' },
  { value: 'transferencia', label: 'Transferencia' },
  { value: 'QR', label: 'QR / billetera' },
  // D-PAY-15: debit and credit are two methods, charged on the business's own card terminal.
  { value: 'tarjeta_debito', label: 'Débito' },
  { value: 'tarjeta_credito', label: 'Crédito' },
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number]['value'];

export const isCardMethod = (medio: string) => medio === 'tarjeta_debito' || medio === 'tarjeta_credito';

/** D-PAY-16: a card payment carries the terminal's receipt number; transfer and QR, the operation number. */
export const referenceLabel = (medio: string) => (isCardMethod(medio) ? 'N.º de cupón' : 'N.º de operación');

export const COLLECTION_STATES: Record<string, { label: string; tone: string }> = {
  COBRADA: { label: 'Cobrada', tone: 'success' },
  PARCIAL: { label: 'Cobro parcial', tone: 'warning' },
  PENDIENTE: { label: 'Sin cobrar', tone: 'danger' },
};

/** The collection-state filter of the sales lists (Historial and today's sales in Ventas). */
export const COLLECTION_OPTIONS = [
  { value: '', label: 'Todos los cobros' },
  { value: 'PENDIENTE', label: 'Sin cobrar' },
  { value: 'PARCIAL', label: 'Cobro parcial' },
  { value: 'COBRADA', label: 'Cobrada' },
];

/** Sales in one collection state; an empty or unknown state keeps them all. */
export function byCollectionState<T extends { estadoCobro: string }>(sales: readonly T[], estado: string): T[] {
  if (!COLLECTION_OPTIONS.some((option) => option.value && option.value === estado)) return [...sales];
  return sales.filter((sale) => sale.estadoCobro === estado);
}

/**
 * D-SAL-08: until electronic invoicing (ARCA) exists every sale waits for its receipt, to be
 * issued in a batch later. Nothing to say when there are none (or the count did not load).
 */
export function pendingReceiptsText(count: number | null | undefined): string | null {
  if (!count || count <= 0) return null;
  const sales = count === 1 ? '1 venta' : `${count.toLocaleString('es-AR')} ventas`;
  return `${sales} sin factura: se van a poder emitir juntas cuando esté la facturación electrónica.`;
}

/** D-SAL-09: derived from processed returns; SIN_DEVOLUCION shows nothing. */
export const RETURN_STATES: Record<string, { label: string; tone: string }> = {
  PARCIALMENTE_DEVUELTA: { label: 'Devuelta en parte', tone: 'warning' },
  DEVUELTA: { label: 'Devuelta', tone: 'muted' },
};

const MAX_LINES = 100;
const round2 = (n: number) => Math.round(n * 100) / 100;

/** Reads the parsed number of an "es-AR" money/quantity field ("1.234,5" or "1234.5"). */
export function parseNumber(value: FormDataEntryValue | null): number | null {
  const n = parseArsNumber(value);
  return n === null || Number.isNaN(n) ? null : n;
}

/** The sale lines a form sent (JSON); null when malformed. Quantities may be fractional (kg). */
type ParsedLine = { productoId: string; cantidad: number; presentacionId?: string; descuentoItem?: number; motivoDescuento?: string };

export function parseSaleLines(raw: FormDataEntryValue | null): ParsedLine[] | null {
  let value: unknown;
  try {
    value = JSON.parse(String(raw ?? '[]'));
  } catch {
    return null;
  }
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_LINES) return null;
  const items: ParsedLine[] = [];
  for (const entry of value) {
    const { productoId, cantidad, presentacionId, descuentoItem, motivoDescuento } = (entry ?? {}) as Record<string, unknown>;
    if (typeof productoId !== 'string' || !productoId) return null;
    if (typeof cantidad !== 'number' || !Number.isFinite(cantidad) || cantidad <= 0) return null;
    if (presentacionId !== undefined && presentacionId !== null && (typeof presentacionId !== 'string' || !presentacionId)) return null;
    if (descuentoItem !== undefined && (typeof descuentoItem !== 'number' || !Number.isFinite(descuentoItem) || descuentoItem < 0)) return null;
    const item: ParsedLine = { productoId, cantidad: Math.round(cantidad * 1000) / 1000 };
    if (typeof presentacionId === 'string') item.presentacionId = presentacionId;
    // D-SAL-06: the API asks for the reason and checks the discount against the line and the cap.
    if (typeof descuentoItem === 'number' && descuentoItem > 0) {
      item.descuentoItem = round2(descuentoItem);
      item.motivoDescuento = typeof motivoDescuento === 'string' ? motivoDescuento.trim().slice(0, 200) : '';
    }
    items.push(item);
  }
  return items;
}

/** Adds one unit, or one of the presentation when given (F1d), never past the stock in units. */
export function addLine(lines: SaleLine[], product: SearchProduct, presentation?: CounterPresentation | null): SaleLine[] {
  const fresh: SaleLine = presentation
    ? { productoId: product.id, nombre: product.nombre, precio: presentation.precioVenta, cantidad: 1, stock: product.stockDisponible, presentacionId: presentation.id, presentacion: presentation.nombre, factor: presentation.factor }
    : { productoId: product.id, nombre: product.nombre, precio: counterPrice(product), cantidad: 1, stock: product.stockDisponible };
  const key = saleLineKey(fresh);
  const existing = lines.find((line) => saleLineKey(line) === key);
  // A unit line is not capped here (as before; the API checks the stock): only a pack needs room.
  if (fresh.presentacionId && !canAddOne(lines, existing ?? fresh)) return lines;
  if (existing) return lines.map((line) => (saleLineKey(line) === key ? { ...line, cantidad: line.cantidad + 1 } : line));
  return [...lines, fresh];
}

/** One line of the API's quote (OR-B4-051): what it costs and which discount won. */
export type QuoteLine = {
  productoId: string;
  cantidad: string;
  subtotal: string;
  origenPrecio?: string | null;
  /** F1c: the line's presentation and how many of it (cantidad is in units). */
  presentacionId?: string | null;
  cantidadPresentacion?: string | null;
};

const ORIGIN_LABELS: Record<string, string> = {
  DESCUENTO_PRODUCTO: 'Descuento',
  OFERTA: 'Oferta',
  MAYORISTA: 'Mayorista',
  MEDIO_PAGO: 'Por medio de pago',
  FIDELIZACION: 'Cliente frecuente',
};

/** The price of a line as the API quoted it, with the reason, or null while there is no quote for it. */
export function quotedLine(line: SaleLine, quote: QuoteLine[] | undefined): { unit: number; total: number; reason: string | null } | null {
  const q = quote?.find((l) =>
    line.presentacionId
      ? l.productoId === line.productoId && l.presentacionId === line.presentacionId && Number(l.cantidadPresentacion) === line.cantidad
      : l.productoId === line.productoId && !l.presentacionId && Number(l.cantidad) === line.cantidad,
  );
  if (!q) return null;
  const total = Number(q.subtotal);
  return { unit: Math.round((total / line.cantidad) * 100) / 100, total, reason: ORIGIN_LABELS[q.origenPrecio ?? ''] ?? null };
}

export const previewTotal = (lines: SaleLine[]) => round2(lines.reduce((sum, l) => sum + Number(l.precio) * l.cantidad, 0));

export type PaymentInput =
  | { ok: true; medio: PaymentMethod; monto: number; montoRecibido?: number; referencia?: string }
  | { ok: false; message: string };

/** The payment to register for `total` (the API's total), from the sale form. */
export function paymentFrom(form: FormData, total: number): PaymentInput {
  const medio = String(form.get('medio') ?? '') as PaymentMethod;
  if (!PAYMENT_METHODS.some((m) => m.value === medio)) return { ok: false, message: 'Elegí cómo paga el cliente.' };
  if (medio === 'efectivo') {
    const received = parseNumber(form.get('recibido'));
    if (received === null) return { ok: true, medio, monto: total };
    if (received < total) return { ok: false, message: 'Lo que entrega el cliente no alcanza para el total.' };
    return { ok: true, medio, monto: total, montoRecibido: round2(received) };
  }
  // D-PAY-07: a transfer or QR payment always carries its operation number, so it can be traced.
  // D-PAY-16: a card payment, the terminal's receipt number (cupón).
  const referencia = String(form.get('referencia') ?? '').trim();
  const card = isCardMethod(medio);
  if (referencia.length < 3) {
    return { ok: false, message: card ? 'Cargá el N.º de cupón del posnet.' : 'Cargá el N.º de operación de la transferencia o el QR.' };
  }
  if (referencia.length > 100) return { ok: false, message: `El ${referenceLabel(medio)} es demasiado largo (máximo 100 caracteres).` };
  return { ok: true, medio, monto: total, referencia };
}

/** OR-B4-081: the «Lo paga después» choice of the sale screen. It is not a payment method. */
export const PAY_LATER = 'despues';

export type LaterInput = { ok: true; payment: Extract<PaymentInput, { ok: true }> | null } | { ok: false; message: string };

/**
 * OR-B4-081: a sale the customer pays later. It needs a known customer, and may take part of the
 * money now (`adelanto`, paid by `medioAdelanto`); the rest stays in their current account.
 */
export function laterPaymentFrom(form: FormData, total: number): LaterInput {
  if (!String(form.get('clienteId') ?? '')) return { ok: false, message: 'Para que lo pague después, elegí el cliente.' };
  const typed = String(form.get('adelanto') ?? '').trim();
  const advance = typed ? parseNumber(typed) : 0;
  if (advance === null || advance < 0) return { ok: false, message: 'Escribí cuánto deja ahora, en números.' };
  if (advance === 0) return { ok: true, payment: null };
  if (round2(advance) >= total) return { ok: false, message: 'Si paga todo ahora, elegí cómo paga en lugar de «Lo paga después».' };
  const now = new FormData();
  now.set('medio', String(form.get('medioAdelanto') ?? ''));
  now.set('referencia', String(form.get('referencia') ?? ''));
  const payment = paymentFrom(now, round2(advance));
  return payment.ok ? { ok: true, payment } : payment;
}

/** The JSON body of POST /ventas/:id/pagos for a valid payment. */
/**
 * POST /ventas/:id/pagos body. `idempotencyKey`: the same key again (double click, retry)
 * gets back the first payment instead of charging twice.
 */
export function paymentBody(payment: Extract<PaymentInput, { ok: true }>, idempotencyKey?: string) {
  return {
    ...(idempotencyKey ? { idempotencyKey } : {}),
    medio: payment.medio,
    monto: payment.monto,
    ...(payment.montoRecibido === undefined ? {} : { montoRecibido: payment.montoRecibido }),
    ...(payment.referencia ? { referencia: payment.referencia } : {}),
  };
}

/** Change to give back in cash; null while what was handed over is unknown or short. */
export function changeFor(total: number, received: number | null): number | null {
  if (received === null || received < total) return null;
  return round2(received - total);
}

const CODES: Record<string, string> = {
  CAJA_CERRADA: 'La caja está cerrada. Abrila en Caja para cobrar en efectivo.',
  // D-SAL-05: what is left owed needs a known customer.
  VENTA_CON_SALDO_REQUIERE_CLIENTE: 'Para dejar saldo pendiente elegí el cliente; si es consumidor final, cobrá el total.',
  MEDIO_PAGO_DEL_DESCUENTO: 'Esta venta tiene el descuento de un medio de pago: cobrala con ese medio.',
  PAGO_EXCEDE_SALDO: 'El pago supera lo que falta cobrar.',
  MONTO_RECIBIDO_INSUFICIENTE: 'Lo que entrega el cliente no alcanza para el total.',
  // OR-B4-082: the customer's credit rule.
  FIADO_SUSPENDIDO: 'Ese cliente tiene la cuenta suspendida: no se le fía hasta que se la habilite de nuevo.',
  CUPON_REQUERIDO: 'Cargá el N.º de cupón del posnet.',
  PRODUCTO_NO_ENCONTRADO: 'Uno de los productos ya no existe.',
  PRODUCTO_INACTIVO: 'Uno de los productos está desactivado.',
  CLIENTE_NO_ENCONTRADO: 'Ese cliente no está disponible.',
  DESCUENTO_NO_AUTORIZADO: 'No se pueden aplicar descuentos manuales.',
  VENTA_ANULADA: 'La venta está anulada.',
  ANULACION_FUERA_DE_PLAZO: 'Solo se puede anular el mismo día. Para corregirla, registrá una devolución.',
  VENTA_DE_PEDIDO: 'Esta venta viene de un pedido entregado: se corrige con una devolución.',
  VENTA_CON_DEVOLUCION: 'Esta venta ya tiene una devolución: no se puede anular.',
  MOTIVO_DESCUENTO_REQUERIDO: 'Escribí el motivo de cada descuento (al menos 3 letras).',
  DESCUENTO_EXCEDE_LINEA: 'El descuento no puede ser mayor que lo que vale la línea.',
  DESCUENTO_REQUIERE_AUTORIZACION: 'El descuento pasa el tope del negocio: tiene que autorizarlo el Dueño, un Administrador o el Encargado.',
  AUTORIZACION_INVALIDA: 'El email o la clave de quien autoriza no son correctos.',
  IDEMPOTENCY_KEY_REUSED: 'Ese cobro ya se usó en otra venta. Recargá la página e intentá de nuevo.',
};

/** The API's answer, in words for the person at the counter (codes and product ids translated). */
export function saleErrorMessage(message: string, lines: Array<{ productoId: string; nombre: string }> = []): string {
  if (CODES[message]) return CODES[message];
  const stock = /Stock insuficiente para el producto ([\w-]+): disponible ([\d.]+)/.exec(message);
  if (stock) {
    const name = lines.find((l) => l.productoId === stock[1])?.nombre ?? 'un producto';
    return `No hay stock suficiente de ${name}: quedan ${Number(stock[2])}.`;
  }
  const over = /^FIADO_SUPERA_DISPONIBLE:([\d.]+)$/.exec(message);
  if (over) {
    return Number(over[1]) > 0
      ? `Ese cliente puede llevar hasta ${formatMoney(over[1])} sin pagar. Que deje algo ahora.`
      : 'Ese cliente no puede llevar más sin pagar. Que pague una parte de lo que debe primero.';
  }
  return message;
}

/** "#00000012" as the API formats it, or the short id when the sale has no number. */
export const saleNumber = (sale: { numeroFormateado?: string | null; id: string }) =>
  sale.numeroFormateado ?? `#${sale.id.slice(0, 8)}`;

/** Start of today in Buenos Aires, as an ISO instant (for "today's sales"). */
export function startOfTodayBA(now = new Date()): string {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(now);
  return new Date(`${day}T00:00:00-03:00`).toISOString();
}

/** Today's numbers for the Ventas cards: how many, billed, collected, still owed and the average ticket. */
export function salesKpis(sales: ReadonlyArray<{ total: string; saldo: string }>) {
  const billed = sales.reduce((sum, sale) => sum + Number(sale.total || 0), 0);
  const pending = sales.reduce((sum, sale) => sum + Math.max(0, Number(sale.saldo || 0)), 0);
  return {
    count: sales.length,
    billed,
    pending,
    collected: Math.max(0, billed - pending),
    average: sales.length ? billed / sales.length : 0,
  };
}

/** The calendar day in Argentina, YYYY-MM-DD. */
const dayBA = (at: Date) => at.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

/** D-SAL-02: who may void a sale (SALES_CANCEL in the role matrix). The API decides anyway. */
export const canVoidSales = (viewer: ViewerLike) => allows(viewer, 'SALES_CANCEL', ['OWNER', 'ADMIN']);

/** D-SAL-02: a counter sale standing, made today in Argentina, without an order behind it. */
export function voidableToday(
  sale: { estado?: string; createdAt: string; Pedido?: { id: string } | null },
  now = new Date(),
): boolean {
  if (sale.estado === 'ANULADA' || sale.Pedido) return false;
  return dayBA(new Date(sale.createdAt)) === dayBA(now);
}
