import { parseFormData } from '@remix-run/form-data-parser';
import { data, type ActionFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, apiUpload } from '~/services/api.server';
import type { Hierarchy } from '~/utils/catalog';
import type {
  AiStatus,
  DocumentReading,
  InboxItem,
  MatchedCombo,
  MatchResult,
  QrReading,
  QuantityFormat,
  ScannedArrival,
  SupplierFormat,
  SupplierMade,
} from '~/utils/document-loading';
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
      /** The category or subcategory made with it, to refresh the list. */
      categoriaNueva?: string;
    }
  | { ok: true; intent: 'reviewed'; id: string }
  | { ok: true; intent: 'read'; lectura: DocumentReading }
  | { ok: true; intent: 'ia'; ia: AiStatus }
  | { ok: true; intent: 'order'; compra: { id: string; numero: number | null; estado: string } }
  | { ok: true; intent: 'combo'; linea: string; combo: MatchedCombo }
  | { ok: true; intent: 'comboBorrado'; comboId: string }
  | { ok: true; intent: 'formato'; proveedorId: string; formato: SupplierFormat | null }
  | {
      ok: true;
      intent: 'createMany';
      creados: Array<{ linea: string; producto: Extract<DocumentLoadingAnswer, { intent: 'create' }>['producto'] }>;
      errores: Array<{ linea: string; nombre: string; message: string }>;
      categoriaNueva?: string;
    }
  | ({ ok: true; intent: 'supplier' } & SupplierMade)
  | { ok: true; intent: 'inbox'; item: InboxItem }
  | { ok: true; intent: 'inboxRead'; item: InboxItem; lectura: DocumentReading }
  | { ok: true; intent: 'inboxDiscard'; id: string }
  | { ok: true; intent: 'scan'; codigo: string; producto: ScannedArrival }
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

/** Plan v2 stage H: a box scanned while the goods are unloaded. */
async function scanArrival(token: string, form: Form): Promise<Answer> {
  const codigo = text(form, 'codigo');
  if (!codigo) return { ok: false, message: 'Escaneá o escribí el código.', status: 400 };
  const producto = await apiRequest<ScannedArrival>(token, '/compras/documentos/escanear', {
    method: 'POST',
    body: JSON.stringify({ codigo }),
  });
  return { ok: true, intent: 'scan', codigo, producto };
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

const sameName = (a: string, b: string) => a.trim().toLocaleLowerCase('es') === b.trim().toLocaleLowerCase('es');

/** POSTs `nombre` to `path`; on 409 (the name exists) answers the existing one, by `find`. */
async function madeOrExisting<T>(token: string, path: string, nombre: string, find: (h: Hierarchy) => T | undefined): Promise<T> {
  try {
    return await apiRequest<T>(token, path, { method: 'POST', body: JSON.stringify({ nombre }) });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 409) throw error;
    const found = find(await apiRequest<Hierarchy>(token, '/catalogo/jerarquia'));
    if (!found) throw error;
    return found;
  }
}

/**
 * A category or subcategory typed while making the product (OR-B4-028 endpoints, same permission
 * as the catalog): made, or the one with that name when it already exists. Returns the
 * subcategory for the product and what was made, or null when nothing new was asked.
 */
async function newCategory(token: string, form: Form): Promise<{ subfamiliaId: string; nombre: string } | null> {
  const category = text(form, 'nuevaCategoria');
  const sub = text(form, 'nuevaSubcategoria');
  let familiaId = text(form, 'familiaId');
  if (!category && !(familiaId && sub)) return null;
  let general: string | undefined;
  if (category) {
    const made = await madeOrExisting(token, '/catalogo/categorias', category, (h) => {
      const familia = h.familias.find((f) => sameName(f.nombre, category));
      return familia && { id: familia.id, subfamilias: h.subfamilias.filter((s) => s.familiaId === familia.id && s.prefijo === 'GEN') };
    });
    familiaId = made.id;
    general = made.subfamilias[0]?.id;
  }
  if (!sub) return general ? { subfamiliaId: general, nombre: category } : null;
  const made = await madeOrExisting(token, `/catalogo/categorias/${encodeURIComponent(familiaId)}/subcategorias`, sub, (h) =>
    h.subfamilias.find((s) => s.familiaId === familiaId && sameName(s.nombre, sub)),
  );
  return { subfamiliaId: made.id, nombre: category ? `${category} › ${sub}` : sub };
}

/** D-DOC-10: the product of a line, made with the quick create's rules (SSD-CAT-ALTA-001). */
async function createProduct(token: string, form: Form): Promise<Answer> {
  const made = await newCategory(token, form);
  if (made) form.set('subfamiliaId', made.subfamiliaId);
  const hierarchy = await apiRequest<Hierarchy>(token, '/catalogo/jerarquia');
  const built = quickCreatePayload(Object.fromEntries(form), hierarchy);
  if (!built.ok) return { ok: false, message: built.message, status: 400 };
  const product = await apiRequest<{ producto: Extract<DocumentLoadingAnswer, { intent: 'create' }>['producto'] }>(token, QUICK_CREATE_PATH, {
    method: 'POST',
    body: JSON.stringify({ ...built.body, desdeDocumento: true, controlaVencimiento: form.get('controlaVencimiento') === 'true' }),
  });
  return {
    ok: true,
    intent: 'create',
    linea: text(form, 'linea'),
    producto: product.producto,
    ...(made ? { categoriaNueva: made.nombre } : {}),
  };
}

/** Plan v2 stage C: one product made from the document, as the quick create (SSD-CAT-ALTA-001) does. */
type ManyItem = { linea: string; nombre: string; costo: string; precio: string; clave: string };

/**
 * Plan v2 stage C: every line without a product made at once, in one category, unpublished and
 * waiting in «Nuevos para revisar» to complete its code, photo and price later. One that fails is
 * told and the rest are made.
 */
async function createMany(token: string, form: Form): Promise<Answer> {
  let items: ManyItem[];
  try {
    items = JSON.parse(text(form, 'productos')) as ManyItem[];
  } catch {
    return { ok: false, message: 'No pudimos leer los renglones. Probá de nuevo.', status: 400 };
  }
  if (!Array.isArray(items) || items.length === 0 || items.length > 120) {
    return { ok: false, message: 'No hay renglones para crear.', status: 400 };
  }
  const made = await newCategory(token, form);
  const subfamiliaId = made?.subfamiliaId ?? text(form, 'subfamiliaId');
  const hierarchy = await apiRequest<Hierarchy>(token, '/catalogo/jerarquia');
  const creados: Extract<DocumentLoadingAnswer, { intent: 'createMany' }>['creados'] = [];
  const errores: Extract<DocumentLoadingAnswer, { intent: 'createMany' }>['errores'] = [];
  for (const item of items) {
    const built = quickCreatePayload(
      {
        claveIdempotencia: String(item.clave ?? ''),
        nombre: String(item.nombre ?? ''),
        subfamiliaId,
        unidadBase: 'UNIDAD',
        costo: String(item.costo ?? ''),
        precioMinorista: String(item.precio ?? ''),
        crearQr: 'false',
      },
      hierarchy,
    );
    if (!built.ok) {
      errores.push({ linea: String(item.linea), nombre: String(item.nombre ?? ''), message: built.message });
      continue;
    }
    try {
      const product = await apiRequest<{ producto: Extract<DocumentLoadingAnswer, { intent: 'create' }>['producto'] }>(token, QUICK_CREATE_PATH, {
        method: 'POST',
        body: JSON.stringify({ ...built.body, desdeDocumento: true, controlaVencimiento: false }),
      });
      creados.push({ linea: String(item.linea), producto: product.producto });
    } catch (error) {
      if (!(error instanceof ApiError)) throw error;
      errores.push({ linea: String(item.linea), nombre: String(item.nombre ?? ''), message: error.message });
    }
  }
  return { ok: true, intent: 'createMany', creados, errores, ...(made ? { categoriaNueva: made.nombre } : {}) };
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

/**
 * D-DOC-14: a supplier's order or quote becomes a purchase order, created and issued with the
 * same endpoints as «Nueva compra». If issuing fails, the order stays as a draft and says so.
 */
async function createOrder(token: string, form: Form): Promise<Answer> {
  const created = await apiRequest<{ id: string; numero: number | null; estado: string }>(token, '/compras', {
    method: 'POST',
    body: text(form, 'cuerpo'),
  });
  try {
    const issued = await apiRequest<{ id: string; numero: number | null; estado: string }>(
      token,
      `/compras/${encodeURIComponent(created.id)}/emitir`,
      { method: 'POST' },
    );
    return { ok: true, intent: 'order', compra: { id: issued.id, numero: issued.numero, estado: issued.estado } };
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return { ok: false, message: `La orden quedó en borrador: ${error.message}`, status: error.status };
  }
}

/**
 * D-DOC-11: the supplier's combo is saved once with its components, then matched again by its code,
 * so the line gets the combo as the matcher shows it (with each component's current cost).
 */
async function saveCombo(token: string, form: Form): Promise<Answer> {
  if (!supplierOf(form)) return needSupplier;
  const body = text(form, 'cuerpo');
  await apiRequest(token, `/proveedores/${supplierOf(form)}/combos`, { method: 'POST', body });
  const { codigo } = JSON.parse(body) as { codigo: string };
  const [matched] = await apiRequest<MatchResult[]>(token, `/proveedores/${supplierOf(form)}/documentos/emparejar`, {
    method: 'POST',
    body: JSON.stringify({ renglones: [{ codigo }] }),
  });
  if (!matched?.combo) return { ok: false, message: 'Guardamos el combo, pero no lo encontramos: buscá los productos de nuevo.', status: 409 };
  return { ok: true, intent: 'combo', linea: text(form, 'linea'), combo: matched.combo };
}

/** D-DOC-11: a combo mapped by mistake is deleted; its code no longer splits. */
async function deleteCombo(token: string, form: Form): Promise<Answer> {
  if (!supplierOf(form)) return needSupplier;
  const comboId = text(form, 'comboId');
  await apiRequest(token, `/proveedores/${supplierOf(form)}/combos/${encodeURIComponent(comboId)}`, { method: 'DELETE' });
  return { ok: true, intent: 'comboBorrado', comboId };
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

/** Plan v2 stage B: the supplier of a first invoice, from its CUIT (ARCA gives the name when it answers). */
async function makeSupplier(token: string, form: Form): Promise<Answer> {
  const nombre = text(form, 'nombre');
  const made = await apiRequest<SupplierMade>(token, '/compras/documentos/proveedor', {
    method: 'POST',
    body: JSON.stringify({ cuit: text(form, 'cuit'), ...(nombre ? { nombre } : {}) }),
  });
  return { ok: true, intent: 'supplier', ...made };
}

const inboxOf = (form: Form) => `/compras/bandeja/${encodeURIComponent(text(form, 'bandejaId'))}`;

/** Plan v2 stage G: the photos go to «Por revisar» and are read in the background. */
async function inboxAdd(token: string, form: Form): Promise<Answer> {
  const files = form.getAll('archivo').filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { ok: false, message: 'Elegí la foto o el PDF del documento.', status: 400 };
  const upload = new FormData();
  for (const file of files.slice(0, MAX_SHEETS)) upload.append('hojas', file, file.name || 'hoja.jpg');
  const item = await apiUpload<InboxItem>(token, '/compras/bandeja', upload);
  return { ok: true, intent: 'inbox', item };
}

/** A document of «Por revisar» with all it read, to review it in the load. */
async function inboxRead(token: string, form: Form): Promise<Answer> {
  const item = await apiRequest<InboxItem & { lectura: DocumentReading | null }>(token, inboxOf(form));
  if (!item.lectura) return { ok: false, message: 'Ese documento todavía no tiene lectura.', status: 409 };
  return { ok: true, intent: 'inboxRead', item, lectura: item.lectura };
}

async function inboxRetry(token: string, form: Form): Promise<Answer> {
  const item = await apiRequest<InboxItem>(token, `${inboxOf(form)}/leer`, { method: 'POST' });
  return { ok: true, intent: 'inbox', item };
}

/** On hold: no stock and no debt until someone decides. */
async function inboxHold(token: string, form: Form): Promise<Answer> {
  const item = await apiRequest<InboxItem>(token, `${inboxOf(form)}/espera`, {
    method: 'POST',
    body: JSON.stringify({ nota: text(form, 'nota') }),
  });
  return { ok: true, intent: 'inbox', item };
}

async function inboxDiscard(token: string, form: Form): Promise<Answer> {
  await apiRequest(token, `${inboxOf(form)}/descartar`, { method: 'POST' });
  return { ok: true, intent: 'inboxDiscard', id: text(form, 'bandejaId') };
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
  order: createOrder,
  combo: saveCombo,
  comboBorrado: deleteCombo,
  formato: supplierFormat,
  createMany,
  supplier: makeSupplier,
  inboxAdd,
  inboxRead,
  inboxRetry,
  inboxHold,
  inboxDiscard,
  scan: scanArrival,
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
