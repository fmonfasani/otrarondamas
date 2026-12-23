import type { ActionFunctionArgs } from 'react-router';
import { ApiError } from '~/services/api.server';
import { getStoreCustomer } from '~/services/customer-session.server';
import { replaceServerCart } from '~/services/store.server';
import { parseItems } from '~/utils/store';

/**
 * /tienda/:slug/carrito — the cart of the store page, saved in the account of the customer signed
 * in there (OR-B4-029). A request of its own, without a page around it, so it can end after the
 * customer leaves (saveStoreCart).
 */
export async function action({ request, params }: ActionFunctionArgs) {
  const customer = await getStoreCustomer(request, params.slug ?? '');
  if (!customer) return Response.json({ message: 'Ingresá a tu cuenta para guardar tu pedido.' }, { status: 401 });
  const items = parseItems((await request.formData()).get('items'));
  if (!items) return Response.json({ message: 'El carrito no es válido.' }, { status: 400 });
  try {
    await replaceServerCart(customer.jwt, items);
    return Response.json({ message: '' });
  } catch (error) {
    if (error instanceof ApiError) return Response.json({ message: error.message }, { status: error.status });
    throw error;
  }
}
