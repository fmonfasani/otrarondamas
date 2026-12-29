import { redirect, type ActionFunctionArgs, type LoaderFunctionArgs } from 'react-router';
import { ApiError, apiRequest } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';

/**
 * SSD-MAIL-001 v0.5 — «Deshacer» after sending: the mail goes back to Borradores and opens in the
 * editor. If the seconds were over and it already went, Enviados says so.
 */
export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const lang = params.lang ?? 'es';
  const id = encodeURIComponent(params.id ?? '');
  try {
    await apiRequest(token, `/platform-admin/correo/mensajes/${id}/deshacer`, { method: 'POST' });
  } catch (error) {
    if (error instanceof ApiError && (error.status === 409 || error.status === 404)) {
      return redirect(`/${lang}/platform-admin/correo?ver=enviados&tarde=1`);
    }
    throw error;
  }
  return redirect(`/${lang}/platform-admin/correo/nuevo?borrador=${id}&deshecho=1`);
}

/** Nothing to show here: only the button posts to it. */
export async function loader({ params }: LoaderFunctionArgs) {
  return redirect(`/${params.lang ?? 'es'}/platform-admin/correo`);
}
