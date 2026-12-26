import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { ArrowLeft, Plus, Users } from 'lucide-react';
import { StoreHeader } from '~/components/store/StoreHeader';
import { ApiError } from '~/services/api.server';
import { getStoreCustomer, signOutCookie } from '~/services/customer-session.server';
import { createCustomerGroup, fetchCustomerGroups, fetchStore, type CustomerGroups } from '~/services/store.server';
import { membersLabel } from '~/utils/customer-groups';
import { messageTime, shortText } from '~/utils/messaging';

/**
 * Owner 2026-12-26 — the customer's groups in this store: up to 3 of their own (apart from the
 * store's plan), each with the store in it; others join with the group's link.
 */
export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [
  { title: loaderData ? `Grupos | ${loaderData.store.nombre}` : 'Tienda no encontrada' },
];

export async function loader({ request, params }: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  const store = await fetchStore(slug).catch(() => {
    throw new Response('No pudimos cargar la tienda.', { status: 503 });
  });
  if (!store) throw new Response('Tienda no encontrada', { status: 404 });
  const customer = await getStoreCustomer(request, slug);
  if (!customer) throw redirect(`/tienda/${slug}/cuenta?volver=grupos`);
  try {
    const groups = await fetchCustomerGroups(customer.jwt, slug);
    return data({ store, customer: { nombre: customer.nombre }, groups, error: null as string | null });
  } catch (error) {
    if (error instanceof ApiError && [401, 403].includes(error.status)) {
      throw redirect(`/tienda/${slug}/cuenta?volver=grupos&error=sesion`, { headers: { 'Set-Cookie': await signOutCookie(request) } });
    }
    const empty: CustomerGroups = { maximo: 3, creados: 0, grupos: [] };
    return data({ store, customer: { nombre: customer.nombre }, groups: empty, error: 'No pudimos cargar tus grupos. Probá de nuevo en unos minutos.' });
  }
}

export async function action({ request, params }: ActionFunctionArgs) {
  const slug = params.slug ?? '';
  const customer = await getStoreCustomer(request, slug);
  if (!customer) throw redirect(`/tienda/${slug}/cuenta?volver=grupos`);
  const form = await request.formData();
  const nombre = String(form.get('nombre') ?? '').trim();
  if (!nombre) return data({ message: 'Poné un nombre al grupo.' }, { status: 400 });
  try {
    const group = await createCustomerGroup(customer.jwt, slug, nombre);
    return redirect(`/tienda/${slug}/chat/grupos/${group.id}?nuevo=1`);
  } catch (error) {
    if (error instanceof ApiError) return data({ message: error.message }, { status: error.status });
    throw error;
  }
}

export default function CustomerGroupsPage() {
  const { store, customer, groups, error } = useLoaderData<typeof loader>();
  const created = useActionData<typeof action>();
  const navigation = useNavigation();
  const full = groups.creados >= groups.maximo;
  return (
    <main className="store-shell">
      <StoreHeader store={store} customerName={customer.nombre}>
        <Link className="cart-trigger" to={`/tienda/${store.slug}/chat`}>Mensajes</Link>
      </StoreHeader>
      <section className="store-groups" aria-labelledby="grupos-titulo">
        <header className="store-groups__head">
          <Link className="chat-head__back" to={`/tienda/${store.slug}/chat`} aria-label="Volver al chat con la tienda">
            <ArrowLeft size={20} aria-hidden="true" />
          </Link>
          <h1 id="grupos-titulo">Grupos</h1>
        </header>
        <p className="store-groups__intro">
          Armá un grupo con quien quieras para comprar juntos en {store.nombre}. La tienda siempre está en el grupo; los demás entran
          con el link que compartís.
        </p>
        {error ? <output className="form-error">{error}</output> : null}
        {groups.grupos.length > 0 ? (
          <ul className="store-groups__list">
            {groups.grupos.map((group) => (
              <li key={group.id}>
                <Link to={`/tienda/${store.slug}/chat/grupos/${group.id}`}>
                  <span className="store-groups__icon" aria-hidden="true">
                    <Users size={18} />
                  </span>
                  <span className="store-groups__text">
                    <b>{group.nombre}</b>
                    <small>
                      {group.ultimo ? shortText(group.ultimo.texto, 60) || 'Foto o archivo' : membersLabel(group.miembros)}
                    </small>
                  </span>
                  {group.ultimo ? <time dateTime={group.ultimo.createdAt}>{messageTime(group.ultimo.createdAt)}</time> : null}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="store-groups__empty">Todavía no estás en ningún grupo de esta tienda.</p>
        )}
        {full ? (
          <p className="store-groups__limit">
            Ya tenés {groups.maximo} grupos tuyos en esta tienda. Borrá uno para crear otro.
          </p>
        ) : (
          <Form method="post" className="store-groups__new">
            <label htmlFor="grupo-nombre">Nuevo grupo</label>
            <span className="store-groups__row">
              <input id="grupo-nombre" name="nombre" maxLength={60} required placeholder="Ej.: Compra del barrio" autoComplete="off" />
              <button type="submit" className="submit-order" disabled={navigation.state !== 'idle'}>
                <Plus size={16} aria-hidden="true" /> Crear
              </button>
            </span>
            <small>
              Podés tener hasta {groups.maximo} grupos tuyos ({groups.creados} de {groups.maximo}).
            </small>
            {created?.message ? <output className="form-error">{created.message}</output> : null}
          </Form>
        )}
      </section>
    </main>
  );
}
