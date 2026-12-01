import { type LoaderFunctionArgs } from '@remix-run/node';
import { requireAuth } from '~/services/auth.server';
import { proxyFile } from '~/services/api.server';

/** Tu marca — the Business's uploaded logo, for the panel and printed receipts. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return proxyFile(token, '/negocio/marca/logo', request);
}
