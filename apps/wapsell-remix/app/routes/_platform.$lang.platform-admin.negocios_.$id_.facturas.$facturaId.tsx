import type { LoaderFunctionArgs } from 'react-router';
import { proxyFile } from '~/services/api.server';
import { requireAuth } from '~/services/auth.server';

/** OR-B4-086 — the PDF of an invoice Wapsell made to a Business, for Wapsell's own team. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const business = encodeURIComponent(params.id ?? '');
  return proxyFile(token, `/platform-admin/businesses/${business}/facturas/${encodeURIComponent(params.facturaId ?? '')}`);
}
