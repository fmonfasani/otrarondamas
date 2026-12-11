import { type LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { proxyFile } from '~/services/api.server';

/** The bulk load template, with the business's own categories in it. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return proxyFile(token, '/catalogo/importaciones/plantilla');
}
