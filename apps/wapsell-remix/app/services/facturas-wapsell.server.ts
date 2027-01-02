import { parseFormData } from '@remix-run/form-data-parser';
import { ApiError, apiRequest, apiUpload } from '~/services/api.server';
import { INVOICE_MAX_BYTES } from '~/utils/facturas-wapsell';
import { parseArsNumber } from '~/utils/format';

/** The form of the page, with its file if it carries one; null when the file is too big. */
export function readInvoiceForm(request: Request): Promise<FormData | null> {
  if (!request.headers.get('Content-Type')?.startsWith('multipart/')) return request.formData();
  return parseFormData(request, { maxFiles: 1, maxFileSize: INVOICE_MAX_BYTES }).catch(() => null);
}

export type InvoiceAnswer = { ok: boolean; message: string; status: number };

/** OR-B4-086 — Wapsell uploads an invoice of a Business's plan, or takes one back. */
export async function saveInvoice(token: string, businessId: string, form: FormData): Promise<InvoiceAnswer> {
  const base = `/platform-admin/businesses/${encodeURIComponent(businessId)}/facturas`;
  try {
    if (form.get('intent') === 'factura-quitar') {
      await apiRequest(token, `${base}/${encodeURIComponent(String(form.get('factura') ?? ''))}/quitar`, { method: 'POST' });
      return { ok: true, message: 'Listo: el negocio ya no ve esa factura.', status: 200 };
    }
    const file = form.get('archivo');
    if (!(file instanceof File) || file.size === 0) return { ok: false, message: 'Elegí el PDF de la factura.', status: 400 };
    const monto = parseArsNumber(form.get('monto'));
    if (monto === null || !(monto > 0)) return { ok: false, message: 'Revisá el importe de la factura.', status: 400 };
    const upload = new FormData();
    upload.set('numero', String(form.get('numero') ?? '').trim());
    upload.set('fecha', String(form.get('fecha') ?? ''));
    upload.set('monto', monto.toFixed(2));
    upload.set('archivo', file, 'factura.pdf');
    await apiUpload(token, base, upload);
    return { ok: true, message: 'Listo: el negocio ya la ve en «Tu plan».', status: 200 };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, message: error.message, status: error.status };
    throw error;
  }
}
