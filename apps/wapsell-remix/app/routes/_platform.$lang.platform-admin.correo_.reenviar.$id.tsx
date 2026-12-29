import { redirect, type ActionFunctionArgs, type LoaderFunctionArgs } from 'react-router';
import { ApiError, apiRequest } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';

/**
 * SSD-MAIL-001 v0.6 — «Reenviar»: the API makes a draft with the mail and its files, and it opens
 * in the editor to say for whom it is. If it cannot, the thread says so.
 */
export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const lang = params.lang ?? 'es';
  const id = encodeURIComponent(params.id ?? '');
  let draft: { id: string; omitidos: number };
  try {
    draft = await apiRequest(token, `/platform-admin/correo/mensajes/${id}/reenviar`, {
      method: 'POST',
    });
  } catch (error) {
    if (error instanceof ApiError)
      return redirect(`/${lang}/platform-admin/correo/${id}?reenvio=fallo`);
    throw error;
  }
  const omitidos = draft.omitidos > 0 ? `&omitidos=${draft.omitidos}` : '';
  return redirect(
    `/${lang}/platform-admin/correo/nuevo?borrador=${encodeURIComponent(draft.id)}&reenviado=1${omitidos}`,
  );
}

/** Nothing to show here: only the button posts to it. */
export function loader({ params }: LoaderFunctionArgs) {
  return redirect(`/${params.lang ?? 'es'}/platform-admin/correo`);
}
