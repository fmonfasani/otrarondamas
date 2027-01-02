import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { ArrowDown, ArrowUp, CircleCheck, FolderOpen, FolderTree, Folders } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { catalogAbilities } from '~/utils/catalog';
import { destinationsOf, type CategoryHierarchy, type CategoryRow } from '~/utils/categories';
import { cardLink, cleared, hrefOf, isFiltered, pageOf, searchQuery, type ListResults } from '~/utils/list-search';
import { CATEGORY_SEARCH } from '~/utils/list-views';
import type { loader as businessLoader } from './_business';
import { KpiCards, PageHeader, Pagination } from '~/components/panel/PageParts';
import { ListSearch, useListParams } from '~/components/panel/ListSearch';
import { NothingFound } from '~/components/panel/ListPicks';

export const meta: MetaFunction = () => [{ title: 'Categorías · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const [results, hierarchy] = await Promise.all([
    settle(apiRequest<CategoryResults>(token, `/catalogo/jerarquia/buscar?${searchQuery(url.searchParams, CATEGORY_SEARCH)}`)),
    // Every category, whatever the list shows: where products and subcategories can go.
    settle(apiRequest<CategoryHierarchy>(token, '/catalogo/jerarquia?inactivas=true')),
  ]);
  return data({ results, destinations: destinationsOf(hierarchy ?? { familias: [], subfamilias: [] }) });
}

type CategoryResults = ListResults<CategoryRow, 'todas' | 'activas' | 'vacias' | 'sinSubcategorias'>;

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const id = encodeURIComponent(String(form.get('id') ?? ''));
  const text = (key: string) => String(form.get(key) ?? '').trim();
  const fail = (message: string, status = 400) => data<ActionData>({ ok: false, message }, { status });
  const send = (path: string, method: 'PATCH' | 'POST', body: unknown) =>
    apiRequest<{ movidos?: number }>(token, path, { method, body: JSON.stringify(body) });
  try {
    switch (intent) {
      case 'rename-category':
      case 'rename-subcategory': {
        const nombre = text('nombre');
        if (!nombre) return fail('Escribí el nombre.');
        const level = intent === 'rename-category' ? 'categorias' : 'subcategorias';
        await send(`/catalogo/jerarquia/${level}/${id}`, 'PATCH', { nombre });
        return data<ActionData>({ ok: true, message: `Nombre cambiado a «${nombre}».` });
      }
      case 'toggle-category':
      case 'toggle-subcategory': {
        const activo = text('activo') === 'true';
        const level = intent === 'toggle-category' ? 'categorias' : 'subcategorias';
        await send(`/catalogo/jerarquia/${level}/${id}`, 'PATCH', { activo });
        return data<ActionData>({ ok: true, message: activo ? 'Activada.' : 'Desactivada: ya no aparece para elegir.' });
      }
      case 'move-subcategory': {
        const familiaId = text('familiaId');
        if (!familiaId) return fail('Elegí la categoría.');
        await send(`/catalogo/jerarquia/subcategorias/${id}`, 'PATCH', { familiaId });
        return data<ActionData>({ ok: true, message: 'Subcategoría movida, con sus productos.' });
      }
      case 'order-category':
      case 'order-subcategory': {
        const direccion = text('direccion') === 'arriba' ? 'arriba' : 'abajo';
        const level = intent === 'order-category' ? 'categorias' : 'subcategorias';
        await send(`/catalogo/jerarquia/${level}/${id}/orden`, 'POST', { direccion });
        return data<ActionData>({ ok: true, message: 'Orden actualizado.' });
      }
      case 'move-products': {
        const destinoSubfamiliaId = text('destino');
        if (!destinoSubfamiliaId) return fail('Elegí a dónde mover los productos.');
        const moved = await send(`/catalogo/jerarquia/subcategorias/${id}/mover-productos`, 'POST', {
          destinoSubfamiliaId,
        });
        const count = moved.movidos ?? 0;
        return data<ActionData>({ ok: true, message: count === 1 ? '1 producto movido.' : `${count} productos movidos.` });
      }
      default:
        return fail('Acción desconocida.');
    }
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

/**
 * F2a (Mercadería ERP, Owner 2026-12-11) — the business's categories and subcategories: rename,
 * deactivate and bring back, move a subcategory to another category, and move products between
 * subcategories. Type and subtype stay automatic («General»). The API decides who may change them.
 */
export default function CategoriesPage() {
  const { results, destinations } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const canManage = catalogAbilities(layout?.user).manageCategories;
  const busy = useNavigation().state !== 'idle';
  const { params } = useListParams();
  const card = (key: string, value: string) => cardLink(params, CATEGORY_SEARCH, key, value);
  const filtered = isFiltered(params, CATEGORY_SEARCH);
  // The arrows move one place in the store's order: they only make sense when the list shows it.
  const inOrder = !filtered && ['', 'propio'].includes(params.get('orden') ?? '');

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Productos"
        title="Categorías"
        lead="Cambiá nombres, ordená con las flechas (así se ven en la tienda), desactivá lo que ya no usás y reordená tus productos. Una categoría con productos activos no se puede desactivar: primero mové sus productos a otra."
      />

      {result && (
        <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>
          {result.message}
        </p>
      )}
      {!results && <p className="ws-alert" role="alert">No pudimos cargar las categorías.</p>}
      {results && (
        <>
          <KpiCards
            label="Tus categorías"
            items={[
              { icon: Folders, tone: 'blue', value: results.tarjetas.todas, label: 'Categorías', to: hrefOf(cleared(params, CATEGORY_SEARCH)) },
              { icon: CircleCheck, tone: 'green', value: results.tarjetas.activas, label: 'Activas', ...card('activa', 'si') },
              { icon: FolderOpen, tone: 'yellow', value: results.tarjetas.vacias, label: 'Vacías', ...card('productos', 'sin') },
              { icon: FolderTree, tone: 'neutral', value: results.tarjetas.sinSubcategorias, label: 'Sin subcategorías', ...card('subcategorias', 'sin') },
            ]}
          />
          <section className="ws-card" aria-label="Buscar categorías">
            <ListSearch definition={CATEGORY_SEARCH} options={results.opciones} suggestions={results.sugerencias} total={results.total} />
            {results.filas.length === 0 && (
              <NothingFound clear={filtered ? hrefOf(cleared(params, CATEGORY_SEARCH)) : null}>
                <b>Todavía no hay categorías.</b>Creá la primera desde Productos.
              </NothingFound>
            )}
          </section>
        </>
      )}

      {results?.filas.map((category) => (
        <section key={category.id} className={`ws-card${category.activo ? '' : ' is-muted'}`} aria-labelledby={`cat-${category.id}`}>
          <div className="ws-categories__head">
            {canManage && inOrder && (
              <OrderArrows
                intent="order-category"
                id={category.id}
                name={category.nombre}
                first={category.lugar === 0}
                last={category.lugar === results.tarjetas.todas - 1}
                busy={busy}
              />
            )}
            <h2 id={`cat-${category.id}`} className="ws-card__title">
              {category.nombre}{' '}
              <span className={`ws-chip ws-chip--${category.activo ? 'success' : 'muted'}`}>
                {category.activo ? 'Activa' : 'Desactivada'}
              </span>
            </h2>
            <span className="ws-categories__count">
              {category.productos === 1 ? '1 producto activo' : `${category.productos} productos activos`}
            </span>
          </div>
          {canManage && (
            <div className="ws-categories__actions">
              <Form method="post" className="ws-inline-form">
                <input type="hidden" name="intent" value="rename-category" />
                <input type="hidden" name="id" value={category.id} />
                <label className="ws-field">
                  <span className="ws-field__label">Nombre</span>
                  <span className="ws-field__control">
                    <input name="nombre" defaultValue={category.nombre} required maxLength={80} />
                  </span>
                </label>
                <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Renombrar</button>
              </Form>
              <Form method="post">
                <input type="hidden" name="intent" value="toggle-category" />
                <input type="hidden" name="id" value={category.id} />
                <input type="hidden" name="activo" value={String(!category.activo)} />
                <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>
                  {category.activo ? 'Desactivar' : 'Activar'}
                </button>
              </Form>
            </div>
          )}

          <div className="ws-table-wrap">
            <table className="ws-table ws-table--sheet">
              <thead>
                <tr>
                  <th>Subcategoría</th>
                  <th>Productos activos</th>
                  <th>Estado</th>
                  {canManage && <th aria-label="Acciones" />}
                </tr>
              </thead>
              <tbody>
                {category.subcategorias.map((sub, subIndex) => (
                  <tr key={sub.id} className={sub.activo ? undefined : 'is-muted'}>
                    <td className="ws-sheet__wide">
                      {canManage ? (
                        <Form method="post" className="ws-inline-form">
                          <input type="hidden" name="intent" value="rename-subcategory" />
                          <input type="hidden" name="id" value={sub.id} />
                          <input name="nombre" aria-label={`Nombre de ${sub.nombre}`} defaultValue={sub.nombre} required maxLength={80} />
                          <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Renombrar</button>
                        </Form>
                      ) : (
                        <b>{sub.nombre}</b>
                      )}
                    </td>
                    <td data-label="Productos activos">{sub.productos}</td>
                    <td data-label="Estado">{sub.activo ? 'Activa' : 'Desactivada'}</td>
                    {canManage && (
                      <td className="ws-sheet__wide">
                        <div className="ws-categories__row-actions">
                          <OrderArrows
                            intent="order-subcategory"
                            id={sub.id}
                            name={sub.nombre}
                            first={subIndex === 0}
                            last={subIndex === category.subcategorias.length - 1}
                            busy={busy}
                          />
                          {sub.productos > 0 && (
                            <Form method="post" className="ws-inline-form">
                              <input type="hidden" name="intent" value="move-products" />
                              <input type="hidden" name="id" value={sub.id} />
                              <select name="destino" aria-label={`Mover los productos de ${sub.nombre} a`} required defaultValue="">
                                <option value="" disabled>Mover productos a…</option>
                                {destinations.subcategories
                                  .filter((d) => d.id !== sub.id)
                                  .map((d) => (
                                    <option key={d.id} value={d.id}>{d.label}</option>
                                  ))}
                              </select>
                              <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Mover</button>
                            </Form>
                          )}
                          {destinations.categories.length > 1 && (
                            <Form method="post" className="ws-inline-form">
                              <input type="hidden" name="intent" value="move-subcategory" />
                              <input type="hidden" name="id" value={sub.id} />
                              <select name="familiaId" aria-label={`Pasar ${sub.nombre} a otra categoría`} required defaultValue="">
                                <option value="" disabled>Pasar a la categoría…</option>
                                {destinations.categories
                                  .filter((c) => c.id !== category.id)
                                  .map((c) => (
                                    <option key={c.id} value={c.id}>{c.nombre}</option>
                                  ))}
                              </select>
                              <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Pasar</button>
                            </Form>
                          )}
                          <Form method="post">
                            <input type="hidden" name="intent" value="toggle-subcategory" />
                            <input type="hidden" name="id" value={sub.id} />
                            <input type="hidden" name="activo" value={String(!sub.activo)} />
                            <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>
                              {sub.activo ? 'Desactivar' : 'Activar'}
                            </button>
                          </Form>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      {results && <Pagination page={pageOf(results)} noun={results.total === 1 ? 'categoría' : 'categorías'} />}
    </div>
  );
}

/** F1d — one place up or down; the first cannot go up and the last cannot go down. */
function OrderArrows({
  intent,
  id,
  name,
  first,
  last,
  busy,
}: Readonly<{ intent: string; id: string; name: string; first: boolean; last: boolean; busy: boolean }>) {
  return (
    <span className="ws-categories__order">
      {(['arriba', 'abajo'] as const).map((direccion) => (
        <Form method="post" key={direccion}>
          <input type="hidden" name="intent" value={intent} />
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="direccion" value={direccion} />
          <button
            className="ws-icon-button"
            disabled={busy || (direccion === 'arriba' ? first : last)}
            aria-label={`Mover ${name} ${direccion === 'arriba' ? 'arriba' : 'abajo'}`}
          >
            {direccion === 'arriba' ? <ArrowUp size={16} aria-hidden="true" /> : <ArrowDown size={16} aria-hidden="true" />}
          </button>
        </Form>
      ))}
    </span>
  );
}

