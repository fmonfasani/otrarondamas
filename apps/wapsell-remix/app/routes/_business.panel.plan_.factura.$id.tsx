import type { LoaderFunctionArgs } from 'react-router';
import { proxyFile } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';

/** OR-B4-086 — the PDF of an invoice Wapsell made to this Business; the API checks it is its Owner. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return proxyFile(token, `/suscripcion/facturas/${encodeURIComponent(params.id ?? '')}`);
}
