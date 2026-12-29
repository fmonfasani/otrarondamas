import { type LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { proxyFile } from '~/services/api.server';

/** Plan v2 stage G: a sheet of a «Por revisar» document, for the panel only (private to the Business). */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const inbox = encodeURIComponent(params.bandejaId ?? '');
  const sheet = encodeURIComponent(params.orden ?? '');
  return proxyFile(token, `/compras/bandeja/${inbox}/hojas/${sheet}`);
}
