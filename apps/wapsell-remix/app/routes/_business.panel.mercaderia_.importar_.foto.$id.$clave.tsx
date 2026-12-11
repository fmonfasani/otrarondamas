import { type LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { proxyFile } from '~/services/api.server';

/** Bulk load, stage 2 — a photo of an import, for the preview's thumbnails. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const id = encodeURIComponent(params.id ?? '');
  const key = encodeURIComponent(params.clave ?? '');
  return proxyFile(token, `/catalogo/importaciones/${id}/fotos/${key}`);
}
