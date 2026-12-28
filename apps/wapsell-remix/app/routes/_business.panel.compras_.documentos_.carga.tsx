import { parseFormData } from '@remix-run/form-data-parser';
import { data, type ActionFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, apiUpload } from '~/services/api.server';
import type { Hierarchy } from '~/utils/catalog';
import type { AiStatus, DocumentReading, MatchResult, QrReading, QuantityFormat, SupplierFormat } from '~/utils/document-loading';
import { QUICK_CREATE_PATH, quickCreatePayload } from '~/utils/quick-create';

/** Each sheet: a photo or the PDF the supplier mailed (the API checks it again). */
export const SHEET_UPLOAD_MAX_BYTES = 10 * 1024 * 1024;
export const MAX_SHEETS = 5;

export type DocumentLoadingAnswer =
  | { ok: true; intent: 'qr'; lectura: QrReading }
  | { ok: true; intent: 'match'; renglones: MatchResult[] }
  | {
      ok: true;
      intent: 'load';
      documento: { id: string; etiqueta: string };
      compra: { id: string; numero: number | null; estado: string; saldo: string };
      faltante: string;
      proveedorId: string;
      formatoAprendido: QuantityFormat | null;
    }
  | { ok: true; intent: 'attach'; hojas: number; repetidaEn: string[] }
  | {
      ok: true;
      intent: 'create';
      linea: string;
      producto: { id: string; nombre: string; codigoInterno: string; costo: string; controlaVencimiento: boolean };
    }
  | { ok: true; intent: 'reviewed'; id: string }
  | { ok: true; intent: 'read'; lectura: DocumentReading }
  | { ok: true; intent: 'ia'; ia: AiStatus }
  | { ok: true; intent: 'formato'; proveedorId: string; formato: SupplierFormat | null }
  | { ok: false; message: string; code?: string };

type Form = FormData;
type Answer = DocumentLoadingAnswer | { ok: false; message: string; status: number };

const text = (form: Form, name: string) => String(form.get(name) ?? '').trim();
const supplierOf = (form: Form) => encodeURIComponent(text(form, 'proveedorId'));
const needSupplier = { ok: false as const, message: 'Elegí el proveedor.', status: 400 };

async function readQr(token: string, form: Form): Promise<Answer> {
  const lectura = await apiRequest<QrReading>(token, '/compras/documentos/qr', {
    method: 'POST',
    body: JSON.stringify({ texto: text(form, 'texto') }),
  });
  return { ok: true, intent: 'qr', lectura };
}

async function matchLines(token: string, form: Form): Promise<Answer> {
  if (!supplierOf(form)) return needSupplier;
  const renglones = await apiRequest<MatchResult[]>(token, `/proveedores/${supplierOf(form)}/documentos/emparejar`, {
    method: 'POST',
    body: text(form, 'renglones'),
  });
  return { ok: true, intent: 'match', renglones };
}

async function loadDocument(token: string, form: Form): Promise<Answer> {
  if (!supplierOf(form)) return needSupplier;
  const done = await apiRequest<Extract<DocumentLoadingAnswer, { intent: 'load' }>>(
    token,
    `/proveedores/${supplierOf(form)}/documentos/cargar`,
    { method: 'POST', body: text(form, 'cuerpo') },
  );
  return {
    ok: true,
    intent: 'load',
    documento: { id: done.documento.id, etiqueta: done.documento.etiqueta },
    compra: done.compra,
    faltante: String(done.faltante),
    proveedorId: text(form, 'proveedorId'),
    formatoAprendido: done.formatoAprendido ?? null,
  };
}

async function attachSheets(token: string, form: Form): Promise<Answer> {
  const documentId = encodeURIComponent(text(form, 'documentoId'));
  const files = form.getAll('archivo').filter((f): f is File => f instanceof File && f.size > 0);
  if (!supplierOf(form) || !documentId || files.length === 0) {
    return { ok: false, message: 'Elegí las fotos del documento.', status: 400 };
  }
  const repeated: string[] = [];
  for (const file of files.slice(0, MAX_SHEETS)) {
    const upload = new FormData();
    upload.append('archivo', file, file.name || 'hoja.jpg');
    const sheet = await apiUpload<{ repetidaEn: string | null }>(
      token,
      `/proveedores/${supplierOf(form)}/documentos/${documentId}/hojas`,
      upload,
    );
    if (sheet.repetidaEn) repeated.push(sheet.repetidaEn);
  }
  return { ok: true, intent: 'attach', hojas: Math.min(files.length, MAX_SHEETS), repetidaEn: repeated };
}

/** D-DOC-10: the product of a line, made with the quick create's rules (SSD-CAT-ALTA-001). */
async function createProduct(token: string, form: Form): Promise<Answer> {
  const hierarchy = await apiRequest<Hierarchy>(token, '/catalogo/jerarquia');
  const built = quickCreatePayload(Object.fromEntries(form), hierarchy);
  if (!built.ok) return { ok: false, message: built.message, status: 400 };
  const made = await apiRequest<{ producto: Extract<DocumentLoadingAnswer, { intent: 'create' }>['producto'] }>(token, QUICK_CREATE_PATH, {
    method: 'POST',
    body: JSON.stringify({ ...built.body, desdeDocumento: true, controlaVencimiento: form.get('controlaVencimiento') === 'true' }),
  });
  return { ok: true, intent: 'create', linea: text(form, 'linea'), producto: made.producto };
}

/** DOC-V04 «Listo»: the product leaves «Nuevos para revisar». */
async function markReviewed(token: string, form: Form): Promise<Answer> {
  const id = text(form, 'productoId');
  await apiRequest(token, `/catalogo/productos/${encodeURIComponent(id)}/revisado`, { method: 'POST' });
  return { ok: true, intent: 'reviewed', id };
}

/** E2 (D-DOC-05): the lines of the chosen sheets, read with «Sugerencias con IA». */
async function readSheets(token: string, form: Form): Promise<Answer> {
  const files = form.getAll('archivo').filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { ok: false, message: 'Elegí la foto o el PDF del documento.', status: 400 };
  const upload = new FormData();
  for (const file of files.slice(0, MAX_SHEETS)) upload.append('hojas', file, file.name || 'hoja.jpg');
  // D-DOC-05: without a supplier chosen, the photo says who it is (the issuer's CUIT).
  const path = supplierOf(form) ? `/proveedores/${supplierOf(form)}/documentos/leer` : '/compras/documentos/leer';
  const lectura = await apiUpload<DocumentReading>(token, path, upload);
  return { ok: true, intent: 'read', lectura };
}

/** D-ALTA-08: the Owner turns «Sugerencias con IA» on or off. */
async function toggleAi(token: string, form: Form): Promise<Answer> {
  const ia = await apiRequest<AiStatus>(token, '/negocio/ia', {
    method: 'PUT',
    body: JSON.stringify({ habilitada: text(form, 'habilitada') === 'true' }),
  });
  return { ok: true, intent: 'ia', ia };
}

const FORMATS = new Set(['UNIDADES', 'BULTOS_PUNTO_UNIDADES', 'COLUMNA_UNIDAD']);

/**
 * D-DOC-07 (DOC-V06): how the supplier writes its quantities. With `cantidad` it is set by hand
 * (empty: learn it again at the next load); without it, it is only read.
 */
async function supplierFormat(token: string, form: Form): Promise<Answer> {
  if (!supplierOf(form)) return needSupplier;
  const path = `/proveedores/${supplierOf(form)}/formato`;
  const change = form.has('cantidad');
  const cantidad = text(form, 'cantidad');
  if (change && cantidad && !FORMATS.has(cantidad)) return { ok: false, message: 'Elegí cómo vienen las cantidades.', status: 400 };
  const answer = change
    ? await apiRequest<{ formato: SupplierFormat | null }>(token, path, { method: 'PUT', body: JSON.stringify({ cantidad: cantidad || null }) })
    : await apiRequest<{ formato: SupplierFormat | null }>(token, path);
  return { ok: true, intent: 'formato', proveedorId: text(form, 'proveedorId'), formato: answer.formato };
}

const STEPS: Record<string, (token: string, form: Form) => Promise<Answer>> = {
  qr: readQr,
  match: matchLines,
  load: loadDocument,
  attach: attachSheets,
  create: createProduct,
  reviewed: markReviewed,
  read: readSheets,
  ia: toggleAi,
  formato: supplierFormat,
};

/**
 * SSD-PROC-DOC-001 E1 (DOC-V02, DOC-V03): the steps of loading a supplier document, sent by the
 * page's script and answered as JSON: read the ARCA QR, match the lines, confirm in one step, and
 * attach the photos of the sheets once the document exists (D-DOC-12); with «Sugerencias con IA»
 * (E2), read the lines from those photos first. The browser never holds
 * the token; the API decides who may do each step.
 */
export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const multipart = (request.headers.get('Content-Type') ?? '').includes('multipart/form-data');
  const form = multipart
    ? await parseFormData(request, {
        maxFileSize: SHEET_UPLOAD_MAX_BYTES,
        maxFiles: MAX_SHEETS,
        maxTotalSize: MAX_SHEETS * SHEET_UPLOAD_MAX_BYTES + 1024 * 1024,
      }).catch(() => null)
    : await request.formData();
  const fail = (message: string, status = 400, code?: string) =>
    data<DocumentLoadingAnswer>({ ok: false, message, ...(code ? { code } : {}) }, { status });
  if (!form) return fail('Cada hoja puede pesar hasta 10 MB y van hasta 5.', 413);
  const step = STEPS[text(form, 'intent')];
  if (!step) return fail('Acción desconocida.');
  try {
    const answer = await step(token, form);
    if ('status' in answer) return fail(answer.message, answer.status);
    return data<DocumentLoadingAnswer>(answer);
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status, error.code);
    throw error;
  }
}
