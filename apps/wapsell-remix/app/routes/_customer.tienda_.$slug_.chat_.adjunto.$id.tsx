import { type LoaderFunctionArgs } from 'react-router';
import { proxyFile } from '~/services/api.server';
import { getStoreCustomer } from '~/services/customer-session.server';

/** OR-B4-037 — a photo or PDF of the customer's own chat (E5: a voice note or video, by pieces). */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  const customer = await getStoreCustomer(request, slug);
  if (!customer) return new Response('Ingresá a tu cuenta', { status: 401 });
  // Owner 2026-12-25: ?producto= asks for the photo of a product of an order card.
  const producto = new URL(request.url).searchParams.get('producto');
  const query = producto ? `?producto=${encodeURIComponent(producto)}` : '';
  return proxyFile(customer.jwt, `/${encodeURIComponent(slug)}/tienda/chat/adjuntos/${encodeURIComponent(params.id ?? '')}${query}`, request);
}
