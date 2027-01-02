/**
 * Shapes of /inventario/* and /compras, /proveedores, and pure helpers for the
 * Inventario and Compras screens. No I/O, unit-tested directly.
 */
import { allows, type ViewerLike } from './viewer';
import { parseArsNumber } from './format';
import type { ArcaCheck } from '~/utils/arca-check';
import type { ProductVariant } from '~/utils/product-models';

export interface StockRow {
  productoId: string;
  nombre: string;
  codigoInterno: string;
  unidadBase: string;
  /** Model, colour and size, for a product sold by size. */
  variante?: ProductVariant | null;
  stockTotal: number;
  /** OR-B4-049: held by confirmed orders that have not left the business. */
  reservado: number;
  /** What can still be sold: stock minus what is reserved. */
  disponible: number;
  stockMinimo: number;
  stockBajo: boolean;
}

/** D-INV-08: the Stock screen's counts, over every product the search returns (not one page). */
export function stockCounts(rows: ReadonlyArray<Pick<StockRow, 'stockTotal'>>): { productos: number; sinStock: number } {
  return { productos: rows.length, sinStock: rows.filter((row) => row.stockTotal <= 0).length };
}

export interface Batch {
  id: string;
  numeroLote: string;
  /** Only for products that control expiry (OR-B4-046 rule 9). */
  vencimiento: string | null;
  cantidad: string;
}
export interface StockMovement {
  id: string;
  /** D-INV-04 A: the direction and the cause are fixed lists; `motivo` is the detail in words. */
  tipoMovimiento: 'ENTRADA' | 'SALIDA';
  causa?: string;
  cantidad: string;
  motivo: string;
  createdAt: string;
  loteId: string | null;
  loteVencidoAlMomento: boolean;
}
export interface Alerts {
  diasAnticipacion: number;
  stockBajo: Array<{ productoId: string; nombre: string; codigoInterno: string; stockTotal: number; stockMinimo: number }>;
  lotesPorVencer: Array<{ loteId: string; productoId: string; productoNombre: string; numeroLote: string; vencimiento: string; cantidad: string }>;
}
export interface Supplier {
  id: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  direccion: string | null;
  /** OR-B4-052 (stage D1): tax and commercial data. */
  cuit?: string | null;
  condicionIva?: IvaCondition | null;
  plazoPagoDias?: number | null;
  /** D-PROC-15: an inactive supplier is not offered for new orders (BR-PROC-005). */
  activo?: boolean;
  bajaMotivo?: string | null;
}

/** D-PROC-15: suppliers that can get a new order (an absent flag, from an older API, is active). */
export function activeSuppliers<T extends Pick<Supplier, 'activo'>>(suppliers: readonly T[]): T[] {
  return suppliers.filter((s) => s.activo !== false);
}

export type IvaCondition = 'RESPONSABLE_INSCRIPTO' | 'MONOTRIBUTO' | 'EXENTO' | 'CONSUMIDOR_FINAL';
export const IVA_CONDITIONS: Array<{ value: IvaCondition; label: string }> = [
  { value: 'RESPONSABLE_INSCRIPTO', label: 'Responsable inscripto' },
  { value: 'MONOTRIBUTO', label: 'Monotributo' },
  { value: 'EXENTO', label: 'Exento' },
  { value: 'CONSUMIDOR_FINAL', label: 'Consumidor final' },
];

/** «30-71234567-1»: a CUIT kept as 11 digits, shown with its dashes. */
export function formatCuit(cuit: string | null | undefined): string {
  if (!cuit || !/^\d{11}$/.test(cuit)) return cuit ?? '';
  return `${cuit.slice(0, 2)}-${cuit.slice(2, 10)}-${cuit.slice(10)}`;
}

/** «Contado», «30 días». */
export function paymentTerms(days: number | null | undefined): string | null {
  if (days === null || days === undefined) return null;
  return days === 0 ? 'Contado' : `${days} días`;
}

/** Body for POST/PATCH /proveedores: trimmed; on edit an empty field clears it. The API verifies the CUIT. */
export function supplierBody(form: FormData, editing: boolean): { ok: true; body: Record<string, string | number | null> } | { ok: false; message: string } {
  const text = (key: string) => String(form.get(key) ?? '').trim();
  if (!text('nombre')) return { ok: false, message: 'El nombre del proveedor es obligatorio.' };
  const body: Record<string, string | number | null> = { nombre: text('nombre') };
  for (const key of ['email', 'telefono', 'direccion', 'cuit']) {
    if (text(key)) body[key] = text(key);
    else if (editing && key !== 'email') body[key] = '';
  }
  const cuit = text('cuit').replace(/[\s-]/g, '');
  if (cuit && !/^\d{11}$/.test(cuit)) return { ok: false, message: 'El CUIT son 11 números (con o sin guiones).' };
  if (text('condicionIva')) body.condicionIva = text('condicionIva');
  if (text('plazoPagoDias')) {
    const days = Number(text('plazoPagoDias'));
    if (!Number.isInteger(days) || days < 0 || days > 365) return { ok: false, message: 'El plazo de pago va de 0 (contado) a 365 días.' };
    body.plazoPagoDias = days;
  }
  return { ok: true, body };
}

/** OR-B4-052: a product the supplier provides. */
export type SupplierProduct = {
  productoId: string;
  nombre: string;
  codigoInterno: string;
  codigoProveedor: string | null;
  costoUnitario: number | null;
  ultimaCompra: string | null;
  habitual: boolean;
  /** F2b: the box the supplier sells it in; minimum and multiple count in it. */
  presentacionId?: string | null;
  presentacion?: { nombre: string; factor: number } | null;
  pedidoMinimo?: number | null;
  multiplo?: number | null;
  listaFecha?: string | null;
};

/** F2b: the supplier's cost per the unit it sells in (the API keeps it per base unit). */
export function supplierCost(p: Pick<SupplierProduct, 'costoUnitario' | 'presentacion'>): number | null {
  if (p.costoUnitario === null) return null;
  return Math.round(p.costoUnitario * (p.presentacion?.factor ?? 1) * 100) / 100;
}

/** F2b: «mín. 4 · de a 2» (in the supplier's unit), or '' when it has neither. */
export function orderRule(p: Pick<SupplierProduct, 'pedidoMinimo' | 'multiplo'>): string {
  return [p.pedidoMinimo ? `mín. ${p.pedidoMinimo}` : null, p.multiplo ? `de a ${p.multiplo}` : null].filter(Boolean).join(' · ');
}

/** F2b: the list's day as dd/mm/aaaa (it is stored at midnight UTC: read it in UTC). */
export function listDateLabel(listaFecha: string): string {
  return new Date(listaFecha).toLocaleDateString('es-AR', { timeZone: 'UTC', day: '2-digit', month: '2-digit', year: 'numeric' });
}

/** F2b: a price list older than `days` (90 by default) is worth asking for again. */
export function listIsOld(listaFecha: string | null | undefined, now: Date, days = 90): boolean {
  if (!listaFecha) return false;
  return now.getTime() - new Date(listaFecha).getTime() > days * 24 * 60 * 60 * 1000;
}

/**
 * F2b: the body of PUT /proveedores/:id/productos/:productoId. Only the fields the form carries
 * are sent (a «make it usual» button must not clear the box). The cost is typed per the
 * supplier's unit and sent per base unit (cost ÷ factor).
 */
export function supplierProductPayload(form: FormData): { ok: true; body: Record<string, string | number | boolean | null> } | { ok: false; message: string } {
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const body: Record<string, string | number | boolean | null> = {};
  if (form.has('codigoProveedor')) body.codigoProveedor = text('codigoProveedor') || null;
  if (form.has('presentacionId')) body.presentacionId = text('presentacionId') || null;
  const factor = Number(text('factor')) || 1;
  const costText = text('costoUnitario');
  if (costText) {
    const cost = num(costText);
    if (cost === null || Number.isNaN(cost) || cost < 0) return { ok: false, message: 'El costo tiene que ser un número.' };
    body.costoUnitario = Math.round((cost / factor) * 10_000) / 10_000;
  }
  for (const field of ['pedidoMinimo', 'multiplo'] as const) {
    if (!form.has(field)) continue;
    const raw = text(field);
    if (!raw) {
      body[field] = null;
      continue;
    }
    const value = num(raw);
    if (value === null || Number.isNaN(value) || value <= 0) {
      return { ok: false, message: field === 'pedidoMinimo' ? 'El pedido mínimo tiene que ser mayor que cero.' : 'El «de a cuántos» tiene que ser mayor que cero.' };
    }
    body[field] = value;
  }
  const date = text('listaFecha');
  if (date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, message: 'La fecha de la lista no es válida.' };
    body.listaFecha = date;
  }
  if (form.get('habitual') === 'true') body.habitual = true;
  return { ok: true, body };
}

/** OR-B4-052: the purchase suggestion, one group per usual supplier (null: without one). */
export type SuggestionGroup = {
  proveedor: { id: string; nombre: string } | null;
  productos: Array<{
    productoId: string;
    nombre: string;
    codigoInterno: string;
    variante?: ProductVariant | null;
    codigoProveedor: string | null;
    disponible: number;
    stockMinimo: number;
    cantidadSugerida: number;
    /** F2b: the supplier's box (quantity and cost are per it); null = base unit. */
    unidadCompra?: { nombre: string; factor: number } | null;
    costoUnitario: number | null;
    /** D-PROC-12: an active supplier that lists it cheaper per base unit than the usual one. */
    masBarato?: { proveedor: { id: string; nombre: string }; costoUnidadBase: number } | null;
  }>;
};

/** D-PROC-12 / PROC-V09: GET /productos/:id/proveedores, cheapest per base unit first. */
export interface SupplierComparison {
  producto: { id: string; nombre: string; codigoInterno: string; costo: number | null; stockMinimo: number | null; stock: number };
  proveedores: Array<{
    proveedorId: string;
    proveedor: string;
    activo: boolean;
    plazoPagoDias: number | null;
    codigoProveedor: string | null;
    habitual: boolean;
    presentacion: { nombre: string; factor: number } | null;
    costoUnidadBase: number | null;
    costoCaja: number | null;
    pedidoMinimo: number | null;
    multiplo: number | null;
    listaFecha: string | null;
    ultimaCompra: string | null;
  }>;
}

/** How much more a supplier costs than the cheapest, per base unit, as a whole percent; null for the cheapest or without cost. */
export function overCheapest(cost: number | null, cheapest: number | null): number | null {
  if (cost === null || cheapest === null || cheapest <= 0 || cost <= cheapest) return null;
  return Math.round(((cost - cheapest) / cheapest) * 100);
}

/** The products of one supplier's suggestion the person keeps (quantity above 0). */
export function suggestionItemsFrom(form: FormData): { ok: true; items: Array<{ productoId: string; cantidad: number }> } | { ok: false; message: string } {
  const ids = form.getAll('productoId').map(String);
  const quantities = form.getAll('cantidad').map((v) => num(v));
  const items: Array<{ productoId: string; cantidad: number }> = [];
  for (let i = 0; i < ids.length; i++) {
    const q = quantities[i];
    if (q === null || q === 0) continue;
    if (!(q > 0)) return { ok: false, message: `La cantidad de la fila ${i + 1} tiene que ser mayor a cero.` };
    items.push({ productoId: ids[i], cantidad: q });
  }
  if (items.length === 0) return { ok: false, message: 'Dejá al menos un producto con cantidad.' };
  return { ok: true, items };
}
export interface PurchaseItem {
  id: string;
  productoId: string;
  cantidadPedida: string;
  cantidadRecibida: string;
  costoUnitario: string;
  /** F1c: bought by box (null = base unit); quantities stay in base units, factor frozen. */
  presentacionId?: string | null;
  factor?: string;
  Presentacion?: { nombre: string } | null;
}
export interface Purchase {
  id: string;
  estado: 'BORRADOR' | 'EMITIDA' | 'RECEPCION_PARCIAL' | 'RECIBIDA' | 'CANCELADA' | 'CERRADA';
  /** D-PROC-03: order number per business, assigned when issued (null while a draft). */
  numero?: number | null;
  /** D-PROC-09: why it was cancelled or closed with goods missing. */
  motivoCierre?: string | null;
  total: string;
  fechaOrden: string;
  fechaRecepcionEsperada: string | null;
  Proveedor: Supplier;
  CompraItem: PurchaseItem[];
  RecepcionCompra?: Array<{ id: string; createdAt: string }>;
  /** D-PROC-04/05: what is still owed on the order. */
  saldo?: string;
}

export type SupplierDocumentKind = 'FACTURA' | 'REMITO' | 'NOTA_CREDITO' | 'NOTA_DEBITO';

/** D-PROC-05: a document of the supplier, as the API lists it. */
export interface SupplierDocument {
  id: string;
  tipo: SupplierDocumentKind;
  etiqueta: string;
  fecha: string;
  vencimiento: string;
  importe: string;
  sinAutorizacion: boolean;
  /** Plan v2 stage F: what ARCA said of the receipt, once asked. */
  arca?: ArcaCheck | null;
  motivo: string | null;
  compras: Array<{ compraId: string; importeAplicado: string; ajuste: string; reemplazado: boolean }>;
}

/** SSD-PROC-DOC-001 DOC-V01: a document in the list of every supplier's latest ones. */
export interface RecentDocument extends SupplierDocument {
  proveedorId: string;
  proveedor: string;
  /** D-DOC-12: the ids of its photos, in order. */
  hojas: string[];
}

export const DOCUMENT_KINDS: Array<{ value: SupplierDocumentKind; label: string }> = [
  { value: 'FACTURA', label: 'Factura' },
  { value: 'REMITO', label: 'Remito' },
  { value: 'NOTA_CREDITO', label: 'Nota de crédito' },
  { value: 'NOTA_DEBITO', label: 'Nota de débito' },
];

/** D-PROC-20 / PROC-V14: the orders with something to pay. */
export interface Payables {
  hoy: string;
  total: string;
  vencido: string;
  estaSemana: string;
  ordenes: Array<{
    compraId: string;
    numero: number | null;
    proveedor: { id: string; nombre: string };
    saldo: string;
    documento: string | null;
    vencimiento: string;
    diasAtraso: number;
    grupo: 'VENCIDO' | 'ESTA_SEMANA' | 'MAS_ADELANTE';
  }>;
}

export const DUE_GROUPS: Array<{ key: Payables['ordenes'][number]['grupo']; label: string }> = [
  { key: 'VENCIDO', label: 'Vencido' },
  { key: 'ESTA_SEMANA', label: 'Esta semana' },
  { key: 'MAS_ADELANTE', label: 'Más adelante' },
];

/** D-PROC-04: what arrived, at each line's cost, rounded to cents. */
export function receivedValue(purchase: Pick<Purchase, 'CompraItem'>): number {
  const total = purchase.CompraItem.reduce((sum, item) => sum + Number(item.cantidadRecibida) * Number(item.costoUnitario), 0);
  return Math.round(total * 100) / 100;
}

/** «0008-00010294», «8-10294» or «00010294»: point of sale and number. */
export function parseDocumentNumber(value: string): { puntoVenta: number; numero: number } | null {
  const match = /^\s*(?:(\d{1,5})\s*-\s*)?(\d{1,8})\s*$/.exec(value);
  if (!match) return null;
  const numero = Number(match[2]);
  return numero > 0 ? { puntoVenta: Number(match[1] ?? 0), numero } : null;
}

/** PROC-V11: the document form, applied whole to the order it was opened from. */
export function supplierDocumentFrom(form: FormData):
  | { ok: true; proveedorId: string; body: Record<string, unknown> }
  | { ok: false; message: string } {
  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value.trim() : '';
  };
  const tipo = text('tipo') as SupplierDocumentKind;
  if (!DOCUMENT_KINDS.some((k) => k.value === tipo)) return { ok: false, message: 'Elegí el tipo de documento.' };
  const number = parseDocumentNumber(text('numero'));
  if (!number) return { ok: false, message: 'Escribí el número como figura, por ejemplo 0008-00010294.' };
  const importe = num(form.get('importe'));
  if (importe === null || Number.isNaN(importe)) return { ok: false, message: 'Escribí el importe del documento.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text('fecha'))) return { ok: false, message: 'Elegí la fecha del documento.' };
  const motivo = text('motivo');
  if (motivo && motivo.length < 3) return { ok: false, message: 'El motivo necesita al menos 3 letras.' };
  const cae = text('cae').replace(/\D/g, '');
  if (cae && cae.length !== 14) return { ok: false, message: 'El CAE tiene 14 números.' };
  return {
    ok: true,
    proveedorId: text('proveedorId'),
    body: {
      tipo,
      letra: text('letra') || 'A',
      ...number,
      fecha: text('fecha'),
      ...(text('vencimiento') ? { vencimiento: text('vencimiento') } : {}),
      importe,
      ...(cae ? { cae } : {}),
      sinAutorizacion: form.get('sinAutorizacion') === 'on',
      ...(motivo ? { motivo } : {}),
      compras: [{ compraId: text('compraId'), importeAplicado: importe }],
    },
  };
}

/** Mirrors the canonical matrix (the API still decides). */
export function inventoryAbilities(viewer: ViewerLike) {
  const stockRoles = ['OWNER', 'ADMIN', 'GESTOR_DE_STOCK'];
  return {
    adjust: allows(viewer, 'INVENTORY_ADJUST', stockRoles),
    setMinimum: allows(viewer, 'CATALOG_MANAGE', stockRoles),
    purchases: allows(viewer, 'PURCHASES_MANAGE', stockRoles),
  };
}

/** SSD-INV-001 D-INV-06: how many days ahead the expiry alert looks, 1 to 90, as the business chooses. */
export function noticeDaysFrom(form: FormData): { ok: true; dias: number } | { ok: false; message: string } {
  const raw = form.get('diasAvisoVencimiento');
  const dias = typeof raw === 'string' && raw.trim() !== '' ? Number(raw.trim()) : Number.NaN;
  if (!Number.isInteger(dias) || dias < 1 || dias > 90) return { ok: false, message: 'Los días de aviso van de 1 a 90, en números enteros.' };
  return { ok: true, dias };
}

export const PURCHASE_STATES: Record<Purchase['estado'], { label: string; tone: string }> = {
  BORRADOR: { label: 'Borrador', tone: 'muted' },
  EMITIDA: { label: 'Emitida', tone: 'secondary' },
  RECEPCION_PARCIAL: { label: 'Recibida en parte', tone: 'warning' },
  RECIBIDA: { label: 'Recibida', tone: 'success' },
  CANCELADA: { label: 'Cancelada', tone: 'muted' },
  CERRADA: { label: 'Cerrada con faltante', tone: 'warning' },
};

/** D-PROC-03: «OC 12» once issued; a draft has no number yet. */
export function purchaseNumberLabel(purchase: Pick<Purchase, 'numero'>): string {
  return purchase.numero ? `OC ${purchase.numero}` : 'Borrador';
}

/**
 * D-PROC-09: what can still be done with an order. A draft or an issued order with nothing
 * received can be cancelled; a partly received one can be closed with goods missing.
 */
export function purchaseActions(purchase: Pick<Purchase, 'estado' | 'RecepcionCompra'>) {
  const received = (purchase.RecepcionCompra?.length ?? 0) > 0;
  return {
    cancel: purchase.estado === 'BORRADOR' || (purchase.estado === 'EMITIDA' && !received),
    close: purchase.estado === 'RECEPCION_PARCIAL',
  };
}

/** D-INV-04 A (Owner 2027-01-01): the causes of a manual adjustment. «Otro» needs the reason in words. */
export const ADJUSTMENT_CAUSES = [
  { value: 'CONTEO', label: 'Conteo físico' },
  { value: 'ROTURA', label: 'Rotura' },
  { value: 'VENCIMIENTO', label: 'Vencimiento' },
  { value: 'ROBO_PERDIDA', label: 'Robo o pérdida' },
  { value: 'CONSUMO_INTERNO', label: 'Consumo interno' },
  { value: 'ERROR', label: 'Error de carga' },
  { value: 'OTRO', label: 'Otro' },
] as const;
export type AdjustmentCause = (typeof ADJUSTMENT_CAUSES)[number]['value'];

export function pendingOf(item: PurchaseItem): number {
  return Math.max(0, Number(item.cantidadPedida) - Number(item.cantidadRecibida));
}

const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

/** The box a line was bought in, or null when it was bought by unit. */
export function packOf(item: PurchaseItem): { nombre: string; factor: number } | null {
  const factor = Number(item.factor ?? 1);
  if (!item.Presentacion || !(factor > 1)) return null;
  return { nombre: item.Presentacion.nombre, factor };
}

/** A base-unit quantity told in the line's box: «2 Caja x24 (48 u.)»; by unit, just the number. */
export function packQuantityLabel(baseQuantity: number, item: PurchaseItem): string {
  const pack = packOf(item);
  if (!pack) return String(round4(baseQuantity));
  return `${round4(baseQuantity / pack.factor)} ${pack.nombre} (${round4(baseQuantity)} u.)`;
}

/** What is still to receive, in the line's box (what the receipt form asks for). */
export function pendingInPacks(item: PurchaseItem): number {
  const pack = packOf(item);
  return round4(pendingOf(item) / (pack?.factor ?? 1));
}

/** Boxes to base units; a hair off what was pending (5 u. = 0.2083 boxes) snaps to it. */
function inBaseUnits(boxes: number, factor: number, pending: number | undefined): number {
  const base = round4(boxes * factor);
  return pending !== undefined && Number.isFinite(pending) && Math.abs(base - pending) < 0.01 ? pending : base;
}

/** The cost of one box (the API keeps it per base unit). */
export function packCost(item: PurchaseItem): number {
  return Math.round(Number(item.costoUnitario) * (packOf(item)?.factor ?? 1) * 100) / 100;
}

/** Suggested batch number for a receipt: short purchase id + receipt number (editable). */
export function suggestedBatchNumber(purchase: Pick<Purchase, 'id' | 'RecepcionCompra'>): string {
  return `C${purchase.id.replace(/-/g, '').slice(0, 6).toUpperCase()}-${(purchase.RecepcionCompra?.length ?? 0) + 1}`;
}

/** Days from today (local calendar) until a batch expires; negative when expired. */
export function daysUntil(iso: string, now = new Date()): number {
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const target = new Date(iso);
  return Math.round((Date.UTC(target.getUTCFullYear(), target.getUTCMonth(), target.getUTCDate()) - day(now)) / 86_400_000);
}

export function expiryLabel(iso: string | null, now = new Date()): { label: string; tone: string } {
  if (!iso) return { label: 'Sin vencimiento', tone: 'muted' };
  const days = daysUntil(iso, now);
  if (days < 0) return { label: `Vencido hace ${-days} ${-days === 1 ? 'día' : 'días'}`, tone: 'warning' };
  if (days === 0) return { label: 'Vence hoy', tone: 'warning' };
  if (days <= 7) return { label: `Vence en ${days} ${days === 1 ? 'día' : 'días'}`, tone: 'warning' };
  return { label: new Date(iso).toLocaleDateString('es-AR', { timeZone: 'UTC' }), tone: 'muted' };
}

const num = (value: FormDataEntryValue | undefined | null) => {
  const n = parseArsNumber(value);
  return n !== null && n < 0 ? Number.NaN : n;
};

/** Purchase rows from repeated fields (productoId[], cantidad[], costo[]); blank rows skipped. */
/** A purchase row (F1d: optionally in a presentation; quantity and cost are then per pack). */
export type PurchaseItemInput = { productoId: string; cantidadPedida: number; costoUnitario: number; presentacionId?: string };

export function purchaseItemsFrom(form: FormData):
  | { ok: true; items: PurchaseItemInput[] }
  | { ok: false; message: string } {
  const products = form.getAll('productoId').map(String);
  const quantities = form.getAll('cantidad');
  const costs = form.getAll('costo');
  const presentations = form.getAll('presentacionId').map(String);
  const items: PurchaseItemInput[] = [];
  for (let i = 0; i < products.length; i++) {
    const productoId = products[i];
    const cantidad = num(quantities[i]);
    const costo = num(costs[i]);
    if (!productoId && cantidad === null && costo === null) continue;
    if (!productoId) return { ok: false, message: `Elige el producto de la fila ${i + 1}.` };
    if (!(cantidad && cantidad > 0)) return { ok: false, message: `La cantidad de la fila ${i + 1} tiene que ser mayor a cero.` };
    if (!(costo && costo > 0)) return { ok: false, message: `El costo de la fila ${i + 1} tiene que ser mayor a cero.` };
    const presentacionId = presentations[i] ?? '';
    items.push(presentacionId ? { productoId, cantidadPedida: cantidad, costoUnitario: costo, presentacionId } : { productoId, cantidadPedida: cantidad, costoUnitario: costo });
  }
  if (items.length === 0) return { ok: false, message: 'Agrega al menos un producto.' };
  const seen = new Set<string>();
  for (const item of items) {
    const key = `${item.productoId}|${item.presentacionId ?? ''}`;
    if (seen.has(key)) return { ok: false, message: 'Un producto está repetido; usa una sola fila por producto y presentación.' };
    seen.add(key);
  }
  return { ok: true, items };
}

/**
 * Receipt rows (compraItemId[], recibido[], lote[], vencimiento[], controlaVencimiento[]); a 0/blank
 * quantity is skipped. OR-B4-046 rule 9: the lot number is optional, and the expiry date is asked
 * only for products that control expiry (the API checks it too).
 */
export function receiptItemsFrom(form: FormData):
  | { ok: true; items: Array<{ compraItemId: string; cantidadRecibida: number; numeroLote?: string; vencimiento?: string }> }
  | { ok: false; message: string } {
  const ids = form.getAll('compraItemId').map(String);
  const quantities = form.getAll('recibido');
  const batches = form.getAll('lote').map((v) => String(v).trim());
  const expiries = form.getAll('vencimiento').map((v) => String(v).trim());
  const needsExpiry = form.getAll('controlaVencimiento').map(String);
  // F1c: each row is counted in its box; the API receives base units (boxes × factor).
  const factors = form.getAll('factor').map((v) => Number(v) || 1);
  const pendings = form.getAll('pendiente').map((v) => Number(v));
  const items = [];
  for (let i = 0; i < ids.length; i++) {
    const cantidad = num(quantities[i]);
    if (cantidad === null || cantidad === 0) continue;
    if (Number.isNaN(cantidad) || cantidad < 0) return { ok: false, message: 'Las cantidades recibidas tienen que ser números positivos.' };
    const expiry = expiries[i] ?? '';
    if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) return { ok: false, message: 'La fecha de vencimiento no es válida.' };
    if (!expiry && needsExpiry[i] === '1') {
      return { ok: false, message: 'Indicá la fecha de vencimiento de los productos que la controlan.' };
    }
    items.push({
      compraItemId: ids[i],
      cantidadRecibida: inBaseUnits(cantidad, factors[i] ?? 1, pendings[i]),
      ...(batches[i] ? { numeroLote: batches[i] } : {}),
      ...(expiry ? { vencimiento: expiry } : {}),
    });
  }
  if (items.length === 0) return { ok: false, message: 'Ingresa la cantidad recibida de al menos un producto.' };
  return { ok: true, items };
}

/** Units weighed or measured: up to 3 decimals (grams, millilitres, millimetres); the rest are whole (F1, D8). */
const MEASURED_UNITS = new Set(['KILOGRAMO', 'LITRO', 'METRO']);

/** Why a quantity does not fit the product's unit, in words; null when it does (mirrors the API's quantities.ts). */
export function quantityProblem(unit: string | null | undefined, value: number): string | null {
  if (!Number.isFinite(value) || value <= 0) return 'La cantidad tiene que ser mayor a cero.';
  if (unit && MEASURED_UNITS.has(unit)) {
    const decimals = value.toString().split('.')[1]?.length ?? 0;
    return decimals > 3 ? 'Se aceptan hasta 3 decimales (gramos, mililitros o milímetros).' : null;
  }
  return Number.isInteger(value) ? null : 'Esta unidad se cuenta en números enteros.';
}

/**
 * Signed adjustment from direction + quantity. SSD-INV-001 D-INV-05 A: it follows the product's
 * unit, so a product sold by the kilo takes up to 3 decimals ("0,350") and any other stays whole.
 */
export function adjustmentFrom(
  form: FormData,
): { ok: true; cantidad: number; causa: AdjustmentCause; motivo?: string } | { ok: false; message: string } {
  const qty = parseArsNumber(form.get('cantidad')) ?? Number.NaN;
  const unit = form.get('unidadBase');
  const problem = quantityProblem(typeof unit === 'string' ? unit : '', qty);
  if (problem) return { ok: false, message: problem };
  const causa = ADJUSTMENT_CAUSES.find((c) => c.value === String(form.get('causa') ?? ''))?.value;
  if (!causa) return { ok: false, message: 'Elige el motivo del ajuste.' };
  const detail = String(form.get('detalle') ?? '').trim();
  if (causa === 'OTRO' && !detail) return { ok: false, message: 'Indica el motivo del ajuste.' };
  const cantidad = form.get('direccion') === 'salida' ? -qty : qty;
  return detail ? { ok: true, cantidad, causa, motivo: detail } : { ok: true, cantidad, causa };
}

/* ---------------------------------------------------------------- Opening stock and count (D8) */

/** GET /inventario/conteo: the sheet to count on (OR-B4-046 D8). */
export interface CountSheetRow {
  productoId: string;
  nombre: string;
  codigoInterno: string;
  unidadBase: string;
  controlaVencimiento: boolean;
  variante?: ProductVariant | null;
  stockTotal: number;
  lotes: Array<{ id: string; numeroLote: string; vencimiento: string | null; cantidad: string }>;
}
export interface CountSheet {
  hayMas: boolean;
  productos: CountSheetRow[];
}
export interface CountResult {
  referenciaId: string;
  contados: number;
  ajustados: number;
  diferencias: Array<{ productoId: string; nombre: string; lote: string | null; sistema: number; contado: number; diferencia: number }>;
}

/** GET /inventario/carga-inicial: the products that can still take an opening stock. */
export interface OpeningRow {
  productoId: string;
  nombre: string;
  codigoInterno: string;
  unidadBase: string;
  controlaVencimiento: boolean;
  costo: string;
  stockTotal: number;
}
export interface OpeningSheet {
  total: number;
  productos: OpeningRow[];
}

/** One line of the count sheet: a whole product, one of its lots, or a lot the count finds. */
export interface CountLine {
  key: string;
  kind: 'producto' | 'lote' | 'nuevo';
  productoId: string;
  nombre: string;
  codigoInterno: string;
  loteId: string;
  label: string;
  sistema: number;
  /** The first line of its product (the name is shown once). */
  first: boolean;
}

/**
 * The lines to count: a product that controls expiry is counted lot by lot, plus one line for a lot
 * the count finds (it needs its date); any other product is counted as a whole.
 */
export function countLinesOf(rows: CountSheetRow[]): CountLine[] {
  const lines: CountLine[] = [];
  for (const row of rows) {
    const base = { productoId: row.productoId, nombre: row.nombre, codigoInterno: row.codigoInterno };
    if (!row.controlaVencimiento) {
      lines.push({ ...base, key: row.productoId, kind: 'producto', loteId: '', label: '', sistema: row.stockTotal, first: true });
      continue;
    }
    row.lotes.forEach((lot, i) => {
      lines.push({
        ...base,
        key: lot.id,
        kind: 'lote',
        loteId: lot.id,
        label: `Lote ${lot.numeroLote} · ${expiryLabel(lot.vencimiento).label}`,
        sistema: Number(lot.cantidad),
        first: i === 0,
      });
    });
    lines.push({ ...base, key: `${row.productoId}:nuevo`, kind: 'nuevo', loteId: '', label: 'Otro lote', sistema: 0, first: row.lotes.length === 0 });
  }
  return lines;
}

/** The difference between what was counted and the system: null when blank, NaN when not a valid count. */
export function countDifference(sistema: number, counted: string): number | null {
  const value = parseArsNumber(counted);
  if (value === null) return null;
  if (Number.isNaN(value) || value < 0) return Number.NaN;
  return Math.round((value - sistema) * 1000) / 1000;
}

export type CountItem = {
  productoId: string;
  loteId?: string;
  vencimiento?: string;
  cantidadSistema: number;
  cantidadContada: number;
};

/**
 * Count rows (fila[], productoId[], nombre[], loteId[], vence[], sistema[], contado[]); a blank count is
 * skipped, so whoever counts by parts only sends what they counted.
 */
export function countItemsFrom(form: FormData): { ok: true; items: CountItem[] } | { ok: false; message: string } {
  const kinds = form.getAll('fila').map(String);
  const products = form.getAll('productoId').map(String);
  const names = form.getAll('nombre').map(String);
  const lots = form.getAll('loteId').map(String);
  const dates = form.getAll('vence').map((v) => String(v).trim());
  const systems = form.getAll('sistema').map(String);
  const counts = form.getAll('contado');
  const items: CountItem[] = [];
  for (let i = 0; i < products.length; i++) {
    const counted = parseArsNumber(counts[i]);
    if (counted === null) continue;
    const name = `«${names[i] || 'un producto'}»`;
    if (Number.isNaN(counted) || counted < 0) return { ok: false, message: `Lo contado de ${name} tiene que ser un número, 0 o más.` };
    if (kinds[i] === 'nuevo') {
      if (counted === 0) continue;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dates[i] ?? '')) return { ok: false, message: `Indicá la fecha del otro lote de ${name}.` };
      items.push({ productoId: products[i], vencimiento: dates[i], cantidadSistema: 0, cantidadContada: counted });
      continue;
    }
    items.push({
      productoId: products[i],
      ...(kinds[i] === 'lote' ? { loteId: lots[i] } : {}),
      cantidadSistema: Number(systems[i]),
      cantidadContada: counted,
    });
  }
  if (items.length === 0) return { ok: false, message: 'Escribí lo que contaste en al menos un renglón.' };
  return { ok: true, items };
}

export type OpeningItem = {
  productoId: string;
  cantidad: number;
  vencimiento?: string;
  numeroLote?: string;
  costoUnitario?: number;
};

/** Opening rows (productoId[], nombre[], controla[], cantidad[], vence[], lote[], costo[]); a blank or 0 quantity is skipped. */
export function openingItemsFrom(form: FormData): { ok: true; items: OpeningItem[] } | { ok: false; message: string } {
  const products = form.getAll('productoId').map(String);
  const names = form.getAll('nombre').map(String);
  const controls = form.getAll('controla').map(String);
  const quantities = form.getAll('cantidad');
  const dates = form.getAll('vence').map((v) => String(v).trim());
  const lots = form.getAll('lote').map((v) => String(v).trim());
  const costs = form.getAll('costo');
  const items: OpeningItem[] = [];
  for (let i = 0; i < products.length; i++) {
    const cantidad = parseArsNumber(quantities[i]);
    if (cantidad === null || cantidad === 0) continue;
    const name = `«${names[i] || 'un producto'}»`;
    if (Number.isNaN(cantidad) || cantidad < 0) return { ok: false, message: `La cantidad de ${name} tiene que ser un número positivo.` };
    const date = dates[i] ?? '';
    if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, message: `La fecha de ${name} no es válida.` };
    const controlled = controls[i] === '1';
    if (controlled && !date) return { ok: false, message: `${name} controla vencimiento: indicá la fecha del lote.` };
    const costo = parseArsNumber(costs[i]);
    if (costo !== null && (Number.isNaN(costo) || costo < 0)) return { ok: false, message: `El costo de ${name} no es válido.` };
    items.push({
      productoId: products[i],
      cantidad,
      ...(controlled ? { vencimiento: date } : {}),
      ...(lots[i] ? { numeroLote: lots[i] } : {}),
      ...(costo !== null ? { costoUnitario: costo } : {}),
    });
  }
  if (items.length === 0) return { ok: false, message: 'Escribí la cantidad de al menos un producto.' };
  return { ok: true, items };
}

export function countMessage(result: Pick<CountResult, 'contados' | 'ajustados'>): string {
  if (result.ajustados === 0) return 'Conteo registrado: todo lo que contaste coincide con el sistema.';
  return `Conteo registrado: ajustamos el stock de ${result.ajustados} de ${result.contados} ${result.contados === 1 ? 'renglón contado' : 'renglones contados'}.`;
}

export function openingMessage(result: { productos: number; lotes: number }): string {
  const products = `${result.productos} ${result.productos === 1 ? 'producto' : 'productos'}`;
  return result.lotes === result.productos
    ? `Cargamos el stock inicial de ${products}.`
    : `Cargamos el stock inicial de ${products} (${result.lotes} lotes).`;
}

/** A quantity or a cost as the person writes it (es-AR decimals, no thousands separator). */
export function editableNumber(value: string | number): string {
  return Number(value).toLocaleString('es-AR', { maximumFractionDigits: 4, useGrouping: false });
}

/** What the person reads after receiving goods; D10: the prices left to review in Mercadería. */
export function receptionMessage(pricesToReview: number | undefined): string {
  const base = 'Mercadería recibida. El stock ya está actualizado.';
  if (!pricesToReview) return base;
  const which = pricesToReview === 1 ? '1 producto entró' : `${pricesToReview} productos entraron`;
  return `${base} ${which} con otro costo: su precio se revisa en Mercadería.`;
}

/** Plan v2 stage H: one product of today's suggested count, as `GET /inventario/conteo/sugerido` answers. */
export interface DailyCountItem {
  productoId: string;
  nombre: string;
  codigoInterno: string;
  unidadBase: string;
  contadoEn: string | null;
  stock: number;
  razon: 'COMPRA' | 'DIFERENCIA' | 'ANTIGUO';
  /** Why, in a few words («Entró por compra el 27/12»). */
  motivo: string;
}

/** The count sheet filtered to one product of the suggestion, by its own code. */
export function dailyCountLink(item: Pick<DailyCountItem, 'codigoInterno'>): string {
  return `/panel/inventario/conteo?q=${encodeURIComponent(item.codigoInterno)}`;
}
