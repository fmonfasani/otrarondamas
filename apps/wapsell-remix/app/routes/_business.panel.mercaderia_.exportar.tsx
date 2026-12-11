import { type LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { proxyFile } from '~/services/api.server';

/** Every product in the bulk load template's layout, to edit in Excel and load back. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return proxyFile(token, '/catalogo/importaciones/exportar');
}
