import { json, type ActionFunctionArgs } from '@remix-run/node';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { validPosition } from '~/utils/deliveries';

/**
 * Fase 5 — the courier's phone sends where it is (a plain fetch, so the screen does not reload).
 * The API keeps it only for the courier's own order on its way.
 */
export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const id = String(form.get('orderId') ?? '');
  const point = validPosition(form.get('lat'), form.get('lng'));
  if (!id || !point) return json({ ok: false }, { status: 400 });
  try {
    await apiRequest(token, `/entregas/${encodeURIComponent(id)}/posicion`, { method: 'POST', body: JSON.stringify(point) });
    return json({ ok: true });
  } catch (error) {
    if (error instanceof ApiError) return json({ ok: false }, { status: error.status });
    throw error;
  }
}
