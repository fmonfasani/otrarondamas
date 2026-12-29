import { type LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { proxyFile } from '~/services/api.server';

/** Tu marca — the Business's cover, for the panel's Inicio (Owner, 2026-12-29). */
export async function loader({ request }: LoaderFunctionArgs) {
  return proxyFile(await requireAuth(request), '/negocio/marca/portada', request);
}
