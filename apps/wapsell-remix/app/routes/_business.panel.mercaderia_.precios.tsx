import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import {
  Form,
  Link,
  useActionData,
  useLoaderData,
  useNavigation,
  useRouteLoaderData,
  useSearchParams,
} from 'react-router';
import { Package, Store, TrendingDown, TrendingUp } from 'lucide-react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatMoney } from '~/utils/format';
import {
  bulkItemsFrom,
  bulkMessage,
  bulkRuleFrom,
  catalogAbilities,
  type BulkPreview,
} from '~/utils/catalog';
import type { loader as businessLoader } from './_business';
import { KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { ListSearch, useListParams } from '~/components/panel/ListSearch';
import { NothingFound } from '~/components/panel/ListPicks';
import { cardLink, cleared, filterQuery, hrefOf, isFiltered, pageOf, renamedAddress, searchQuery, withValue, type ListResults } from '~/utils/list-search';
import { forRole } from '~/utils/product-search';
import { OLD_PRICE_NAMES, PRICE_SEARCH, type PricedProduct } from '~/utils/product-views';

export const meta: MetaFunction = () => [{ title: 'Precios · Wapsell' }];
export const handle = { pageHeader: true };

type PriceResults = ListResults<PricedProduct, 'activos' | 'costo:cambio' | 'ganancia:baja' | 'tienda:publicados'>;

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const moved = renamedAddress(url, OLD_PRICE_NAMES);
  if (moved) throw redirect(moved);
  const params = url.searchParams;
  const parsed = bulkRuleFrom(params);
  const filtros = filterQuery(params, PRICE_SEARCH);
  const [results, preview] = await Promise.all([
    settle(apiRequest<PriceResults>(token, `/catalogo/precios/productos?${searchQuery(params, PRICE_SEARCH)}`)),
    parsed?.ok
      ? apiRequest<BulkPreview>(token, '/catalogo/precios/vista-previa', { method: 'POST', body: JSON.stringify({ ...parsed.rule, filtros }) }).then(
          (value) => ({ ok: true as const, value }),
          (error: unknown) => ({ ok: false as const, message: error instanceof ApiError ? error.message : 'No pudimos calcular los precios.' }),
        )
      : null,
  ]);
  return data({
    results,
    invalid: parsed && !parsed.ok ? parsed.message : null,
    preview: preview?.ok ? preview.value : null,
    previewError: preview && !preview.ok ? preview.message : null,
  });
}

type ActionData = { ok: boolean; message: string };

/** Applies the rule to the products of the preview, with the prices the person saw. */
export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const fail = (message: string, status = 400) => data<ActionData>({ ok: false, message }, { status });
  const parsed = bulkRuleFrom(new URLSearchParams([...form.entries()].map(([k, v]) => [k, String(v)])));
  if (!parsed?.ok) return fail(parsed?.message ?? 'Elegí la regla antes de aplicar.');
  // BR-SRC-011: the API looks the filters up again and checks that every price is still the one seen.
  const filtros = filterQuery(new URLSearchParams(String(form.get('filtros') ?? '')), PRICE_SEARCH);
  const items = bulkItemsFrom(form);
  if (items.length === 0) return fail('No hay precios para cambiar.');
  try {
    const result = await apiRequest<{ actualizados: number; regla: string }>(token, '/catalogo/precios/actualizacion', {
      method: 'POST',
      body: JSON.stringify({ ...parsed.rule, filtros, items }),
    });
    // Back to the rule without its value: the same percent again would apply on top of the new prices.
    const next = new URLSearchParams(filtros);
    for (const key of ['modo', 'redondeo']) {
      const v = String(form.get(key) ?? '');
      if (v) next.set(key, v);
    }
    next.set('listo', String(result.actualizados));
    next.set('regla', result.regla);
    return redirect(`/panel/mercaderia/precios?${next.toString()}`);
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

/**
 * OR-B4-046 §4.3, stage C2, with the search of SSD-SRC-001 stage 2 — every price with its cost and
 * what it earns, and a rule for all the ones the search finds: a percent over the current price, or
 * the cost plus a margin. First the person sees every change; nothing changes until they apply it.
 */
export default function BulkPricesPage() {
  const data = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const can = catalogAbilities(layout?.user);
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const [searchParams] = useSearchParams();
  const value = (key: string) => searchParams.get(key) ?? '';
  const mode = value('modo') === 'margen' ? 'margen' : 'porcentaje';
  const { preview } = data;
  const changing = preview?.productos.filter((p) => p.cambia) ?? [];

  const { params } = useListParams();
  const { results } = data;
  const search = filterQuery(params, PRICE_SEARCH);
  const card = (key: string, value: string) => cardLink(params, PRICE_SEARCH, key, value);

  const head = (
    <PageHeader
      eyebrow="Productos"
      title="Precios"
      lead="Buscá los productos y cambiá todos sus precios de una vez: un porcentaje, o el costo más tu ganancia. Primero ves cada cambio; nada cambia hasta que lo apliques."
    />
  );

  if (!can.changePrices) {
    return (
      <div className="ws-page ws-page--wide">
        {head}
        <p className="ws-alert" role="alert">Los precios los cambia el Owner o un Administrador.</p>
      </div>
    );
  }

  return (
    <div className="ws-page ws-page--wide">
      {head}

      {result &&
        (result.ok ? (
          <output className="ws-success-note">{result.message}</output>
        ) : (
          <p className="ws-alert" role="alert">{result.message}</p>
        ))}
      {!result && searchParams.has('listo') && (
        <output className="ws-success-note">
          {bulkMessage(Number(searchParams.get('listo')), value('regla'))}
        </output>
      )}

      {!results && <p className="ws-alert" role="alert">No pudimos cargar los precios.</p>}
      {results && (
        <KpiCards
          label="Tus precios"
          items={[
            { icon: Package, tone: 'blue', value: results.tarjetas.activos, label: 'Productos activos', to: hrefOf(cleared(params, PRICE_SEARCH)) },
            { icon: TrendingUp, tone: 'orange', value: results.tarjetas['costo:cambio'], label: 'Cambió el costo', ...card('costo', 'cambio') },
            { icon: TrendingDown, tone: 'red', value: results.tarjetas['ganancia:baja'], label: 'Ganancia baja', note: 'menos de 10 %', ...card('ganancia', 'baja') },
            { icon: Store, tone: 'green', value: results.tarjetas['tienda:publicados'], label: 'En la tienda', ...card('tienda', 'publicados') },
          ]}
        />
      )}

      {(data.invalid || data.previewError) && (
        <p className="ws-alert" role="alert">{data.invalid ?? data.previewError}</p>
      )}

      {preview && (
        <section className="ws-card" aria-labelledby="bulk-preview">
          <h2 id="bulk-preview" className="ws-card__title">
            {preview.cambian === 0
              ? 'Ningún precio cambia con esta regla'
              : `${preview.cambian === 1 ? 'Cambia 1 precio' : `Cambian ${preview.cambian} precios`} (${preview.regla})`}
          </h2>
          <Link className="ws-link" to={hrefOf(withValue(params, 'valor', null))} preventScrollReset>
            Cerrar sin cambiar nada
          </Link>
          {preview.productos.length === 0 ? (
            <div className="ws-empty"><b>No hay productos activos con esos filtros.</b></div>
          ) : (
            <Form method="post" className="ws-form">
              <input type="hidden" name="filtros" value={filterQuery(searchParams, PRICE_SEARCH)} />
              {(['modo', 'valor', 'redondeo'] as const).map((key) => (
                <input key={key} type="hidden" name={key} value={value(key)} />
              ))}
              <div className="ws-table-wrap">
                <table className="ws-table ws-table--sheet ws-table--bulkprice">
                  <thead>
                    <tr>
                      <th>Producto</th>
                      <th className="is-num">Costo</th>
                      <th className="is-num">Precio de hoy</th>
                      <th className="is-num">Precio nuevo</th>
                      <th className="is-num">Ganancia</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.productos.map((row) => {
                      const markup = row.precioNuevo !== null && row.costo > 0 ? Math.round(((row.precioNuevo - row.costo) / row.costo) * 100) : null;
                      const markupClass = markup !== null && markup < 0 ? 'ws-bulkprice__loss' : undefined;
                      return (
                        <tr key={row.productoId} className={row.cambia ? undefined : 'is-muted'}>
                          <td className="ws-sheet__wide">
                            <span className="ws-sheet__name">
                              <b>{row.nombre}</b>
                              <small>{[row.codigoInterno, row.marca].filter(Boolean).join(' · ')}</small>
                            </span>
                            {row.cambia && (
                              <>
                                <input type="hidden" name="productoId" value={row.productoId} />
                                <input type="hidden" name="precioActual" value={String(row.precioActual)} />
                              </>
                            )}
                          </td>
                          <td className="is-num" data-label="Costo">{formatMoney(row.costo)}</td>
                          <td className="is-num" data-label="Precio de hoy">{formatMoney(row.precioActual)}</td>
                          <td className="is-num" data-label="Precio nuevo">
                            {row.precioNuevo === null ? <span className="ws-sheet__none">Sin costo</span> : <b>{formatMoney(row.precioNuevo)}</b>}
                          </td>
                          <td className="is-num" data-label="Ganancia">
                            {markup === null ? '—' : <span className={markupClass}>{markup} %</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="ws-sheet__foot">
                <p className="ws-sheet__summary">
                  {changing.length === 0
                    ? 'Probá con otro porcentaje o con otros filtros.'
                    : `Se aplica a ${changing.length === 1 ? '1 producto' : `${changing.length} productos`}. Cada cambio queda en la auditoría.`}
                </p>
                <button className="ws-button ws-button--primary ws-button--auto" disabled={busy || changing.length === 0}>
                  Aplicar a {changing.length === 1 ? '1 producto' : `${changing.length} productos`}
                </button>
              </div>
            </Form>
          )}
        </section>
      )}

      {results && (
        <div className="ws-workspace">
          <section className="ws-card" aria-label="Productos">
            <ListSearch
              definition={forRole(PRICE_SEARCH, results.opciones, params)}
              options={results.opciones}
              suggestions={results.sugerencias}
              total={results.total}
            />
            {results.filas.length === 0 ? (
              <NothingFound clear={isFiltered(params, PRICE_SEARCH) ? hrefOf(cleared(params, PRICE_SEARCH)) : null}>
                <b>Todavía no hay productos activos.</b>
              </NothingFound>
            ) : (
              <ul className="ws-hit">
                {results.filas.map((product) => (
                  <PriceLine key={product.id} product={product} />
                ))}
              </ul>
            )}
            <Pagination page={pageOf(results)} noun={results.total === 1 ? 'producto' : 'productos'} />
          </section>

          <section className="ws-card" aria-labelledby="bulk-rule">
            <h2 id="bulk-rule" className="ws-card__title">
              Cambiar el precio de {results.total === 1 ? 'este producto' : `estos ${results.total} productos`}
            </h2>
            <p className="ws-field__hint">Los que muestra la lista con los filtros puestos, en todas sus páginas.</p>
            {/* Keyed by the address: after applying, the fields show the rule without its value. */}
            <Form method="get" className="ws-bulkprice" key={searchParams.toString()}>
              {[...new URLSearchParams(search)].map(([key, v]) => (
                <input key={`${key}:${v}`} type="hidden" name={key} value={v} />
              ))}
              <fieldset className="ws-bulkprice__how">
                <legend className="ws-field__label">Cómo</legend>
                <label className="ws-check">
                  <input type="radio" name="modo" value="porcentaje" defaultChecked={mode === 'porcentaje'} />
                  <span>
                    <b>Subir o bajar un porcentaje</b>
                    <small>Sobre el precio de hoy. Para bajar, escribí un número negativo (−5).</small>
                  </span>
                </label>
                <label className="ws-check">
                  <input type="radio" name="modo" value="margen" defaultChecked={mode === 'margen'} />
                  <span>
                    <b>Costo más ganancia</b>
                    <small>El precio queda en el último costo más ese porcentaje de ganancia.</small>
                  </span>
                </label>
              </fieldset>
              <div className="ws-bulkprice__which">
                <label className="ws-field">
                  <span className="ws-field__label">Porcentaje</span>
                  <span className="ws-field__control">
                    <input name="valor" inputMode="decimal" required defaultValue={value('valor')} placeholder="10" />
                    <span aria-hidden="true">%</span>
                  </span>
                </label>
                <label className="ws-field">
                  <span className="ws-field__label">Redondear a</span>
                  <span className="ws-field__control">
                    <select name="redondeo" defaultValue={value('redondeo') || '1'}>
                      <option value="1">$ 1</option>
                      <option value="10">$ 10</option>
                      <option value="100">$ 100</option>
                    </select>
                  </span>
                </label>
              </div>
              <button className="ws-button ws-button--primary ws-button--auto" disabled={busy || results.total === 0}>Ver los cambios</button>
            </Form>
          </section>
        </div>
      )}
    </div>
  );
}

const percent = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });

/** A product of the list: its price, its cost and what it earns. */
function PriceLine({ product: p }: Readonly<{ product: PricedProduct }>) {
  return (
    <li className="ws-hit__row">
      <div className="ws-hit__what">
        <Link className="ws-catalog__name" to={`/panel/mercaderia?p=${p.id}`}>
          {p.nombre}
        </Link>
        <p className="ws-hit__meta">{[p.codigoInterno, p.marca].filter(Boolean).join(' · ')}</p>
        <div className="ws-hit__marks">
          {p.precioARevisar && <StatusPill tone="warning">Cambió el costo</StatusPill>}
          {p.ganancia === null ? (
            <StatusPill tone="muted">Sin costo</StatusPill>
          ) : p.ganancia < 0 ? (
            <StatusPill tone="danger">Se vende a pérdida</StatusPill>
          ) : null}
        </div>
      </div>
      <div className="ws-hit__figure">
        <b>{formatMoney(p.precio)}</b>
        {p.ganancia !== null && (
          <small className={p.ganancia < 0 ? 'is-out' : undefined}>
            costo {formatMoney(p.costo)} · {percent.format(p.ganancia)} %
          </small>
        )}
      </div>
    </li>
  );
}
