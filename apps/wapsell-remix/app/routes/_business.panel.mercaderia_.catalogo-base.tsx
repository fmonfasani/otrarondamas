import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { ArrowLeft, Search } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { SectionTabs } from '~/components/panel/PageParts';
import { adoptionItems, baseCatalogsFor, baseStoreTypes, catalogAbilities, type BaseCatalogSummary } from '~/utils/catalog';
import type { loader as businessLoader } from './_business';

export const meta: MetaFunction = () => [{ title: 'Catálogos base · Mercadería · Wapsell' }];
export const handle = { pageHeader: true };

type BaseCatalog = BaseCatalogSummary & { descripcion: string | null };
type BaseItem = {
  id: string;
  gtin: string | null;
  nombre: string;
  marca: string | null;
  contenido: string | null;
  categoria: string;
  subcategoria: string | null;
  presentaciones: Array<{ nombre: string; factor: number }>;
  yaLoTenes: boolean;
};
type ItemsPage = { catalogo: BaseCatalog; total: number; page: number; pageSize: number; items: BaseItem[] };

/**
 * F1e E2 (Owner 2026-12-11) — copy products from a Wapsell base catalog (a brand or a template per
 * store type) into the business's Mercadería, each with the business's own cost and price.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const chosen = url.searchParams.get('c');
  // F1e E3: the business picks its store type here (the sign-up does not ask it).
  const rubro = url.searchParams.get('rubro')?.trim().toLowerCase() || null;
  const q = url.searchParams.get('q')?.trim() ?? '';
  const page = Math.max(1, Number(url.searchParams.get('pagina')) || 1);
  const [catalogs, items] = await Promise.all([
    settle(apiRequest<BaseCatalog[]>(token, '/catalogo/base')),
    chosen
      ? settle(
          apiRequest<ItemsPage>(
            token,
            `/catalogo/base/${encodeURIComponent(chosen)}/productos?page=${page}${q ? `&q=${encodeURIComponent(q)}` : ''}`,
          ),
        )
      : null,
  ]);
  return data({ catalogs, items, chosen, q, rubro });
}

type ActionData = { ok: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const catalogId = String(form.get('catalogoId') ?? '');
  const parsed = adoptionItems(form);
  if (!parsed.ok) return data<ActionData>({ ok: false, message: parsed.message }, { status: 400 });
  try {
    const result = await apiRequest<{ copiados: number; omitidos: Array<{ nombre: string }> }>(
      token,
      `/catalogo/base/${encodeURIComponent(catalogId)}/adoptar`,
      { method: 'POST', body: JSON.stringify({ items: parsed.items }) },
    );
    const skipped = result.omitidos.length ? ` Ya tenías: ${result.omitidos.map((o) => o.nombre).join(', ')}.` : '';
    return data<ActionData>({
      ok: true,
      message: `${result.copiados === 1 ? 'Copiamos 1 producto' : `Copiamos ${result.copiados} productos`} a tu Mercadería (sin publicar en la tienda todavía).${skipped}`,
    });
  } catch (error) {
    if (error instanceof ApiError) return data<ActionData>({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

export default function BaseCatalogPage() {
  const { catalogs, items, chosen, q, rubro } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = catalogAbilities(layout?.user.rol ?? '');
  const busy = useNavigation().state !== 'idle';
  const base = '/panel/mercaderia/catalogo-base';

  return (
    <div className="ws-page ws-page--wide">
      <div className="ws-page__head ws-page__head--wide">
        <div className="ws-page__titles">
          <p className="ws-page__eyebrow">{layout?.user.empresaNombre.toUpperCase()}</p>
          <h1 className="ws-page__title">Catálogos base</h1>
          <p className="ws-page__subtitle">
            Productos ya cargados por Wapsell (marcas y plantillas por rubro). Elegí los que vendés, poné tu costo y tu precio, y se copian a tu Mercadería.
          </p>
        </div>
        <Link className="ws-button ws-button--outline ws-button--auto" to="/panel/mercaderia">
          <ArrowLeft size={16} aria-hidden="true" /> Mercadería
        </Link>
      </div>
      <SectionTabs />

      {!(can.createProducts && can.changePrices) ? (
        <p className="ws-alert" role="alert">Copiar productos lo hace quien puede crear productos y poner precios (Owner o Administrador).</p>
      ) : catalogs === null ? (
        <p className="ws-alert" role="alert">No pudimos cargar los catálogos base.</p>
      ) : catalogs.length === 0 ? (
        <p className="ws-empty">Todavía no hay catálogos base publicados.</p>
      ) : (
        <>
          {result && (
            <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>
              {result.message}
            </p>
          )}
          <BaseCatalogPicker catalogs={catalogs} chosen={chosen} rubro={rubro} base={base} />

          {chosen && !items && <p className="ws-alert" role="alert">No encontramos ese catálogo.</p>}
          {items && (
            <section className="ws-card ws-card--table" aria-labelledby="base-items">
              <h2 id="base-items" className="ws-card__title">{items.catalogo.nombre}</h2>
              <Form method="get" className="ws-form--inline">
                <input type="hidden" name="c" value={items.catalogo.id} />
                {rubro && <input type="hidden" name="rubro" value={rubro} />}
                <label className="ws-field__control">
                  <Search size={16} aria-hidden="true" />
                  <input name="q" defaultValue={q} placeholder="Buscar por nombre, marca o código" aria-label="Buscar en el catálogo base" />
                </label>
                <button className="ws-button ws-button--outline ws-button--auto" type="submit">Buscar</button>
              </Form>
              <Form method="post">
                <input type="hidden" name="catalogoId" value={items.catalogo.id} />
                <div className="ws-table-wrap">
                  <table className="ws-table ws-table--sheet">
                    <thead>
                      <tr>
                        <th>Copiar</th>
                        <th>Producto</th>
                        <th>Categoría</th>
                        <th>Packs</th>
                        <th className="is-num">Tu costo</th>
                        <th className="is-num">Tu precio</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.items.map((item) => (
                        <tr key={item.id}>
                          <td>
                            {item.yaLoTenes ? (
                              <span className="ws-meta">Ya lo tenés</span>
                            ) : (
                              <input type="checkbox" name="elegido" value={item.id} aria-label={`Copiar ${item.nombre}`} />
                            )}
                            <input type="hidden" name={`nombre-${item.id}`} value={item.nombre} />
                          </td>
                          <td>
                            <b>{item.nombre}{item.contenido ? ` ${item.contenido}` : ''}</b>
                            <small className="ws-meta"> {[item.marca, item.gtin].filter(Boolean).join(' · ')}</small>
                          </td>
                          <td>{item.subcategoria ? `${item.categoria} › ${item.subcategoria}` : item.categoria}</td>
                          <td>{item.presentaciones.map((p) => p.nombre).join(', ') || '—'}</td>
                          <td className="is-num">
                            <input className="ws-sheet-input" name={`costo-${item.id}`} inputMode="decimal" disabled={item.yaLoTenes} aria-label={`Costo de ${item.nombre}`} />
                          </td>
                          <td className="is-num">
                            <input className="ws-sheet-input" name={`precio-${item.id}`} inputMode="decimal" disabled={item.yaLoTenes} aria-label={`Precio de ${item.nombre}`} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="ws-form--inline">
                  <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>
                    {busy ? 'Copiando…' : 'Copiar los tildados a mi Mercadería'}
                  </button>
                  {items.total > items.pageSize && (
                    <span className="ws-meta">
                      Página {items.page} de {Math.ceil(items.total / items.pageSize)} ·{' '}
                      {items.page > 1 && <Link to={`${base}?c=${items.catalogo.id}${rubro ? `&rubro=${encodeURIComponent(rubro)}` : ''}&q=${encodeURIComponent(q)}&pagina=${items.page - 1}`}>Anterior</Link>}{' '}
                      {items.page * items.pageSize < items.total && (
                        <Link to={`${base}?c=${items.catalogo.id}${rubro ? `&rubro=${encodeURIComponent(rubro)}` : ''}&q=${encodeURIComponent(q)}&pagina=${items.page + 1}`}>Siguiente</Link>
                      )}
                    </span>
                  )}
                </div>
              </Form>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/**
 * F1e E3 — «¿Qué negocio tenés?»: the store types as chips, then that type's templates and the
 * brands that suit it. The choice only filters this screen.
 */
function BaseCatalogPicker({
  catalogs,
  chosen,
  rubro,
  base,
}: Readonly<{ catalogs: BaseCatalog[]; chosen: string | null; rubro: string | null; base: string }>) {
  const types = baseStoreTypes(catalogs);
  const { plantillas, marcas } = baseCatalogsFor(catalogs, rubro);
  const href = (params: { rubro?: string | null; c?: string }) => {
    const out = new URLSearchParams();
    if (params.rubro) out.set('rubro', params.rubro);
    if (params.c) out.set('c', params.c);
    const text = out.toString();
    return text ? `${base}?${text}` : base;
  };
  const chip = (active: boolean) => `ws-chip ${active ? 'ws-chip--secondary' : ''}`;
  const group = (title: string, list: BaseCatalogSummary[]) =>
    list.length > 0 && (
      <div className="ws-base-catalogs__group">
        <h2 className="ws-field__label">{title}</h2>
        <ul className="ws-base-catalogs">
          {list.map((c) => (
            <li key={c.id}>
              <Link to={href({ rubro, c: c.id })} className={chip(c.id === chosen)} aria-current={c.id === chosen ? 'true' : undefined}>
                {c.nombre} · {c.productos}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <div className="ws-base-catalogs__picker">
      {types.length > 0 && (
        <nav aria-label="Tipo de negocio" className="ws-base-catalogs__group">
          <h2 className="ws-field__label">¿Qué negocio tenés?</h2>
          <ul className="ws-base-catalogs">
            <li>
              <Link to={href({})} className={chip(!rubro)} aria-current={!rubro ? 'true' : undefined}>
                Todos
              </Link>
            </li>
            {types.map((t) => (
              <li key={t}>
                <Link to={href({ rubro: t })} className={chip(t === rubro)} aria-current={t === rubro ? 'true' : undefined}>
                  {t.charAt(0).toUpperCase() + t.slice(1)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {group('Plantillas', plantillas)}
      {group('Marcas', marcas)}
      {plantillas.length + marcas.length === 0 && <p className="ws-empty">No hay catálogos para ese tipo de negocio todavía.</p>}
    </div>
  );
}
