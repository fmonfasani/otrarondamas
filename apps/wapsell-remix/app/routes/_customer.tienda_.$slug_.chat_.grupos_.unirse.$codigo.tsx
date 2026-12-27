import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { Users } from 'lucide-react';
import { StoreHeader } from '~/components/store/StoreHeader';
import { ApiError } from '~/services/api.server';
import { getStoreCustomer } from '~/services/customer-session.server';
import { fetchStore, joinCustomerGroup } from '~/services/store.server';

/**
 * Owner 2026-12-26 — the invitation link of a customer's group. Opening it does not join: the
 * customer signs in to this store (if needed) and confirms.
 */
export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [
  { title: loaderData ? `Unirme a un grupo | ${loaderData.store.nombre}` : 'Tienda no encontrada' },
];

const CODE = /^[A-Za-z0-9_-]{16,64}$/;

export async function loader({ request, params }: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  const codigo = params.codigo ?? '';
  const store = await fetchStore(slug).catch(() => {
    throw new Response('No pudimos cargar la tienda.', { status: 503 });
  });
  if (!store) throw new Response('Tienda no encontrada', { status: 404 });
  if (!CODE.test(codigo)) throw new Response('El link no es válido.', { status: 404 });
  const customer = await getStoreCustomer(request, slug);
  if (!customer) throw redirect(`/tienda/${slug}/cuenta?volver=${encodeURIComponent(`grupo:${codigo}`)}`);
  return data({ store, customer: { nombre: customer.nombre } });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const slug = params.slug ?? '';
  const customer = await getStoreCustomer(request, slug);
  if (!customer) throw redirect(`/tienda/${slug}/cuenta?volver=${encodeURIComponent(`grupo:${params.codigo ?? ''}`)}`);
  try {
    const group = await joinCustomerGroup(customer.jwt, slug, params.codigo ?? '');
    return redirect(`/tienda/${slug}/chat/grupos/${group.id}`);
  } catch (error) {
    if (error instanceof ApiError) return data({ message: error.message }, { status: error.status });
    throw error;
  }
}

export default function JoinCustomerGroup() {
  const { store, customer } = useLoaderData<typeof loader>();
  const failed = useActionData<typeof action>();
  const navigation = useNavigation();
  return (
    <main className="store-shell">
      <StoreHeader store={store} customerName={customer.nombre} />
      <section className="store-groups store-groups--join" aria-labelledby="unirse-titulo">
        <span className="store-groups__icon store-groups__icon--big" aria-hidden="true">
          <Users size={28} />
        </span>
        <h1 id="unirse-titulo">Te invitaron a un grupo de {store.nombre}</h1>
        <p>
          Vas a entrar como <b>{customer.nombre}</b>. Los demás del grupo y la tienda van a ver tu nombre y lo que escribas desde
          ahora.
        </p>
        {failed?.message ? <output className="form-error">{failed.message}</output> : null}
        <Form method="post">
          <button type="submit" className="submit-order" disabled={navigation.state !== 'idle'}>
            Unirme al grupo
          </button>
        </Form>
        <Link to={`/tienda/${store.slug}`}>Ahora no</Link>
      </section>
    </main>
  );
}
