import type { LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { proxyFile } from '~/services/api.server';

/** OR-B4-037 — a photo or PDF of a conversation (E5: a voice note or video, by pieces), through the API's access check. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  // Owner 2026-12-25: ?producto= asks for the photo of a product of an order card.
  const producto = new URL(request.url).searchParams.get('producto');
  const query = producto ? `?producto=${encodeURIComponent(producto)}` : '';
  return proxyFile(token, `/messaging/conversations/attachments/${encodeURIComponent(params.id ?? '')}${query}`, request);
}
