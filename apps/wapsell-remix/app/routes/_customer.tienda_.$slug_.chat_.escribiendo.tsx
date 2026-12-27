import type { ActionFunctionArgs } from 'react-router';
import { getStoreCustomer } from '~/services/customer-session.server';
import { sendTyping } from '~/services/realtime.server';
import { isConversationId } from '~/utils/live';

/**
 * E1 — the customer is writing: the store's screens show «escribiendo…». Owner 2026-12-27:
 * from one of their groups (`conversationId`), the group's other members see it too.
 */
export async function action({ request, params }: ActionFunctionArgs) {
  const slug = params.slug ?? '';
  const customer = await getStoreCustomer(request, slug);
  if (!customer) return new Response(null, { status: 401 });
  const form = await request.formData().catch(() => null);
  const group = String(form?.get('conversationId') ?? '');
  const base = `/${encodeURIComponent(slug)}/tienda/chat`;
  await sendTyping(customer.jwt, isConversationId(group) ? `${base}/grupos/${group}/escribiendo` : `${base}/escribiendo`);
  return new Response(null, { status: 204 });
}
