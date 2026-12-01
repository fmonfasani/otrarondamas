import { type LoaderFunctionArgs } from '@remix-run/node';
import { proxyPublicFile } from '~/services/api.server';

/**
 * Tu marca — the store's uploaded logo. The page links it with the logo's version (?v=), so a new
 * logo has a new address and the long public cache of the old one does no harm.
 */
export async function loader({ params }: LoaderFunctionArgs) {
  return proxyPublicFile(`/${encodeURIComponent(params.slug ?? '')}/tienda/logo`);
}
