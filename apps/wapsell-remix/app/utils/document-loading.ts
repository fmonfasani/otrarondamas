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
  motivo: string;
  notas: string;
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

/** D-DOC-08: what was invoiced and did not arrive, at each line's cost. */
export function draftShortage(lines: ReadonlyArray<Pick<DraftLine, 'cantidad' | 'recibido' | 'costo'>>) {
  const total = lines.reduce((sum, line) => {
    const cantidad = parseArsNumber(line.cantidad);
    const recibido = receivedOf(line);
    const costo = parseArsNumber(line.costo);
    if (cantidad === null || recibido === null || costo === null) return sum;
    if ([cantidad, recibido, costo].some(Number.isNaN)) return sum;
    return sum + Math.max(cantidad - recibido, 0) * costo;
  }, 0);
  return Math.round(total * 100) / 100;
}

/** The lines' total at cost, to compare with the document's total. */
export function draftTotal(lines: ReadonlyArray<Pick<DraftLine, 'cantidad' | 'costo'>>) {
  const total = lines.reduce((sum, line) => {
    const cantidad = parseArsNumber(line.cantidad);
    const costo = parseArsNumber(line.costo);
    return cantidad === null || costo === null || Number.isNaN(cantidad) || Number.isNaN(costo)
      ? sum
      : sum + cantidad * costo;
  }, 0);
  return Math.round(total * 100) / 100;
}

type Problem = { ok: false; message: string };
type LineBody = { productoId: string; codigoProveedor?: string; cantidad: number; costoUnitario: number; recibido: number; vencimiento?: string };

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
  const motivo = header.motivo.trim();
  if (motivo && motivo.length < 3) return { ok: false as const, message: 'El motivo necesita al menos 3 letras.' };
  return { ok: true as const, number, importe, cae, motivo };
}

/** One line's body, or what to fix in it (`n` is its number on screen). */
function lineBody(line: DraftLine, n: number, controlsExpiry: (productId: string) => boolean): LineBody | Problem {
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
  return {
    productoId: line.productoId,
    ...(codigo ? { codigoProveedor: codigo } : {}),
    cantidad,
    costoUnitario: costo,
    recibido,
    ...(line.vencimiento && recibido > 0 ? { vencimiento: line.vencimiento } : {}),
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
  for (const [index, line] of typed.entries()) {
    const body = lineBody(line, index + 1, controlsExpiry);
    if ('ok' in body) return body;
    renglones.push(body);
  }
  if (new Set(renglones.map((r) => r.productoId)).size !== renglones.length) {
    return { ok: false, message: 'Un producto está en dos renglones: juntalos en uno.' };
  }
  if (!renglones.some((r) => r.recibido > 0)) {
    return { ok: false, message: 'Marcá lo que llegó: no hay nada para sumar al stock.' };
  }
  const { number, importe, cae, motivo } = fields;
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
      sinAutorizacion: header.sinAutorizacion,
      ...(motivo ? { motivo } : {}),
      ...(notas ? { notas } : {}),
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
  };
}
