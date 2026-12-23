import type { LoaderFunctionArgs } from 'react-router';
import { proxyFile } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';

/** OR-B4-065 — a photo or file named in a report, through the API's platform administrator check. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const [id, file] = [params.id ?? '', params.archivoId ?? ''].map(encodeURIComponent);
  return proxyFile(token, `/platform-admin/reportes/${id}/archivos/${file}`, request);
}
