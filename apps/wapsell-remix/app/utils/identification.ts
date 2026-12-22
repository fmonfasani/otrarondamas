/**
 * SSD-INV-QR-001 — shapes of /catalogo/identificacion, /catalogo/etiquetas/impresiones and
 * /inventario/sesiones, and pure helpers for the Etiquetas and Inventarios screens. No I/O.
 */

export interface QrView {
  identificadorId: string;
  token: string;
  /** «WPS-7KX9M2QA», printed under the QR. */
  codigo: string;
  /** What the QR encodes: the store's page for the token. */
  url: string;
}

export interface IdentificationRow {
  id: string;
  nombre: string;
  codigoInterno: string;
  codigoBarras: string | null;
  unidadBase: string;
  familia: string;
  qr: QrView | null;
  otrosCodigos: number;
}

export interface IdentificationList {
  total: number;
  pagina: number;
  porPagina: number;
  resumen: { productos: number; conQr: number; sinQr: number; sinCodigoFabricante: number };
  productos: IdentificationRow[];
}

export type IdentifierType = 'EAN13' | 'EAN8' | 'UPC' | 'GTIN14' | 'PROVEEDOR' | 'OTRO';

export interface IdentificationDetail {
  producto: {
    id: string;
    nombre: string;
    codigoInterno: string;
    codigoBarras: string | null;
    unidadBase: string;
    activo: boolean;
    publicado: boolean;
  };
  qr: QrView | null;
  presentaciones: Array<{ id: string; nombre: string; codigoBarras: string | null; factorConversion: number }>;
  codigosProveedor: Array<{ codigo: string; proveedor: { id: string; nombre: string } }>;
  identificadores: Array<{
    id: string;
    tipo: IdentifierType;
    nombreTipo: string;
    valor: string;
    origen: string;
    activo: boolean;
    desactivadoAt: string | null;
    createdAt: string;
    Proveedor: { id: string; nombre: string } | null;
  }>;
  qrAnteriores: Array<{ codigo: string; desactivadoAt: string | null }>;
  impresiones: Array<{ id: string; estado: PrintState; anchoPapel: number; createdAt: string; intentos: number; copias: number }>;
}

export type PrintState = 'CREADO' | 'ENVIADO' | 'ACEPTADO' | 'COMPLETADO' | 'FALLIDO';

export interface PrintLabel {
  productoId: string;
  nombre: string;
  codigoInterno: string;
  copias: number;
  vigente: boolean;
  qr: QrView;
}

export interface PrintJob {
  id: string;
  estado: PrintState;
  anchoPapel: 58 | 80;
  medio: string;
  impresora: string | null;
  totalEtiquetas: number;
  etiquetasConfirmadas: number | null;
  intentos: number;
  error: string | null;
  createdAt: string;
  creadoPor: { id: string; nombre: string };
  etiquetas: PrintLabel[];
}

export interface PrintJobRow extends Omit<PrintJob, 'etiquetas'> {
  productos: number;
}

export const IDENTIFIER_TYPES: Array<{ value: IdentifierType; label: string }> = [
  { value: 'EAN13', label: 'EAN-13 (fabricante)' },
  { value: 'UPC', label: 'UPC (fabricante)' },
  { value: 'EAN8', label: 'EAN-8 (fabricante)' },
  { value: 'GTIN14', label: 'GTIN-14 (bulto)' },
  { value: 'PROVEEDOR', label: 'Código de proveedor' },
  { value: 'OTRO', label: 'Código propio' },
];

export const IDENTIFICATION_FILTERS = [
  { value: '', label: 'Todos' },
  { value: 'sin-qr', label: 'Sin QR Wapsell' },
  { value: 'con-qr', label: 'Con QR Wapsell' },
  { value: 'sin-codigo', label: 'Sin código de fabricante' },
] as const;

/** §12.1 in words, with the tone of its pill. «Enviada» never says the paper came out. */
export const PRINT_STATES: Record<PrintState, { label: string; tone: string }> = {
  CREADO: { label: 'Lista para imprimir', tone: 'muted' },
  ENVIADO: { label: 'Enviada a la impresora', tone: 'secondary' },
  ACEPTADO: { label: 'Aceptada por la impresora', tone: 'secondary' },
  COMPLETADO: { label: 'Impresa', tone: 'success' },
  FALLIDO: { label: 'Falló', tone: 'danger' },
};

export const MAX_COPIES = 50;
export const MAX_LABELS = 2000;

/** The products ticked on the list with their copies, as POST /catalogo/etiquetas/impresiones wants. */
export function printItemsFrom(
  form: FormData,
): { ok: true; items: Array<{ productoId: string; copias: number }>; total: number } | { ok: false; message: string } {
  const ids = [...new Set(form.getAll('producto').map(String).filter(Boolean))];
  if (ids.length === 0) return { ok: false, message: 'Elegí al menos un producto para imprimir.' };
  const items: Array<{ productoId: string; copias: number }> = [];
  for (const id of ids) {
    const raw = String(form.get(`copias-${id}`) ?? '1').trim() || '1';
    const copias = Number(raw);
    if (!Number.isInteger(copias) || copias < 1 || copias > MAX_COPIES) {
      return { ok: false, message: `Las copias van de 1 a ${MAX_COPIES} por producto.` };
    }
    items.push({ productoId: id, copias });
  }
  const total = items.reduce((sum, item) => sum + item.copias, 0);
  if (total > MAX_LABELS) return { ok: false, message: `Son ${total} etiquetas: imprimí hasta ${MAX_LABELS} por vez.` };
  return { ok: true, items, total };
}

export function paperWidthFrom(form: FormData): 58 | 80 {
  return String(form.get('anchoPapel')) === '80' ? 80 : 58;
}

/**
 * §8.2: the labels of a job, one per copy, in order. A label whose QR was replaced after the job
 * was made is left out (it would print a code that no longer resolves).
 */
export function labelsToPrint(labels: PrintLabel[]): PrintLabel[] {
  return labels.filter((label) => label.vigente).flatMap((label) => Array.from({ length: label.copias }, () => label));
}

/** §8.2: the QR size on each paper width, in millimetres (big enough for a phone camera). */
export function qrSizeMm(width: 58 | 80): number {
  return width === 80 ? 38 : 30;
}

// ─── Inventarios ────────────────────────────────────────────────────────────────────────────

export type SessionState = 'ABIERTA' | 'CERRADA' | 'APROBADA' | 'ANULADA';

export const SESSION_STATES: Record<SessionState, { label: string; tone: string }> = {
  ABIERTA: { label: 'Contando', tone: 'secondary' },
  CERRADA: { label: 'Por aprobar', tone: 'warning' },
  APROBADA: { label: 'Ajustes aprobados', tone: 'success' },
  ANULADA: { label: 'Anulado', tone: 'muted' },
};

export interface SessionRow {
  id: string;
  estado: SessionState;
  nota: string | null;
  createdAt: string;
  cerradaAt: string | null;
  aprobadaAt: string | null;
  anuladaAt: string | null;
  ubicacion: string;
  creadaPor: { id: string; nombre: string };
  productos: number;
  lecturas: number;
}

export interface SessionList {
  total: number;
  pagina: number;
  porPagina: number;
  resumen: { abiertas: number; porAprobar: number; aprobadas: number };
  sesiones: SessionRow[];
}

export interface SessionCount {
  id: string;
  cantidadContada: number;
  updatedAt: string;
  producto: { id: string; nombre: string; codigoInterno: string; unidadBase: string; controlaVencimiento: boolean };
}

export interface SessionRead {
  id: string;
  tipo: 'ESCANEO' | 'MANUAL' | 'CORRECCION';
  fuente: 'CAMARA' | 'LECTOR' | 'TECLADO';
  codigoLeido: string | null;
  cantidad: number;
  cantidadResultante: number;
  motivo: string | null;
  createdAt: string;
  producto: { id: string; nombre: string };
  presentacion: string | null;
  usuario: string;
}

export interface SessionDetail {
  id: string;
  estado: SessionState;
  nota: string | null;
  createdAt: string;
  cerradaAt: string | null;
  aprobadaAt: string | null;
  anuladaAt: string | null;
  referenciaAjuste: string | null;
  ubicacion: { id: string; nombre: string };
  creadaPor: { id: string; nombre: string };
  conteos: SessionCount[];
  lecturas: SessionRead[];
}

export interface ScanResult {
  lectura: { id: string; tipo: string; cantidad: number; createdAt: string };
  producto: { id: string; nombre: string; codigoInterno: string; unidadBase: string; controlaVencimiento: boolean };
  presentacion: { id: string; nombre: string } | null;
  conteo: { id: string; cantidadContada: number };
  aviso: string | null;
}

export interface ReconciliationRow {
  conteoId: string;
  producto: { id: string; nombre: string; codigoInterno: string; unidadBase: string; controlaVencimiento: boolean };
  teorico: number;
  fisico: number;
  diferencia: number;
  stockActual: number;
  cambioDesdeCierre: boolean;
  seAjusta: boolean;
}

export interface Reconciliation {
  sesion: { id: string; estado: SessionState; cerradaAt: string | null; aprobadaAt: string | null; referenciaAjuste: string | null };
  resumen: { productos: number; conDiferencia: number; aAjustar: number; porLote: number; cambiaronDesdeCierre: number };
  filas: ReconciliationRow[];
}

export const READ_SOURCES = [
  { value: 'LECTOR', label: 'Pistola lectora' },
  { value: 'CAMARA', label: 'Cámara' },
  { value: 'TECLADO', label: 'Escrito a mano' },
] as const;
export type ReadSource = (typeof READ_SOURCES)[number]['value'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** «24», «1,5»: a positive quantity as people type it, or null when it is not one. */
export function parseQuantity(raw: string): number | null {
  const text = raw.trim().replace(/\s/g, '');
  if (!text) return null;
  const normalized = text.includes(',') ? text.replace(/\./g, '').replace(',', '.') : text;
  if (!/^\d+(\.\d{1,3})?$/.test(normalized)) return null;
  const value = Number(normalized);
  return value > 0 ? value : null;
}

/** Body for POST /inventario/sesiones/:id/lecturas from the scan form. */
export function scanBodyFrom(
  form: FormData,
): { ok: true; body: { codigo: string; fuente: ReadSource; claveIdempotencia: string; cantidad?: number } } | { ok: false; message: string } {
  const codigo = String(form.get('codigo') ?? '').trim();
  if (!codigo) return { ok: false, message: 'Escaneá o escribí un código.' };
  const key = String(form.get('clave') ?? '');
  if (!UUID.test(key)) return { ok: false, message: 'Recargá la pantalla y volvé a escanear.' };
  const fuente = READ_SOURCES.find((s) => s.value === form.get('fuente'))?.value ?? 'LECTOR';
  const rawQty = String(form.get('cantidad') ?? '').trim();
  if (!rawQty) return { ok: true, body: { codigo, fuente, claveIdempotencia: key } };
  const cantidad = parseQuantity(rawQty);
  if (cantidad === null) return { ok: false, message: 'La cantidad es un número mayor a cero (hasta 3 decimales).' };
  return { ok: true, body: { codigo, fuente, claveIdempotencia: key, cantidad } };
}

/** D-INVQR-09: the API's answer when no product has the code read (404 with this `code`). */
export const UNKNOWN_CODE = 'CODIGO_NO_ENCONTRADO';

/** A read whose code no product has yet: the count offers to attach it to one (D-INVQR-09). */
export interface UnknownRead {
  codigo: string;
  fuente: ReadSource;
  cantidad: string;
}

/** The read that failed, kept so «Asociar y contar» can repeat it. */
export function unknownReadFrom(form: FormData): UnknownRead {
  return {
    codigo: String(form.get('codigo') ?? '').trim(),
    fuente: READ_SOURCES.find((s) => s.value === form.get('fuente'))?.value ?? 'LECTOR',
    cantidad: String(form.get('cantidad') ?? '').trim(),
  };
}

/**
 * D-INVQR-09 «Asociar y contar»: the product chosen for an unknown code. The type of code is left
 * to the API, which tells a manufacturer barcode from the business's own code.
 */
export function attachBodyFrom(
  form: FormData,
): { ok: true; productoId: string; body: { valor: string } } | { ok: false; message: string } {
  const productoId = String(form.get('productoId') ?? '');
  if (!UUID.test(productoId)) return { ok: false, message: 'Elegí el producto al que pertenece el código.' };
  const valor = String(form.get('codigo') ?? '').trim();
  if (!valor) return { ok: false, message: 'Volvé a escanear el código.' };
  if (valor.length > 80) return { ok: false, message: 'El código es demasiado largo.' };
  return { ok: true, productoId, body: { valor } };
}

/** Body for PATCH /inventario/sesiones/:id/conteos/:conteoId (a correction, with its reason). */
export function correctionBodyFrom(
  form: FormData,
): { ok: true; conteoId: string; body: { cantidad: number; motivo: string; claveIdempotencia: string } } | { ok: false; message: string } {
  const conteoId = String(form.get('conteoId') ?? '');
  const key = String(form.get('clave') ?? '');
  if (!UUID.test(conteoId) || !UUID.test(key)) return { ok: false, message: 'Recargá la pantalla y volvé a intentar.' };
  const raw = String(form.get('cantidad') ?? '').trim();
  const cantidad = raw === '0' ? 0 : parseQuantity(raw);
  if (cantidad === null) return { ok: false, message: 'La cantidad es un número, 0 o más.' };
  const motivo = String(form.get('motivo') ?? '').trim();
  if (!motivo) return { ok: false, message: 'Contá por qué corregís el conteo.' };
  if (motivo.length > 160) return { ok: false, message: 'El motivo tiene hasta 160 caracteres.' };
  return { ok: true, conteoId, body: { cantidad, motivo, claveIdempotencia: key } };
}

const amount = (value: number) => value.toLocaleString('es-AR', { maximumFractionDigits: 3 });

/** «+3», «−4», «0»: a difference with its sign. */
export function signed(value: number): string {
  if (value === 0) return '0';
  return `${value > 0 ? '+' : '−'}${amount(Math.abs(value))}`;
}

/** «Coca-Cola: 12 contadas» after a read; a box says how many units it added. */
export function scanMessage(result: ScanResult): string {
  const added = result.presentacion ? ` (${result.presentacion.nombre}: +${amount(result.lectura.cantidad)})` : '';
  return `${result.producto.nombre}: ${amount(result.conteo.cantidadContada)} contadas${added}.`;
}

function csvCell(value: string | number): string {
  const text = String(value);
  return /[;"\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** «Exportar informe» (§11 Vista 5): the differences as a CSV that Excel opens in Spanish (;). */
export function reconciliationCsv(rows: ReconciliationRow[]): string {
  const head = ['Código', 'Producto', 'Unidad', 'Teórico', 'Físico', 'Diferencia', 'Se ajusta'];
  const lines = rows.map((row) =>
    [
      row.producto.codigoInterno,
      row.producto.nombre,
      row.producto.unidadBase,
      amount(row.teorico),
      amount(row.fisico),
      signed(row.diferencia),
      row.seAjusta ? 'Sí' : row.producto.controlaVencimiento && row.diferencia !== 0 ? 'Por lote' : 'No',
    ]
      .map(csvCell)
      .join(';'),
  );
  return [head.join(';'), ...lines].join('\n');
}

/** What approving does, in one sentence for the confirmation. */
export function approvalSummary(summary: Reconciliation['resumen']): string {
  if (summary.aAjustar === 0) return 'No hay diferencias para ajustar: aprobar solo cierra el inventario.';
  const products = `${summary.aAjustar} ${summary.aAjustar === 1 ? 'producto' : 'productos'}`;
  const byLot =
    summary.porLote > 0
      ? ` ${summary.porLote} con vencimiento se ajustan lote por lote en Conteo físico.`
      : '';
  return `Se ajusta el stock de ${products} a lo contado.${byLot}`;
}
