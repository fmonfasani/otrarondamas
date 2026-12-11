import { data, type ActionFunctionArgs, type LoaderFunctionArgs } from 'react-router';
import { getCurrentUser, requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { catalogAbilities, presentationPayload, type Presentation } from '~/utils/catalog';

/** F1d — the active presentations of a product (?p=id), for the purchase rows. Empty when unknown. */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const productId = new URL(request.url).searchParams.get('p') ?? '';
  if (!productId) return data({ presentations: [] as Presentation[] });
  const list = await settle(apiRequest<Presentation[]>(token, `/catalogo/productos/${encodeURIComponent(productId)}/presentaciones`));
  return data({ presentations: (list ?? []).filter((p) => p.activo) });
}

/**
 * Mercadería F1d — the presentations of a product, from the Mercadería editor: add one, change it,
 * or switch it off. The API checks the barcode, the factor and who may set a price.
 */
export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const productId = String(form.get('productoId') ?? '');
  const id = String(form.get('presentacionId') ?? '');
  const intent = String(form.get('intent') ?? '');
  const answer = (ok: boolean, message: string, status = ok ? 200 : 400) => data({ ok, message }, { status });
  if (!productId) return answer(false, 'Falta el producto.');
  const base = `/catalogo/productos/${encodeURIComponent(productId)}/presentaciones`;
  try {
    if (intent === 'toggle') {
      const activo = form.get('activo') === 'true';
      await apiRequest(token, `${base}/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ activo }) });
      return answer(true, activo ? 'Presentación activada.' : 'Presentación desactivada.');
    }
    // The role comes from the API (/auth/me), never from the form.
    const me = await getCurrentUser(token);
    const parsed = presentationPayload(form, { changePrices: catalogAbilities(me?.rol ?? '').changePrices });
    if (!parsed.ok) return answer(false, parsed.message);
    if (intent === 'create') {
      await apiRequest(token, base, { method: 'POST', body: JSON.stringify(parsed.body) });
      return answer(true, `Presentación «${String(parsed.body.nombre)}» agregada.`);
    }
    if (intent === 'update') {
      await apiRequest(token, `${base}/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(parsed.body) });
      return answer(true, 'Presentación guardada.');
    }
    return answer(false, 'Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return answer(false, error.message, error.status);
    throw error;
  }
}
