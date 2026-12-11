import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { ArrowDown, ArrowLeft, ArrowUp } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { catalogAbilities, type Product } from '~/utils/catalog';
import { categoryRows, type CategoryHierarchy } from '~/utils/categories';
import type { loader as businessLoader } from './_business';
import { SectionTabs } from '~/components/panel/PageParts';

export const meta: MetaFunction = () => [{ title: 'Categorías · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const [hierarchy, products] = await Promise.all([
    settle(apiRequest<CategoryHierarchy>(token, '/catalogo/jerarquia?inactivas=true')),
    settle(apiRequest<Product[]>(token, '/catalogo/productos')),
  ]);
  return data({
    available: hierarchy !== null,
    categories: hierarchy ? categoryRows(hierarchy, products ?? []) : [],
  });
}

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
  const { available, categories } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const canManage = catalogAbilities(layout?.user.rol ?? '').manageCategories;
  const busy = useNavigation().state !== 'idle';
  const activeCategories = categories.filter((c) => c.activo);
  const destinations = activeCategories.flatMap((c) =>
    c.subcategorias.filter((s) => s.activo).map((s) => ({ id: s.id, label: `${c.nombre} › ${s.nombre}` })),
  );

  return (
    <div className="ws-page ws-page--wide">
      <div className="ws-page__head ws-page__head--wide">
        <div className="ws-page__titles">
          <p className="ws-page__eyebrow">{layout?.user.empresaNombre.toUpperCase()}</p>
          <h1 className="ws-page__title">Categorías</h1>
          <p className="ws-page__lead">
            Cambiá nombres, ordená con las flechas (así se ven en la tienda), desactivá lo que ya no usás y reordená tus productos. Una categoría con productos activos no se
            puede desactivar: primero mové sus productos a otra.
          </p>
        </div>
        <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/mercaderia">
          <ArrowLeft size={16} aria-hidden="true" /> Mercadería
        </Link>
      </div>
      <SectionTabs />

      {result && (
        <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>
          {result.message}
        </p>
      )}
      {!available && <p className="ws-alert" role="alert">No pudimos cargar las categorías.</p>}
      {available && categories.length === 0 && (
        <div className="ws-empty">
          <b>Todavía no hay categorías.</b>Creá la primera desde Mercadería, al cargar un producto.
        </div>
      )}

      {categories.map((category, categoryIndex) => (
        <section key={category.id} className={`ws-card${category.activo ? '' : ' is-muted'}`} aria-labelledby={`cat-${category.id}`}>
          <div className="ws-categories__head">
            {canManage && (
              <OrderArrows
                intent="order-category"
                id={category.id}
                name={category.nombre}
                first={categoryIndex === 0}
                last={categoryIndex === categories.length - 1}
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
                                {destinations
                                  .filter((d) => d.id !== sub.id)
                                  .map((d) => (
                                    <option key={d.id} value={d.id}>{d.label}</option>
                                  ))}
                              </select>
                              <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Mover</button>
                            </Form>
                          )}
                          {activeCategories.length > 1 && (
                            <Form method="post" className="ws-inline-form">
                              <input type="hidden" name="intent" value="move-subcategory" />
                              <input type="hidden" name="id" value={sub.id} />
                              <select name="familiaId" aria-label={`Pasar ${sub.nombre} a otra categoría`} required defaultValue="">
                                <option value="" disabled>Pasar a la categoría…</option>
                                {activeCategories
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

