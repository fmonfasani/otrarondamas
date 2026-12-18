import { parseFormData } from '@remix-run/form-data-parser';
import { data, redirect, type ActionFunctionArgs } from 'react-router';
import { ApiError, apiUpload } from '~/services/api.server';
import { getBuyer } from '~/services/buyer-session.server';
import { CHAT_UPLOAD_MAX_BYTES } from '~/utils/messaging';

const UUID = /^[0-9a-f-]{36}$/i;

/** SSD-CRE-001 PR 4 — the creator sends a photo, video or document to the business. */
export async function action({ request, params }: ActionFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) throw redirect('/es/auth/login?redirectTo=%2Fcuenta%2Fred%2Fchats');
  const id = params.id ?? '';
  if (!UUID.test(id)) return data({ ok: false, message: 'Conversación no encontrada' }, { status: 404 });
  const form = await parseFormData(request, { maxFileSize: CHAT_UPLOAD_MAX_BYTES, maxFiles: 1, maxTotalSize: CHAT_UPLOAD_MAX_BYTES + 1024 * 1024 }).catch(() => null);
  if (!form) return data({ ok: false, message: 'El archivo es demasiado grande: fotos y documentos hasta 10 MB, videos hasta 64 MB.' }, { status: 413 });
  const file = form.get('archivo');
  if (!(file instanceof File) || file.size === 0) return data({ ok: false, message: 'Elegí una foto, un video o un documento.' }, { status: 400 });
  const upload = new FormData();
  upload.append('clientMessageId', crypto.randomUUID());
  upload.append('archivo', file, file.name);
  try {
    await apiUpload(buyer.jwt, `/red/chats/${id}/adjuntos`, upload);
    return data({ ok: true, message: '' });
  } catch (error) {
    if (error instanceof ApiError) return data({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}
