import type { LoaderFunctionArgs } from 'react-router';
import { proxyFile } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';

/** SSD-MAIL-001 — a mail attachment, always as a download, through the API's owner check. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const id = encodeURIComponent(params.adjuntoId ?? '');
  return proxyFile(token, `/platform-admin/correo/adjuntos/${id}`, request);
}
