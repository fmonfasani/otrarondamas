import { data, type ActionFunctionArgs, type LoaderFunctionArgs } from 'react-router';
import { buyerApi, getBuyer } from '~/services/buyer-session.server';

type Settings = { enabled: boolean; publicKey: string | null; tiendas?: number };
const OFF: Settings = { enabled: false, publicKey: null };

/** Owner 2026-12-28 — whether push is on, and the key the buyer's browser subscribes with. */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return data(OFF, { status: 401 });
  const result = await buyerApi<Settings>('/avisos', { jwt: buyer.jwt });
  return data(result.ok ? result.data : OFF, { headers: { 'Cache-Control': 'no-store' } });
}

/** Owner 2026-12-28 — this browser hears from all the buyer's stores (POST), or stops (DELETE). */
export async function action({ request }: ActionFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return new Response(null, { status: 401 });
  if (request.method !== 'POST' && request.method !== 'DELETE') return new Response(null, { status: 405 });
  const raw = await request.text();
  if (raw.length > 8000) return new Response(null, { status: 413 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response(null, { status: 400 });
  }
  const result = await buyerApi('/avisos', { method: request.method, body, jwt: buyer.jwt });
  if (result.ok) return new Response(null, { status: 204 });
  // A browser the API refuses (not a push service) stays a 400; anything else is the API's.
  return new Response(null, { status: result.status === 400 ? 400 : 502 });
}
