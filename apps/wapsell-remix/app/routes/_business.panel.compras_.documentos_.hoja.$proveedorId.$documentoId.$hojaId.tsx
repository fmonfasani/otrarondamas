import { type LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { proxyFile } from '~/services/api.server';

/** D-DOC-12: a sheet of a supplier document, for the panel only (private to the Business). */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const supplier = encodeURIComponent(params.proveedorId ?? '');
  const document = encodeURIComponent(params.documentoId ?? '');
  const sheet = encodeURIComponent(params.hojaId ?? '');
  return proxyFile(token, `/proveedores/${supplier}/documentos/${document}/hojas/${sheet}`);
}
