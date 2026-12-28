import { parseFormData } from '@remix-run/form-data-parser';
import { data, type ActionFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, apiUpload } from '~/services/api.server';
import type { Hierarchy } from '~/utils/catalog';
import type { MatchResult, QrReading } from '~/utils/document-loading';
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
    }
  | { ok: true; intent: 'attach'; hojas: number; repetidaEn: string[] }
  | {
      ok: true;
      intent: 'create';
      linea: string;
      producto: { id: string; nombre: string; codigoInterno: string; costo: string; controlaVencimiento: boolean };
    }
  | { ok: true; intent: 'reviewed'; id: string }
  | { ok: false; message: string; code?: string };

/**
 * SSD-PROC-DOC-001 E1 (DOC-V02, DOC-V03): the steps of loading a supplier document, sent by the
 * page's script and answered as JSON: read the ARCA QR, match the lines, confirm in one step, and
 * attach the photos of the sheets once the document exists (D-DOC-12). The browser never holds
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
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const supplier = encodeURIComponent(text('proveedorId'));
  try {
    switch (text('intent')) {
      case 'qr': {
        const lectura = await apiRequest<QrReading>(token, '/compras/documentos/qr', {
          method: 'POST',
          body: JSON.stringify({ texto: text('texto') }),
        });
        return data<DocumentLoadingAnswer>({ ok: true, intent: 'qr', lectura });
      }
      case 'match': {
        if (!supplier) return fail('Elegí el proveedor.');
        const renglones = await apiRequest<MatchResult[]>(token, `/proveedores/${supplier}/documentos/emparejar`, {
          method: 'POST',
          body: text('renglones'),
        });
        return data<DocumentLoadingAnswer>({ ok: true, intent: 'match', renglones });
      }
      case 'load': {
        if (!supplier) return fail('Elegí el proveedor.');
        const done = await apiRequest<Extract<DocumentLoadingAnswer, { intent: 'load' }>>(
          token,
          `/proveedores/${supplier}/documentos/cargar`,
          { method: 'POST', body: text('cuerpo') },
        );
        return data<DocumentLoadingAnswer>({
          ok: true,
          intent: 'load',
          documento: { id: done.documento.id, etiqueta: done.documento.etiqueta },
          compra: done.compra,
          faltante: String(done.faltante),
          proveedorId: text('proveedorId'),
        });
      }
      case 'attach': {
        const documentId = encodeURIComponent(text('documentoId'));
        const files = form.getAll('archivo').filter((f): f is File => f instanceof File && f.size > 0);
        if (!supplier || !documentId || files.length === 0) return fail('Elegí las fotos del documento.');
        const repeated: string[] = [];
        for (const file of files.slice(0, MAX_SHEETS)) {
          const upload = new FormData();
          upload.append('archivo', file, file.name || 'hoja.jpg');
          const sheet = await apiUpload<{ repetidaEn: string | null }>(
            token,
            `/proveedores/${supplier}/documentos/${documentId}/hojas`,
            upload,
          );
          if (sheet.repetidaEn) repeated.push(sheet.repetidaEn);
        }
        return data<DocumentLoadingAnswer>({ ok: true, intent: 'attach', hojas: Math.min(files.length, MAX_SHEETS), repetidaEn: repeated });
      }
      // D-DOC-10: the product of a line, made with the quick create's rules (SSD-CAT-ALTA-001).
      case 'create': {
        const hierarchy = await apiRequest<Hierarchy>(token, '/catalogo/jerarquia');
        const built = quickCreatePayload(Object.fromEntries(form), hierarchy);
        if (!built.ok) return fail(built.message);
        const made = await apiRequest<{ producto: Extract<DocumentLoadingAnswer, { intent: 'create' }>['producto'] }>(
          token,
          QUICK_CREATE_PATH,
          { method: 'POST', body: JSON.stringify({ ...built.body, desdeDocumento: true, controlaVencimiento: form.get('controlaVencimiento') === 'true' }) },
        );
        return data<DocumentLoadingAnswer>({ ok: true, intent: 'create', linea: text('linea'), producto: made.producto });
      }
      case 'reviewed': {
        const id = text('productoId');
        await apiRequest(token, `/catalogo/productos/${encodeURIComponent(id)}/revisado`, { method: 'POST' });
        return data<DocumentLoadingAnswer>({ ok: true, intent: 'reviewed', id });
      }
      default:
        return fail('Acción desconocida.');
    }
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status, error.code);
    throw error;
  }
}
