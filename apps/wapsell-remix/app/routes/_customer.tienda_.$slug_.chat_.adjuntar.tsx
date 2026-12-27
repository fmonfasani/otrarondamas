import { parseFormData } from '@remix-run/form-data-parser';
import { data } from 'react-router';
import {
  redirect,

  type ActionFunctionArgs,
} from 'react-router';
import { ApiError, apiUpload } from '~/services/api.server';
import { getStoreCustomer } from '~/services/customer-session.server';
import { CHAT_UPLOAD_MAX_BYTES } from '~/utils/messaging';

/** OR-B4-037 — the store customer sends a photo or PDF to the Business. */
export async function action({ request, params }: ActionFunctionArgs) {
  const slug = params.slug ?? '';
  const customer = await getStoreCustomer(request, slug);
  if (!customer) throw redirect(`/tienda/${slug}/cuenta?volver=chat`);
  const form = await parseFormData(request, { maxFileSize: CHAT_UPLOAD_MAX_BYTES, maxFiles: 1, maxTotalSize: CHAT_UPLOAD_MAX_BYTES + 1024 * 1024 }).catch(() => null);
  if (!form) return data({ ok: false, message: 'El archivo es demasiado grande: fotos, videos y PDF hasta 10 MB.' }, { status: 413 });
  const file = form.get('archivo');
  if (!(file instanceof File) || file.size === 0) return data({ ok: false, message: 'Elegí una foto, un video o un PDF.' }, { status: 400 });
  const upload = new FormData();
  upload.append('clientMessageId', crypto.randomUUID());
  // E5: a voice note from the microphone says so, with its length in seconds.
  if (form.get('voz') === '1') {
    upload.append('voz', '1');
    const seconds = String(form.get('duracion') ?? '');
    if (/^\d{1,4}$/.test(seconds)) upload.append('duracion', seconds);
  }
  upload.append('archivo', file, file.name);
  try {
    // Owner 2026-12-26: `grupo` sends it to one of the customer's groups instead of the store chat.
    const grupo = String(form.get('grupo') ?? '');
    const target = /^[0-9a-f-]{36}$/i.test(grupo) ? `/grupos/${grupo}/adjuntos` : '/adjuntos';
    await apiUpload(customer.jwt, `/${encodeURIComponent(slug)}/tienda/chat${target}`, upload);
    return data({ ok: true, message: '' });
  } catch (error) {
    if (error instanceof ApiError) return data({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}
