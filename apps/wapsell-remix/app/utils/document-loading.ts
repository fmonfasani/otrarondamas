import { parseArsNumber } from './format';
import { footBody, footFromReading, type FiscalFoot, type ReadFoot } from '~/utils/fiscal-foot';
import { parseDocumentNumber } from './inventory';

/**
 * SSD-PROC-DOC-001 stage E1 (DOC-V02, DOC-V03): loading a supplier's invoice or delivery note in
 * one step. Pure rules of the panel: the API checks everything again.
 */

/** D-DOC-14: «PEDIDO» (an order or quote from the supplier) creates an issued purchase order only. */
export type LoadKind = 'FACTURA' | 'REMITO' | 'PEDIDO';

export const LETTERS = ['A', 'B', 'C', 'M', 'E', 'X'] as const;

/** A product as the matcher returns it. */
export interface MatchedProduct {
  id: string;
  nombre: string;
  codigoInterno: string;
  costo: string;
  controlaVencimiento: boolean;
}

/** D-DOC-11: a supplier's combo, mapped once to the products it brings. */
export interface MatchedCombo {
  id: string;
  codigo: string;
  descripcion: string;
  componentes: Array<{ producto: MatchedProduct; cantidad: number }>;
}

export interface MatchResult {
  producto: MatchedProduct | null;
  /** Plan v2 stage D: DESCRIPCION_PROVEEDOR = the description this supplier's documents taught. */
  via: 'CODIGO_PROVEEDOR' | 'CODIGO_BARRAS' | 'DESCRIPCION_PROVEEDOR' | 'COMBO' | null;
  sugerencias: MatchedProduct[];
  /** Plan v2 stage D: the learned code came with another description: it may be another product. */
  aviso?: string | null;
  /** D-DOC-11: the line's code is one of the supplier's combos. */
  combo?: MatchedCombo | null;
}

/** What the ARCA QR said (D-DOC-05). */
export interface QrReading {
  encabezado: {
    cuit: string;
    fecha: string;
    puntoVenta: number;
    numero: number;
    tipo: 'FACTURA' | 'NOTA_CREDITO' | 'NOTA_DEBITO';
    letra: string;
    importe: number;
    cae: string;
    receptorDocumento?: string | null;
  };
  /** Plan v2 stage A: whether it is made out to the Business, another CUIT, or nothing to compare. */
  receptor?: ReceiverStatus;
  proveedor: { id: string; nombre: string; activo: boolean } | null;
  repetido: { id: string; fecha: string } | null;
}

export type ReceiverStatus = 'NEGOCIO' | 'OTRO' | 'SIN_DATO';

/** One line of the document as the person types it (strings, as the inputs hold them). */
export interface DraftLine {
  key: number;
  codigo: string;
  descripcion: string;
  productoId: string;
  cantidad: string;
  costo: string;
  recibido: string;
  vencimiento: string;
  /** D-DOC-03: the line's IVA rate, used when the prices are printed without IVA. */
  alicuota: string;
  sugerencias: MatchedProduct[];
  via: MatchResult['via'];
  /** Plan v2 stage D: why the match should be checked before confirming. */
  aviso?: string | null;
  /** E2: the quantity as the AI read it on the paper («0.010»), shown next to the one kept. */
  leido?: string;
  /** D-DOC-11: the combo this line came from («CMB-7»), shown beside it. */
  deCombo?: string;
  /** D-DOC-11: that combo's id, to delete it from the screen. */
  deComboId?: string;
  /** D-DOC-07: what that printed quantity means in each format, and the units in the supplier's box. */
  cantidades?: QuantityMeanings;
  porBulto?: number | null;
  /** The printed price was for the supplier's box and the cost is it split by the box. */
  precioPorBulto?: boolean;
  /** Internal taxes per base unit printed on the line (impuestos internos), added to its cost. */
  impuestoInterno?: string;
  /** Plan v2 stage I: the line as the AI read it, to count what the person corrected. */
  lectura?: ReadSnapshot;
}

/** What the AI read on a line: product, quantity and cost, as the inputs hold them. */
export interface ReadSnapshot {
  productoId: string;
  cantidad: string;
  costo: string;
}

export interface DraftHeader {
  proveedorId: string;
  compraId: string;
  tipo: LoadKind;
  letra: string;
  numero: string;
  fecha: string;
  vencimiento: string;
  importe: string;
  cae: string;
  /** When the CAE expires, as printed. */
  caeVencimiento: string;
  /** Plan v2 stage H: the day the goods arrived, when it was not today (blank is today). */
  recibidoEl?: string;
  /** The handwritten note it came from («Recibido el viernes»), to show beside it. */
  notaRecepcion?: string;
  /** The document's internal taxes (impuestos internos): cost of the goods, spread on the lines. */
  impuestosInternos: string;
  /** IVA, IIBB and other perceptions: owed with the document, not the goods' cost. */
  percepciones: string;
  /** Plan v2 stage E: the foot by IVA rate, untaxed, exempt and perceptions by kind. */
  pie?: FiscalFoot;
  sinAutorizacion: boolean;
  /** D-DOC-03: the line prices are printed without IVA (an «A» invoice usually). */
  preciosSinIva: boolean;
  motivo: string;
  notas: string;
  /**
   * Plan v2 stage A: the receiver's CUIT when the document is made out to someone else. Nothing is
   * refused for it (owner's ruling): the person says whether it goes into the inventory, and it is
   * kept with that note.
   */
  cuitTercero?: string;
  /** The person said it goes into the inventory anyway. */
  terceroConfirmado?: boolean;
}

/** The IVA rates a line can carry. */
export const IVA_RATES = ['21', '10.5', '27', '5', '2.5', '0'] as const;

/** D-DOC-03: how the business keeps costs; the API answers it from the Owner's dossier. */
export type CostRule = 'CON_IVA' | 'NETO';

/** DOC-V04: a product made from a document, still to review (unpublished). */
export interface ProductToReview {
  id: string;
  nombre: string;
  codigoInterno: string;
  costo: string;
  precioMinorista: string;
  publicado: boolean;
  createdAt: string;
  _count: { ProductoFoto: number };
}

export const emptyLine = (key: number): DraftLine => ({
  key,
  codigo: '',
  descripcion: '',
  productoId: '',
  cantidad: '',
  costo: '',
  recibido: '',
  vencimiento: '',
  alicuota: '21',
  sugerencias: [],
  via: null,
});

/** «0008-00010294», as printed. */
export function printedNumber(puntoVenta: number, numero: number) {
  return `${String(puntoVenta).padStart(4, '0')}-${String(numero).padStart(8, '0')}`;
}

/** A blank «Llegó» means all that was invoiced arrived. */
function receivedOf(line: Pick<DraftLine, 'cantidad' | 'recibido'>) {
  return line.recibido.trim() === '' ? parseArsNumber(line.cantidad) : parseArsNumber(line.recibido);
}

/** The price the document charges for a line, with IVA (D-DOC-03). */
function grossOf(line: Pick<DraftLine, 'costo' | 'alicuota'>, withoutIva: boolean) {
  const price = parseArsNumber(line.costo);
  if (price === null || Number.isNaN(price) || !withoutIva) return price;
  return price * (1 + Number(line.alicuota || '21') / 100);
}

/**
 * D-DOC-03: the cost that will be kept for a printed price, to show it before confirming. The
 * internal taxes per unit are cost under either rule, outside the IVA.
 */
export function keptCost(
  line: Pick<DraftLine, 'costo' | 'alicuota'>,
  withoutIva: boolean,
  rule: CostRule,
  internalTax = 0,
) {
  const gross = grossOf(line, withoutIva);
  if (gross === null || Number.isNaN(gross)) return null;
  const kept = (rule === 'NETO' ? gross / (1 + Number(line.alicuota || '21') / 100) : gross) + internalTax;
  return Math.round(kept * 10000) / 10000;
}

/** Plan v2 stage C (Owner, 2026-12-29: «sí, un 30% (editable)»): the default markup over cost. */
export const DEFAULT_MARKUP = 30;

/**
 * Plan v2 stage C: a sale price for a product made from the document when none is typed: the
 * cost with IVA (what a shelf price carries, under either IVA rule) plus the markup, to 2 decimals.
 * The product stays in «Nuevos para revisar», so the price is checked later.
 */
export function suggestedPrice(
  line: Pick<DraftLine, 'costo' | 'alicuota'>,
  withoutIva: boolean,
  internalTax = 0,
  markup = DEFAULT_MARKUP,
): number | null {
  const withIva = keptCost(line, withoutIva, 'CON_IVA', internalTax);
  if (withIva === null || withIva <= 0 || !Number.isFinite(markup) || markup < 0) return null;
  return Math.round(withIva * (1 + markup / 100) * 100) / 100;
}

/** Plan v2 stage C: the lines that still have no product but say what it is. */
export function linesWithoutProduct(lines: ReadonlyArray<DraftLine>): DraftLine[] {
  return lines.filter((l) => !l.productoId && (l.descripcion.trim() || l.codigo.trim()));
}

const typedNumber = (value: string | undefined) => {
  const n = parseArsNumber(value ?? '');
  return n === null || Number.isNaN(n) ? null : n;
};

/**
 * Internal taxes per base unit of each line, by key: the one printed on the line, and what the
 * document's total still has spread over the other lines by their net amount. It is a proposal of
 * how to split them when the invoice prints only the total; the person can type each line's.
 */
export function internalTaxes(
  header: Pick<DraftHeader, 'impuestosInternos'>,
  lines: ReadonlyArray<Pick<DraftLine, 'key' | 'cantidad' | 'costo' | 'impuestoInterno'>>,
): Map<number, number> {
  const taxes = new Map<number, number>();
  let own = 0;
  const rest: Array<{ key: number; cantidad: number; net: number }> = [];
  for (const line of lines) {
    const cantidad = typedNumber(line.cantidad);
    const costo = typedNumber(line.costo);
    const printed = typedNumber(line.impuestoInterno);
    if (printed !== null && printed > 0) {
      taxes.set(line.key, printed);
      own += printed * (cantidad ?? 0);
    } else if (cantidad && cantidad > 0 && costo && costo > 0) {
      rest.push({ key: line.key, cantidad, net: cantidad * costo });
    }
  }
  const left = (typedNumber(header.impuestosInternos) ?? 0) - own;
  const base = rest.reduce((sum, r) => sum + r.net, 0);
  if (left > 0.005 && base > 0) {
    for (const r of rest) taxes.set(r.key, Math.round(((left * r.net) / base / r.cantidad) * 10000) / 10000);
  }
  return taxes;
}

/** D-DOC-08: what was invoiced and did not arrive, at what the document charges for it. */
export function draftShortage(
  lines: ReadonlyArray<Pick<DraftLine, 'cantidad' | 'recibido' | 'costo'> & Partial<Pick<DraftLine, 'alicuota' | 'key'>>>,
  withoutIva = false,
  taxes: ReadonlyMap<number, number> = new Map(),
) {
  const total = lines.reduce((sum, line) => {
    const cantidad = parseArsNumber(line.cantidad);
    const recibido = receivedOf(line);
    const costo = grossOf({ costo: line.costo, alicuota: line.alicuota ?? '21' }, withoutIva);
    if (cantidad === null || recibido === null || costo === null) return sum;
    if ([cantidad, recibido, costo].some(Number.isNaN)) return sum;
    const tax = line.key === undefined ? 0 : (taxes.get(line.key) ?? 0);
    return sum + Math.max(cantidad - recibido, 0) * (costo + tax);
  }, 0);
  return Math.round(total * 100) / 100;
}

/** The lines' total with IVA, to compare with the document's total. */
export function draftTotal(
  lines: ReadonlyArray<Pick<DraftLine, 'cantidad' | 'costo'> & Partial<Pick<DraftLine, 'alicuota'>>>,
  withoutIva = false,
) {
  const total = lines.reduce((sum, line) => {
    const cantidad = parseArsNumber(line.cantidad);
    const costo = grossOf({ costo: line.costo, alicuota: line.alicuota ?? '21' }, withoutIva);
    return cantidad === null || costo === null || Number.isNaN(cantidad) || Number.isNaN(costo)
      ? sum
      : sum + cantidad * costo;
  }, 0);
  return Math.round(total * 100) / 100;
}

type Problem = { ok: false; message: string };
type LineBody = {
  productoId: string;
  codigoProveedor?: string;
  descripcionProveedor?: string;
  cantidad: number;
  costoUnitario: number;
  impuestoInterno?: number;
  alicuotaIva?: number;
  recibido: number;
  vencimiento?: string;
  cantidadTexto?: string;
  porBulto?: number;
};

/** A typed amount that is a number and not below `min` (`strict`: above it). */
function amount(value: string | null, min: number, strict: boolean): number | null {
  const n = parseArsNumber(value);
  if (n === null || Number.isNaN(n)) return null;
  return n > min || (!strict && n === min) ? n : null;
}

/** The header's fields, or what to fix first. */
function headerFields(header: DraftHeader) {
  if (!header.proveedorId) return { ok: false as const, message: 'Elegí el proveedor.' };
  const number = parseDocumentNumber(header.numero);
  if (!number) return { ok: false as const, message: 'Escribí el número como figura, por ejemplo 0008-00010294.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(header.fecha)) return { ok: false as const, message: 'Elegí la fecha del documento.' };
  const importe = amount(header.importe, 0, false);
  if (importe === null) return { ok: false as const, message: 'Escribí el total del documento.' };
  const cae = header.cae.replace(/\D/g, '');
  if (cae && cae.length !== 14) return { ok: false as const, message: 'El CAE tiene 14 números.' };
  const impuestosInternos = amount(header.impuestosInternos.trim() || '0', 0, false);
  if (impuestosInternos === null) return { ok: false as const, message: 'Revisá los impuestos internos.' };
  const percepciones = amount(header.percepciones.trim() || '0', 0, false);
  if (percepciones === null) return { ok: false as const, message: 'Revisá las percepciones.' };
  const motivo = header.motivo.trim();
  if (motivo && motivo.length < 3) return { ok: false as const, message: 'El motivo necesita al menos 3 letras.' };
  return { ok: true as const, number, importe, cae, motivo, impuestosInternos, percepciones };
}

function correctionsField(lines: ReadonlyArray<DraftLine>) {
  const n = readingCorrections(lines);
  return n === null ? {} : { correccionesLectura: Math.min(n, 500) };
}

/** One line's body, or what to fix in it (`n` is its number on screen). */
function lineBody(
  line: DraftLine,
  n: number,
  controlsExpiry: (productId: string) => boolean,
  tax = 0,
): LineBody | Problem {
  const fix = (what: string): Problem => ({ ok: false, message: `Renglón ${n}: ${what}` });
  if (!line.productoId) return fix('elegí el producto o crealo.');
  const cantidad = amount(line.cantidad, 0, true);
  if (cantidad === null) return fix('escribí la cantidad facturada.');
  const costo = amount(line.costo, 0, false);
  if (costo === null) return fix('escribí el costo por unidad.');
  const recibido = amount(line.recibido.trim() === '' ? line.cantidad : line.recibido, 0, false);
  if (recibido === null) return fix('escribí cuánto llegó.');
  if (recibido > cantidad) return fix('llegó más de lo facturado.');
  if (recibido > 0 && controlsExpiry(line.productoId) && !line.vencimiento) {
    return fix('ese producto controla vencimiento, indicá la fecha.');
  }
  const codigo = line.codigo.trim();
  // Plan v2 stage D: the printed description is learned for this supplier; a combo's part is not printed.
  const descripcion = line.deCombo ? '' : line.descripcion.trim().slice(0, 200);
  const printed = line.leido?.trim().slice(0, 30);
  const box = line.porBulto && Number.isInteger(line.porBulto) ? line.porBulto : null;
  return {
    productoId: line.productoId,
    ...(codigo ? { codigoProveedor: codigo } : {}),
    ...(descripcion ? { descripcionProveedor: descripcion } : {}),
    cantidad,
    costoUnitario: costo,
    ...(tax > 0 ? { impuestoInterno: tax } : {}),
    recibido,
    ...(line.vencimiento && recibido > 0 ? { vencimiento: line.vencimiento } : {}),
    // D-DOC-07: with the printed quantity, the API learns how this supplier writes them.
    ...(printed ? { cantidadTexto: printed } : {}),
    ...(printed && box ? { porBulto: box } : {}),
  };
}

/**
 * The body of `POST /proveedores/:id/documentos/cargar`, or what to fix first. Lines without
 * anything typed are skipped; a line with a product needs quantity and cost.
 */
export function loadBodyFrom(
  header: DraftHeader,
  lines: ReadonlyArray<DraftLine>,
  controlsExpiry: (productId: string) => boolean,
): { ok: true; proveedorId: string; body: Record<string, unknown> } | Problem {
  const fields = headerFields(header);
  if (!fields.ok) return fields;
  const typed = lines.filter((l) => l.productoId || l.codigo.trim() || l.descripcion.trim() || l.cantidad.trim());
  if (typed.length === 0) return { ok: false, message: 'Agregá los renglones del documento.' };
  const renglones: LineBody[] = [];
  const taxes = internalTaxes(header, typed);
  for (const [index, line] of typed.entries()) {
    const body = lineBody(line, index + 1, controlsExpiry, taxes.get(line.key));
    if ('ok' in body) return body;
    renglones.push(header.preciosSinIva ? { ...body, alicuotaIva: Number(line.alicuota || '21') } : body);
  }
  if (new Set(renglones.map((r) => r.productoId)).size !== renglones.length) {
    return { ok: false, message: 'Un producto está en dos renglones: juntalos en uno.' };
  }
  if (!renglones.some((r) => r.recibido > 0)) {
    return { ok: false, message: 'Marcá lo que llegó: no hay nada para sumar al stock.' };
  }
  const tercero = header.cuitTercero ?? '';
  if (tercero && !header.terceroConfirmado) {
    return {
      ok: false,
      message: `La factura está a nombre de otro CUIT (${tercero}). Marcá «Agregarla al inventario igual» para cargarla con esa observación.`,
    };
  }
  const { number, importe, cae, motivo, impuestosInternos, percepciones } = fields;
  const foot = footBody(header.pie);
  if (!foot.ok) return foot;
  const notas = header.notas.trim();
  return {
    ok: true,
    proveedorId: header.proveedorId,
    body: {
      ...(header.compraId ? { compraId: header.compraId } : {}),
      tipo: header.tipo,
      letra: header.letra || 'A',
      ...number,
      fecha: header.fecha,
      ...(header.vencimiento ? { vencimiento: header.vencimiento } : {}),
      importe,
      ...(cae ? { cae } : {}),
      ...(cae && header.caeVencimiento ? { caeVencimiento: header.caeVencimiento } : {}),
      ...(header.recibidoEl ? { fechaRecepcion: header.recibidoEl } : {}),
      ...(impuestosInternos ? { impuestosInternos } : {}),
      ...(percepciones ? { percepciones } : {}),
      ...foot.body,
      sinAutorizacion: header.sinAutorizacion,
      ...(tercero ? { cuitReceptor: tercero } : {}),
      ...(header.preciosSinIva ? { preciosSinIva: true } : {}),
      ...(motivo ? { motivo } : {}),
      ...(notas ? { notas } : {}),
      ...correctionsField(typed),
      renglones,
    },
  };
}

/** Fills the header from the ARCA QR; what the QR does not say stays as it was. */
export function headerFromQr(header: DraftHeader, reading: QrReading): DraftHeader {
  const e = reading.encabezado;
  return {
    ...header,
    proveedorId: reading.proveedor?.id ?? header.proveedorId,
    compraId: reading.proveedor && reading.proveedor.id !== header.proveedorId ? '' : header.compraId,
    tipo: e.tipo === 'FACTURA' ? 'FACTURA' : header.tipo,
    letra: e.letra,
    numero: printedNumber(e.puntoVenta, e.numero),
    fecha: e.fecha,
    importe: String(e.importe).replace('.', ','),
    cae: e.cae,
    sinAutorizacion: false,
    // An «A» invoice shows each line without IVA and adds it at the foot.
    preciosSinIva: e.letra === 'A',
    ...third(reading.receptor, e.receptorDocumento),
  };
}

/** A fresh idempotency key for the quick create (BR-ALTA-010): a retry makes no second product. */
export function randomKey() {
  return globalThis.crypto.randomUUID();
}

/** D-ALTA-07 / D-ALTA-08: whether this server has AI, the Owner turned it on, and the quota. */
/**
 * D-DOC-14: the body of `POST /compras` for a supplier's order or quote: each line's product,
 * quantity and cost (kept as the business keeps costs when the prices are without IVA), or what
 * to fix first. Nothing about arrival, expiry or debt: those come with the invoice.
 */
export function orderBodyFrom(
  header: DraftHeader,
  lines: ReadonlyArray<DraftLine>,
  rule: CostRule,
): { ok: true; body: { proveedorId: string; items: Array<{ productoId: string; cantidadPedida: number; costoUnitario: number }> } } | Problem {
  if (!header.proveedorId) return { ok: false, message: 'Elegí el proveedor.' };
  const typed = lines.filter(hasContent);
  if (typed.length === 0) return { ok: false, message: 'Agregá los renglones del pedido.' };
  const items = [];
  for (const [index, line] of typed.entries()) {
    const fix = (what: string): Problem => ({ ok: false, message: `Renglón ${index + 1}: ${what}` });
    if (!line.productoId) return fix('elegí el producto o crealo.');
    const cantidad = amount(line.cantidad, 0, true);
    if (cantidad === null) return fix('escribí la cantidad pedida.');
    const printed = amount(line.costo, 0, true);
    const costo = printed === null ? null : header.preciosSinIva ? keptCost(line, true, rule) : printed;
    if (costo === null || costo <= 0) return fix('escribí el costo por unidad.');
    items.push({ productoId: line.productoId, cantidadPedida: Math.round(cantidad * 1000) / 1000, costoUnitario: Math.round(costo * 10000) / 10000 });
  }
  if (new Set(items.map((i) => i.productoId)).size !== items.length) {
    return { ok: false, message: 'Un producto está en dos renglones: juntalos en uno.' };
  }
  return { ok: true, body: { proveedorId: header.proveedorId, items } };
}

export interface AiStatus {
  disponible: boolean;
  habilitada: boolean;
  cupo: number;
  usadas: number;
  proveedor: string | null;
  modelo: string | null;
  puedeCambiar: boolean;
}

/** D-DOC-07: how a supplier writes the quantity of a line. */
export type QuantityFormat = 'UNIDADES' | 'BULTOS_PUNTO_UNIDADES' | 'COLUMNA_UNIDAD';
export const QUANTITY_FORMATS: ReadonlyArray<{ value: QuantityFormat; label: string }> = [
  { value: 'UNIDADES', label: 'En unidades (3.000 son 3)' },
  { value: 'BULTOS_PUNTO_UNIDADES', label: 'Bultos.unidades (1.003 es 1 bulto y 3 sueltas)' },
  { value: 'COLUMNA_UNIDAD', label: 'Bultos y unidades en dos columnas (0 14)' },
];

/** What a printed quantity means: boxes, loose units, and their total when the box is known. */
export interface QuantityMeaning {
  bultos: number;
  sueltas: number;
  unidades: number | null;
}
export type QuantityMeanings = Record<QuantityFormat, QuantityMeaning | null>;

/** DOC-V06: the supplier's format, learned at a confirmed load or set by hand. */
export interface SupplierFormat {
  cantidad: QuantityFormat;
  origen: 'APRENDIDO' | 'MANUAL';
  ejemplos?: Array<{ texto: string; unidades: number; porBulto: number | null }>;
}

/** E2 (D-DOC-05): one line the AI read, with its product or suggestions. */
export interface ReadLine extends MatchResult {
  codigo: string | null;
  descripcion: string;
  cantidadTexto: string;
  /** In base units: by the supplier's format when known (D-DOC-07), else as the AI was sure of. */
  cantidad: number | null;
  cantidadIA?: number | null;
  porBulto?: number | null;
  cantidades?: QuantityMeanings;
  /** Per base unit: the printed price, or the box price split when only that adds up (Delinter). */
  costoUnitario?: number | null;
  precioPorBulto?: boolean;
  precioUnitario: number | null;
  alicuotaIva: number | null;
  importe: number | null;
  /** The line's internal taxes, as printed (for the whole line). */
  impuestoInterno?: number | null;
}

/** D-DOC-05: the header as the AI read it from the photo; each value only when it fits. */
export interface ReadHeader {
  tipo: 'FACTURA' | 'REMITO' | 'NOTA_CREDITO' | 'NOTA_DEBITO' | null;
  letra: string | null;
  puntoVenta: number | null;
  numero: number | null;
  fecha: string | null;
  vencimiento: string | null;
  cuitEmisor: string | null;
  nombreEmisor: string | null;
  cuitReceptor: string | null;
  cae: string | null;
  caeVencimiento?: string | null;
  /** Plan v2 stage H: a handwritten note on when the goods arrived, and its date if it has one. */
  notaRecepcion?: string | null;
  fechaRecepcion?: string | null;
}

type SupplierSeen = { id: string; nombre: string; activo: boolean };

export interface DocumentReading {
  preciosSinIva: boolean | null;
  total: number | null;
  /** What the foot charges besides the goods: internal taxes and perceptions. */
  impuestosInternos?: number | null;
  percepciones?: number | null;
  /** Plan v2 stage E: the foot by rate and the perceptions by kind, as read. */
  ivas?: NonNullable<ReadFoot['ivas']>;
  netoNoGravado?: number | null;
  exento?: number | null;
  percepcionesDetalle?: NonNullable<ReadFoot['percepcionesDetalle']>;
  /** D-DOC-05: the header, the supplier with the issuer's CUIT, similar names, and a repeat. */
  encabezado?: ReadHeader;
  receptor?: ReceiverStatus;
  proveedor?: SupplierSeen | null;
  parecidos?: SupplierSeen[];
  repetido?: { id: string; fecha: string } | null;
  formato?: Pick<SupplierFormat, 'cantidad' | 'origen'> | null;
  renglones: ReadLine[];
  lectura: { proveedor: string; modelo: string; cupoRestante: number; conLoAprendido?: boolean };
}

const decimal = (value: number) => String(value).replace('.', ',');

/**
 * E2: the read lines as draft lines, keys from `firstKey`. The printed unit price is the cost; a
 * quantity the AI was not sure of stays blank, with what it read beside it (R-DOC-01).
 */
export function linesFromReading(reading: DocumentReading, firstKey: number): DraftLine[] {
  let key = firstKey;
  return reading.renglones.flatMap((line) => {
    const price = line.costoUnitario ?? line.precioUnitario ?? (line.producto ? Number(line.producto.costo) : null);
    const draft: DraftLine = {
      ...emptyLine(key++),
      codigo: line.codigo ?? '',
      descripcion: line.descripcion,
      productoId: line.producto?.id ?? '',
      cantidad: line.cantidad === null ? '' : decimal(line.cantidad),
      costo: price === null ? '' : decimal(price),
      alicuota: line.alicuotaIva === null ? '21' : String(line.alicuotaIva),
      sugerencias: line.producto ? [] : line.sugerencias,
      via: line.via,
      aviso: line.aviso ?? null,
      leido: line.cantidadTexto,
      cantidades: line.cantidades,
      porBulto: line.porBulto ?? null,
      precioPorBulto: line.precioPorBulto ?? false,
      ...(line.impuestoInterno && line.cantidad
        ? { impuestoInterno: decimal(Math.round((line.impuestoInterno / line.cantidad) * 10000) / 10000) }
        : {}),
    };
    if (!line.combo) return [withSnapshot(draft)];
    // D-DOC-11: a combo read from the photo comes in as its components.
    const parts = expandCombo(draft, line.combo, key - 1);
    key += parts.length - 1;
    return parts.map(withSnapshot);
  });
}

const withSnapshot = (line: DraftLine): DraftLine => ({
  ...line,
  lectura: { productoId: line.productoId, cantidad: line.cantidad, costo: line.costo },
});

const sameNumber = (a: string, b: string) => {
  const x = parseArsNumber(a.trim() === '' ? null : a);
  const y = parseArsNumber(b.trim() === '' ? null : b);
  return x === y || (x !== null && y !== null && Math.abs(x - y) < 0.0001);
};

/**
 * Plan v2 stage I: how many lines the person corrected from the AI reading — a quantity or cost
 * changed (an unsure quantity filled in counts), a matched product swapped, or a line added by
 * hand. Null when nothing was read with AI. Choosing a product the AI could not match is not a
 * correction: that is learning a code.
 */
export function readingCorrections(lines: ReadonlyArray<DraftLine>): number | null {
  const typed = lines.filter(hasContent);
  if (!typed.some((l) => l.lectura)) return null;
  return typed.filter((line) => {
    const read = line.lectura;
    if (!read) return !line.deCombo;
    if (read.productoId && read.productoId !== line.productoId) return true;
    return !sameNumber(read.cantidad, line.cantidad) || !sameNumber(read.costo, line.costo);
  }).length;
}

/** E2: the header after a reading: the total and «sin IVA» only fill what is still blank. */
export function headerFromReading(header: DraftHeader, reading: DocumentReading): DraftHeader {
  const keep = header.importe.trim() !== '' || reading.total === null;
  const e = reading.encabezado;
  const blank = (value: string) => value.trim() === '';
  const supplier = reading.proveedor?.activo ? reading.proveedor.id : '';
  const kind = e?.tipo === 'FACTURA' || e?.tipo === 'REMITO' ? e.tipo : null;
  const read = e?.puntoVenta && e.numero ? printedNumber(e.puntoVenta, e.numero) : null;
  const typed = parseDocumentNumber(header.numero);
  const sameNumber = !!read && !!typed && printedNumber(typed.puntoVenta, typed.numero) === read;
  return {
    ...header,
    // D-DOC-05: what the QR would give, read from the photo; it only fills what is still blank.
    proveedorId: header.proveedorId || supplier,
    tipo: blank(header.numero) && kind ? kind : header.tipo,
    letra: blank(header.numero) && e?.letra ? e.letra : header.letra,
    numero:
      blank(header.numero) && e?.puntoVenta && e.numero ? printedNumber(e.puntoVenta, e.numero) : header.numero,
    // The date starts as today's: the printed one wins while the number is blank or is the one read.
    fecha: e?.fecha && (blank(header.numero) || sameNumber) ? e.fecha : header.fecha,
    vencimiento: blank(header.vencimiento) && e?.vencimiento ? e.vencimiento : header.vencimiento,
    cae: blank(header.cae) && e?.cae ? e.cae : header.cae,
    caeVencimiento: blank(header.caeVencimiento) && e?.caeVencimiento ? e.caeVencimiento : header.caeVencimiento,
    ...arrivalFromReading(header, e),
    impuestosInternos:
      blank(header.impuestosInternos) && reading.impuestosInternos ? decimal(reading.impuestosInternos) : header.impuestosInternos,
    percepciones: blank(header.percepciones) && reading.percepciones ? decimal(reading.percepciones) : header.percepciones,
    pie: footFromReading(header.pie, reading),
    importe: keep ? header.importe : decimal(reading.total ?? 0),
    preciosSinIva: reading.preciosSinIva ?? header.preciosSinIva,
    ...third(reading.receptor, e?.cuitReceptor),
  };
}

/**
 * Plan v2 stage H: the handwritten «Recibido…» note and its date, kept apart from the printed date.
 * A date the person already typed stays; a note with no date («el viernes») is only shown.
 */
function arrivalFromReading(header: DraftHeader, e: DocumentReading['encabezado'] | undefined) {
  const typed = header.recibidoEl ?? '';
  return {
    recibidoEl: typed || e?.fechaRecepcion || '',
    notaRecepcion: e?.notaRecepcion ?? header.notaRecepcion ?? '',
  };
}

/** Plan v2 stage A: a document read anew says again whether it is made out to someone else. */
function third(status: ReceiverStatus | undefined, cuit: string | null | undefined) {
  return { cuitTercero: status === 'OTRO' && cuit ? cuit : '', terceroConfirmado: false };
}

/** Plan v2 stage B: an issuer CUIT that is not a supplier yet, to make it from the invoice. */
export interface SupplierToMake {
  cuit: string;
  nombre: string;
}

/** Plan v2 stage B: the supplier the QR or the photo names and the Business does not have yet. */
export function supplierToMake(reading: QrReading | DocumentReading): SupplierToMake | null {
  if (reading.proveedor) return null;
  const e = reading.encabezado;
  if (!e) return null;
  if ('cuitEmisor' in e) return e.cuitEmisor ? { cuit: e.cuitEmisor, nombre: e.nombreEmisor ?? '' } : null;
  return e.cuit ? { cuit: e.cuit, nombre: '' } : null;
}

/** Plan v2 stage B: what the API answers for a supplier made from its invoice. */
export interface SupplierMade {
  proveedor: { id: string; nombre: string; activo: boolean };
  creado: boolean;
  avisos: string[];
}

/** D-DOC-05: what the person needs to know about the header read from the photo, or null. */
export function readingWarnings(header: DraftHeader, reading: DocumentReading): string | null {
  const e = reading.encabezado;
  const warnings: string[] = [];
  if (!header.proveedorId && e) {
    if (reading.proveedor && !reading.proveedor.activo) {
      warnings.push(`El proveedor ${reading.proveedor.nombre} está dado de baja: activalo en Proveedores o elegí otro.`);
    } else if (e.cuitEmisor) {
      warnings.push(`El CUIT ${e.cuitEmisor} no está en tus proveedores: tocá «Crear proveedor», o elegilo a mano.`);
    } else if (reading.parecidos?.length) {
      warnings.push(`No se ve el CUIT del proveedor. ¿Es ${reading.parecidos.map((p) => p.nombre).join(' o ')}? Elegilo arriba.`);
    } else {
      warnings.push('No se ve el CUIT del proveedor: elegilo arriba.');
    }
    warnings.push('Después tocá «Buscar productos» para emparejar los renglones con sus códigos.');
  }
  if (e?.tipo === 'NOTA_CREDITO' || e?.tipo === 'NOTA_DEBITO') {
    warnings.push('Es una nota de crédito o de débito: cargala desde la orden, en «Factura y deuda».');
  }
  if (header.cuitTercero) {
    warnings.push(`Está a nombre de otro CUIT (${header.cuitTercero}): marcá «Agregarla al inventario igual» si es tuya.`);
  }
  if (reading.repetido) warnings.push(`Ya cargaste este documento el ${reading.repetido.fecha.split('-').reverse().join('/')}.`);
  return warnings.length ? warnings.join(' ') : null;
}

const units = (n: number) => `${decimal(n)} ${n === 1 ? 'unidad' : 'unidades'}`;
const boxes = (n: number) => `${decimal(n)} ${n === 1 ? 'bulto' : 'bultos'}`;

/**
 * D-DOC-07 (CA-V03-2): what a printed quantity means, in words: «3 unidades», «1 bulto = 24
 * unidades», «1 bulto y 3 unidades = 27 unidades», or that the box size is missing.
 */
export function quantityLabel(meaning: QuantityMeaning | null | undefined): string | null {
  if (!meaning) return null;
  if (meaning.bultos === 0) return units(meaning.sueltas);
  const counted = meaning.sueltas === 0 ? boxes(meaning.bultos) : `${boxes(meaning.bultos)} y ${units(meaning.sueltas)}`;
  if (meaning.unidades === null) return `${counted}: falta cuántas trae el bulto`;
  return `${counted} = ${units(meaning.unidades)}`;
}

/**
 * DOC-V06: the read lines with the quantity in `format`. A line whose printed quantity does not
 * fit it is left blank, to type by hand; lines typed by hand are not touched.
 */
export function withFormat(lines: DraftLine[], format: QuantityFormat): DraftLine[] {
  return lines.map((line) => {
    if (!line.cantidades) return line;
    const total = line.cantidades[format]?.unidades;
    return { ...line, cantidad: total == null ? '' : decimal(total) };
  });
}

/** SSD-CAT-ALTA-001: the longest side of a photo sent to the AI (more pixels cost more, read no better). */
export const AI_PHOTO_MAX_SIDE = 1568;

const hasContent = (line: DraftLine) => Boolean(line.productoId || line.codigo.trim() || line.descripcion.trim() || line.cantidad.trim());

/**
 * E2: the read lines join what is already typed. A read line whose product is already in a line
 * (from the order, D-DOC-09) updates that line instead of repeating the product; blank lines go.
 */
export function mergeReadLines(current: DraftLine[], read: DraftLine[]): DraftLine[] {
  const merged = current.filter(hasContent);
  for (const line of read) {
    const same = line.productoId ? merged.findIndex((m) => m.productoId === line.productoId) : -1;
    if (same < 0) {
      merged.push(line);
      continue;
    }
    const kept = merged[same];
    merged[same] = {
      ...kept,
      codigo: line.codigo || kept.codigo,
      descripcion: line.descripcion || kept.descripcion,
      cantidad: line.cantidad || kept.cantidad,
      costo: line.costo || kept.costo,
      alicuota: line.alicuota,
      via: line.via ?? kept.via,
      aviso: line.via ? line.aviso : kept.aviso,
      leido: line.leido,
      cantidades: line.cantidades,
      porBulto: line.porBulto,
      precioPorBulto: line.precioPorBulto,
      lectura: line.lectura,
    };
  }
  return merged;
}


/** At most this many photos (sheets) per document, as the upload route already allows (MAX_SHEETS). */
export const DOC_MAX_PHOTOS = 5;
/** The longest side of a sheet photo kept with the document: still readable, far lighter than the camera's. */
export const SHEET_PHOTO_MAX_SIDE = 2000;
/**
 * The most one upload may weigh. The proxy in front of the panel refuses requests over 10 MB
 * (infra/nginx/negocios.wapsell.com.conf), so the photos go reduced and under this mark.
 */
export const DOC_UPLOAD_BUDGET_BYTES = 9 * 1024 * 1024;

/** The photos chosen so far plus the new ones, up to the limit; says how many did not fit. */
export function addPhotos<T>(current: readonly T[], picked: readonly T[], max = DOC_MAX_PHOTOS): { photos: T[]; dropped: number } {
  const room = Math.max(max - current.length, 0);
  return { photos: [...current, ...picked.slice(0, room)], dropped: Math.max(picked.length - room, 0) };
}

/** Why the photos cannot go in one upload, or null when they fit. */
export function uploadProblem(sizes: readonly number[], budget = DOC_UPLOAD_BUDGET_BYTES): string | null {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  if (total <= budget) return null;
  const mb = (bytes: number) => (bytes / (1024 * 1024)).toFixed(1).replace('.', ',');
  return `Las fotos pesan ${mb(total)} MB y entran hasta ${mb(budget)} MB juntas. Sacá alguna, o subí el PDF más liviano.`;
}

/**
 * D-DOC-05: whether a code read from a photo looks like the ARCA QR of an invoice (a link to
 * afip.gob.ar or arca.gob.ar with its data). Other QR codes on the paper are left alone; the API
 * checks the real one again.
 */
export function looksLikeArcaQr(code: string): boolean {
  try {
    const url = new URL(code.trim());
    return /(^|\.)(afip|arca)\.gob\.ar$/i.test(url.hostname) && Boolean(url.searchParams.get('p'));
  } catch {
    return false;
  }
}

const round4 = (value: number) => Math.round(value * 10000) / 10000;

/**
 * D-DOC-11: a combo line split into its components. Each one brings the combo's quantity times
 * its own, and the combo's price is shared by each component's current cost (cost × quantity).
 * If a component has no cost yet (or 0), the price is shared in equal parts per unit instead.
 * The rule is the coordinator's, open to change before merging. The components carry no
 * supplier code, so the combo's code is never remembered for one of them (BR-DOC-009).
 */
export function expandCombo(line: DraftLine, combo: MatchedCombo, firstKey: number): DraftLine[] {
  const times = parseArsNumber(line.cantidad) || 1;
  const price = parseArsNumber(line.costo) || 0;
  const received = line.recibido.trim() === '' ? null : (parseArsNumber(line.recibido) ?? 0);
  const costs = combo.componentes.map((c) => Number(c.producto.costo) || 0);
  const byCost = costs.every((c) => c > 0);
  const weights = combo.componentes.map((c, i) => (byCost ? costs[i] : 1) * c.cantidad);
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  return combo.componentes.map((c, i) => ({
    ...emptyLine(firstKey + i),
    descripcion: c.producto.nombre,
    productoId: c.producto.id,
    cantidad: decimal(round4(times * c.cantidad)),
    costo: price > 0 ? decimal(round4((price * weights[i]) / sum / c.cantidad)) : '',
    recibido: received === null ? '' : decimal(round4(received * c.cantidad)),
    vencimiento: line.vencimiento,
    alicuota: line.alicuota,
    deCombo: combo.codigo,
    deComboId: combo.id,
  }));
}

/** D-DOC-11: a combo being defined from a line: which products it brings, and how many of each. */
export interface ComboPart {
  productoId: string;
  cantidad: string;
}

/** D-DOC-11: the body that saves a combo, or what is missing, in the words the screen shows. */
export function comboBodyFrom(
  line: Pick<DraftLine, 'codigo' | 'descripcion'>,
  parts: ComboPart[],
):
  | { ok: true; body: { codigo: string; descripcion: string; componentes: Array<{ productoId: string; cantidad: number }> } }
  | { ok: false; message: string } {
  const codigo = line.codigo.trim().toUpperCase();
  if (!codigo) return { ok: false, message: 'El combo necesita el código del proveedor.' };
  const typed = parts.filter((p) => p.productoId || p.cantidad.trim());
  if (typed.length < 2) return { ok: false, message: 'Un combo trae al menos dos productos.' };
  const componentes = [];
  for (const [index, part] of typed.entries()) {
    if (!part.productoId) return { ok: false, message: `Producto ${index + 1}: elegilo.` };
    const cantidad = parseArsNumber(part.cantidad || '1') ?? 0;
    if (!(cantidad > 0)) return { ok: false, message: `Producto ${index + 1}: escribí cuántos trae el combo.` };
    componentes.push({ productoId: part.productoId, cantidad });
  }
  if (new Set(componentes.map((c) => c.productoId)).size !== componentes.length) {
    return { ok: false, message: 'Un producto está dos veces: sumá las cantidades en uno.' };
  }
  return { ok: true, body: { codigo, descripcion: (line.descripcion.trim() || codigo).slice(0, 200), componentes } };
}

/** Plan v2 stage G: where a document of «Por revisar» stands. */
export type InboxState = 'LEYENDO' | 'POR_REVISAR' | 'FALLO' | 'EN_ESPERA';

/** A document of «Por revisar»: its photos are kept, it is read in the background. */
export interface InboxItem {
  id: string;
  estado: InboxState;
  /** Why the reading failed, or why it waits on hold. */
  motivo: string | null;
  hojas: number;
  subidoPor: string | null;
  creadoEn: string;
  resumen: {
    proveedor: string | null;
    tipo: string | null;
    letra: string | null;
    puntoVenta: number | null;
    numero: number | null;
    total: number | null;
    renglones: number;
  } | null;
  /** Revisión por excepción: only what does not close, one sentence each. */
  excepciones: string[];
}

const INBOX_STATES: Record<InboxState, { label: string; tone: string }> = {
  LEYENDO: { label: 'Leyendo', tone: 'info' },
  POR_REVISAR: { label: 'Por revisar', tone: 'success' },
  FALLO: { label: 'No se pudo leer', tone: 'danger' },
  EN_ESPERA: { label: 'En espera', tone: 'warning' },
};

/** The pill of a «Por revisar» state; a reading without exceptions is ready to confirm. */
export function inboxPill(item: Pick<InboxItem, 'estado' | 'excepciones'>): { label: string; tone: string } {
  if (item.estado === 'POR_REVISAR' && item.excepciones.length === 0) return { label: 'Lista para confirmar', tone: 'success' };
  return INBOX_STATES[item.estado];
}

/** «Factura A 0008-00900001», or what is known of it. */
export function inboxTitle(item: Pick<InboxItem, 'resumen'>): string {
  const r = item.resumen;
  if (!r?.numero) return 'Documento sin leer';
  const kind = r.tipo === 'REMITO' ? 'Remito' : 'Factura';
  const point = String(r.puntoVenta ?? 0).padStart(4, '0');
  return `${kind}${r.letra ? ` ${r.letra}` : ''} ${point}-${String(r.numero).padStart(8, '0')}`;
}

/** Plan v2 stage H: what a scanned box is, as `POST /compras/documentos/escanear` answers. */
export interface ScannedArrival {
  productoId: string;
  nombre: string;
  /** The box or pack whose barcode was read, if it was not a unit's. */
  presentacion: string | null;
  /** Base units it brings: the box's factor, or 1. */
  unidades: number;
}

/**
 * «Escanear lo que llegó»: every line with a product starts at nothing received; each scanned box
 * adds to its line. What is never scanned stays as «no llegó».
 */
export function startArrivalScan(lines: DraftLine[]): DraftLine[] {
  return lines.map((line) => (line.productoId ? { ...line, recibido: '0' } : line));
}

export interface ArrivalTick {
  lines: DraftLine[];
  message: string;
  /** ok: counted; warn: not on the document, or more than it bills. */
  tone: 'ok' | 'warn';
}

const count = (value: string) => parseArsNumber(value.trim() === '' ? '0' : value) ?? 0;

/** One scanned box ticked against the document's lines. */
export function tickArrival(lines: DraftLine[], scanned: ScannedArrival): ArrivalTick {
  const what = scanned.presentacion ? `${scanned.nombre} (${scanned.presentacion})` : scanned.nombre;
  const line = lines.find((l) => l.productoId === scanned.productoId);
  if (!line) {
    return { lines, tone: 'warn', message: `${what} no está en este documento: apartalo y avisale al proveedor.` };
  }
  const billed = count(line.cantidad);
  const next = count(line.recibido) + scanned.unidades;
  if (billed > 0 && next > billed) {
    return {
      lines,
      tone: 'warn',
      message: `De ${scanned.nombre} ya llegó todo lo facturado (${decimal(billed)}): esta caja sobra.`,
    };
  }
  const recibido = decimal(Math.round(next * 1000) / 1000);
  return {
    lines: lines.map((l) => (l.key === line.key ? { ...l, recibido } : l)),
    tone: 'ok',
    message: `${what}: llegaron ${recibido} de ${decimal(billed)}.`,
  };
}

/** How the scan is going: lines complete, and lines still short (they load as «no llegó»). */
export function arrivalProgress(lines: DraftLine[]): { completos: number; faltan: number } {
  const withProduct = lines.filter((l) => l.productoId);
  const completos = withProduct.filter((l) => count(l.recibido) >= count(l.cantidad)).length;
  return { completos, faltan: withProduct.length - completos };
}
