import { data, type LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { apiRequest, settle } from '~/services/api.server';
import { NO_UNREAD, type UnreadSummary } from '~/utils/alerts';
import { mergeRouteHeaders } from '~/utils/route-headers.server';

export const headers = mergeRouteHeaders;

/** E2 — unread messages for the panel menu, the tab title and the notification. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const summary = await settle(apiRequest<UnreadSummary>(token, '/messaging/conversations/unread'));
  return data(summary ?? NO_UNREAD, { headers: { 'Cache-Control': 'no-store' } });
}
