import { type LoaderFunctionArgs } from 'react-router';
import { getApiBaseUrl } from '~/services/api.server';
import { getBuyer } from '~/services/buyer-session.server';

/** The buyer's profile photo (Owner, 2026-12-11); the buyer token stays on this server. */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return new Response('No encontrado', { status: 404 });
  const response = await fetch(`${getApiBaseUrl()}/auth/comprador/foto`, {
    headers: { Authorization: `Bearer ${buyer.jwt}` },
  }).catch(() => null);
  if (!response?.ok || !response.body) return new Response('No encontrado', { status: 404 });
  return new Response(response.body, {
    headers: {
      'Content-Type': response.headers.get('Content-Type') ?? 'image/jpeg',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
