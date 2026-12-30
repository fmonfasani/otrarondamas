import { type LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { proxyFile } from '~/services/api.server';
import { isCheckoutId } from '~/utils/transferencia';

/** D-PAY-23 — the receipt photo a customer sent with a transfer of this Business. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const id = params.id ?? '';
  if (!isCheckoutId(id)) throw new Response('Comprobante no encontrado', { status: 404 });
  return proxyFile(token, `/cobros/transferencias/${id}/comprobante`);
}
