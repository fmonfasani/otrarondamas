import { type LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { proxyFile } from '~/services/api.server';

/** OR-B4-046 rule 12 — a product photo in the panel (any product of the Business, published or not). */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const productId = encodeURIComponent(params.productoId ?? '');
  const photoId = encodeURIComponent(params.fotoId ?? '');
  // SSD-CAT-FOTO-001: the version without background, or the one the store shows.
  const version = new URL(request.url).searchParams.get('version');
  // PR-FOTO-05: the file with the brand's style, drawn by the API when it is missing or out of date.
  if (version === 'estilo') return proxyFile(token, `/catalogo/productos/${productId}/fotos/${photoId}/estilo`);
  const query = version === 'sin-fondo' || version === 'tienda' ? `?version=${version}` : '';
  return proxyFile(token, `/catalogo/productos/${productId}/fotos/${photoId}${query}`);
}
