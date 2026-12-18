import { type LoaderFunctionArgs } from 'react-router';
import { proxyFile } from '~/services/api.server';
import { getBuyer } from '~/services/buyer-session.server';

const UUID = /^[0-9a-f-]{36}$/i;

/** SSD-CRE-001 PR 4 — a file of the creator's own chat; the token stays on the server. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return new Response('Ingresá a tu cuenta', { status: 401 });
  const id = params.id ?? '';
  const file = params.adjuntoId ?? '';
  if (!UUID.test(id) || !UUID.test(file)) return new Response('Archivo no encontrado', { status: 404 });
  return proxyFile(buyer.jwt, `/red/chats/${id}/adjuntos/${file}`, request);
}
