import { type LoaderFunctionArgs } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { proxyFile } from '~/services/api.server';

/** The profile photo of someone in a chat, for the panel (Owner, 2026-12-11). */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const id = encodeURIComponent(params.participanteId ?? '');
  return proxyFile(token, `/messaging/conversations/participants/${id}/photo`);
}
