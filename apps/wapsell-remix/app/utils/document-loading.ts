import { parseArsNumber } from './format';
import { parseDocumentNumber } from './inventory';

/**
 * SSD-PROC-DOC-001 stage E1 (DOC-V02, DOC-V03): loading a supplier's invoice or delivery note in
 * one step. Pure rules of the panel: the API checks everything again.
 */

export type LoadKind = 'FACTURA' | 'REMITO';

export const LETTERS = ['A', 'B', 'C', 'M', 'E', 'X'] as const;

/** A product as the matcher returns it. */
export interface MatchedProduct {
  id: string;
  nombre: string;
  codigoInterno: string;
  costo: string;
  controlaVencimiento: boolean;
}

export interface MatchResult {
  producto: MatchedProduct | null;
  via: 'CODIGO_PROVEEDOR' | 'CODIGO_BARRAS' | null;
  sugerencias: MatchedProduct[];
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
  };
  proveedor: { id: string; nombre: string; activo: boolean } | null;
  repetido: { id: string; fecha: string } | null;
}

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
  sinAutorizacion: boolean;
  /** D-DOC-03: the line prices are printed without IVA (an «A» invoice usually). */
  preciosSinIva: boolean;
  motivo: string;
  notas: string;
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

/** D-DOC-03: the cost that will be kept for a printed price, to show it before confirming. */
export function keptCost(line: Pick<DraftLine, 'costo' | 'alicuota'>, withoutIva: boolean, rule: CostRule) {
  const gross = grossOf(line, withoutIva);
  if (gross === null || Number.isNaN(gross)) return null;
  const kept = rule === 'NETO' ? gross / (1 + Number(line.alicuota || '21') / 100) : gross;
  return Math.round(kept * 10000) / 10000;
}

/** D-DOC-08: what was invoiced and did not arrive, at what the document charges for it. */
export function draftShortage(
  lines: ReadonlyArray<Pick<DraftLine, 'cantidad' | 'recibido' | 'costo'> & Partial<Pick<DraftLine, 'alicuota'>>>,
  withoutIva = false,
) {
  const total = lines.reduce((sum, line) => {
    const cantidad = parseArsNumber(line.cantidad);
    const recibido = receivedOf(line);
    const costo = grossOf({ costo: line.costo, alicuota: line.alicuota ?? '21' }, withoutIva);
    if (cantidad === null || recibido === null || costo === null) return sum;
    if ([cantidad, recibido, costo].some(Number.isNaN)) return sum;
    return sum + Math.max(cantidad - recibido, 0) * costo;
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

/**
 * The body of `POST /proveedores/:id/documentos/cargar`, or what to fix first. Lines without
 * anything typed are skipped; a line with a product needs quantity and cost.
 */
export function loadBodyFrom(
  header: DraftHeader,
  lines: ReadonlyArray<DraftLine>,
  controlsExpiry: (productId: string) => boolean,
):
  | { ok: true; proveedorId: string; body: Record<string, unknown> }
  | { ok: false; message: string } {
  if (!header.proveedorId) return { ok: false, message: 'Elegí el proveedor.' };
  const number = parseDocumentNumber(header.numero);
  if (!number) return { ok: false, message: 'Escribí el número como figura, por ejemplo 0008-00010294.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(header.fecha)) return { ok: false, message: 'Elegí la fecha del documento.' };
  const importe = parseArsNumber(header.importe);
  if (importe === null || Number.isNaN(importe) || importe < 0) {
    return { ok: false, message: 'Escribí el total del documento.' };
  }
  const cae = header.cae.replace(/\D/g, '');
  if (cae && cae.length !== 14) return { ok: false, message: 'El CAE tiene 14 números.' };
  const motivo = header.motivo.trim();
  if (motivo && motivo.length < 3) return { ok: false, message: 'El motivo necesita al menos 3 letras.' };

  const typed = lines.filter((l) => l.productoId || l.codigo.trim() || l.descripcion.trim() || l.cantidad.trim());
  if (typed.length === 0) return { ok: false, message: 'Agregá los renglones del documento.' };
  const renglones = [];
  for (const [index, line] of typed.entries()) {
    const n = index + 1;
    if (!line.productoId) return { ok: false, message: `Renglón ${n}: elegí el producto o crealo.` };
    const cantidad = parseArsNumber(line.cantidad);
    if (cantidad === null || Number.isNaN(cantidad) || cantidad <= 0) {
      return { ok: false, message: `Renglón ${n}: escribí la cantidad facturada.` };
    }
    const costo = parseArsNumber(line.costo);
    if (costo === null || Number.isNaN(costo) || costo < 0) {
      return { ok: false, message: `Renglón ${n}: escribí el costo por unidad.` };
    }
    const recibido = receivedOf(line);
    if (recibido === null || Number.isNaN(recibido) || recibido < 0) {
      return { ok: false, message: `Renglón ${n}: escribí cuánto llegó.` };
    }
    if (recibido > cantidad) return { ok: false, message: `Renglón ${n}: llegó más de lo facturado.` };
    if (recibido > 0 && controlsExpiry(line.productoId) && !line.vencimiento) {
      return { ok: false, message: `Renglón ${n}: ese producto controla vencimiento, indicá la fecha.` };
    }
    renglones.push({
      productoId: line.productoId,
      ...(line.codigo.trim() ? { codigoProveedor: line.codigo.trim() } : {}),
      cantidad,
      costoUnitario: costo,
      ...(header.preciosSinIva ? { alicuotaIva: Number(line.alicuota || '21') } : {}),
      recibido,
      ...(line.vencimiento && recibido > 0 ? { vencimiento: line.vencimiento } : {}),
    });
  }
  if (new Set(renglones.map((r) => r.productoId)).size !== renglones.length) {
    return { ok: false, message: 'Un producto está en dos renglones: juntalos en uno.' };
  }
  if (!renglones.some((r) => r.recibido > 0)) {
    return { ok: false, message: 'Marcá lo que llegó: no hay nada para sumar al stock.' };
  }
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
      sinAutorizacion: header.sinAutorizacion,
      ...(header.preciosSinIva ? { preciosSinIva: true } : {}),
      ...(motivo ? { motivo } : {}),
      ...(header.notas.trim() ? { notas: header.notas.trim() } : {}),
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
  };
}

/** A fresh idempotency key for the quick create (BR-ALTA-010): a retry makes no second product. */
export function randomKey() {
  return globalThis.crypto.randomUUID();
}
