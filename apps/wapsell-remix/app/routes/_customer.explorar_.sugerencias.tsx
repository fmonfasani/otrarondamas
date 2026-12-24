import { data, type LoaderFunctionArgs } from 'react-router';
import { fetchExplorerSuggestions } from '~/services/store.server';
import { getBuyer } from '~/services/buyer-session.server';
import { mergeRouteHeaders } from '~/utils/route-headers.server';

export const headers = mergeRouteHeaders;

/**
 * Marketplace, step 3 — suggestions while the customer types in Wapsell's search box (JSON). From
 * two letters; a failure simply suggests nothing, the search itself still works. The answer
 * carries the text it answers, so the box never shows suggestions of what was typed before.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const q = (new URL(request.url).searchParams.get('q') ?? '').trim().slice(0, 100);
  const none = { q, productos: [], negocios: [], marcas: [] };
  if (q.length < 2) return data(none);
  try {
    return data({ ...((await fetchExplorerSuggestions(q, await getBuyer(request))) ?? none), q }, { headers: { 'Cache-Control': 'private, no-cache' } });
  } catch {
    return data(none);
  }
}
