import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import {
  Form,
  useActionData,
  useLoaderData,
  useNavigation,
  useRouteLoaderData,
} from 'react-router';
import { CalendarClock, Package, Store, Tag, Tags } from 'lucide-react';
import { useRef, useState } from 'react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatMoney } from '~/utils/format';
import type { Hierarchy } from '~/utils/catalog';
import { cardLink, cleared, filterQuery, hrefOf, isFiltered, pageOf, searchQuery, type ListResults } from '~/utils/list-search';
import { forRole } from '~/utils/product-search';
import { OFFER_SEARCH, type OfferProduct } from '~/utils/product-views';
import {
  OFFER_STATES,
  canManageOffers,
  offerDays,
  offerFor,
  offerPayload,
  offerWhat,
  todayAR,
  type Offer,
} from '~/utils/offers';
import type { loader as businessLoader } from './_business';
import { KpiCards, PageHeader, Pagination, StatusPill } from '~/components/panel/PageParts';
import { ListSearch, useListParams } from '~/components/panel/ListSearch';
import { MAX_PICKED, NothingFound, PagePicker, PickBar, PickedFields, usePicks, type Picks } from '~/components/panel/ListPicks';

export const meta: MetaFunction = () => [{ title: 'Ofertas · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const url = new URL(request.url);
  const [offers, hierarchy, products] = await Promise.all([
    settle(apiRequest<Offer[]>(token, '/ofertas')),
    settle(apiRequest<Hierarchy>(token, '/catalogo/jerarquia')),
    settle(apiRequest<OfferResults>(token, `/ofertas/productos?${searchQuery(url.searchParams, OFFER_SEARCH)}`)),
  ]);
  return data({
    available: offers !== null,
    offers: offers ?? [],
    categories: hierarchy?.familias ?? [],
    products,
  });
}

type OfferResults = ListResults<OfferProduct, 'activos' | 'oferta:vigente' | 'oferta:programada' | 'oferta:sin' | 'tienda:publicados'>;

type ActionData = { ok: boolean; message: string; at?: number };

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const fail = (message: string, status = 400) => data<ActionData>({ ok: false, message }, { status });
  try {
    if (intent === 'create') {
      // BR-SRC-011: «every result» is worked out again by the API with the same filters.
      if (form.get('todos') === '1' && form.get('alcance') !== 'categoria') {
        const query = searchQuery(new URLSearchParams(String(form.get('filtros') ?? '')), OFFER_SEARCH);
        const all = await apiRequest<{ ids: string[]; total: number }>(token, `/catalogo/productos/buscar/ids?vista=ofertas&${query}`);
        if (all.total > MAX_PICKED) {
          return fail(`Son ${all.total} productos y una oferta lleva hasta ${MAX_PICKED}. Achicá la búsqueda con un filtro.`);
        }
        for (const id of all.ids) form.append('productoId', id);
      }
      const parsed = offerPayload(form);
      if (!parsed.ok) return fail(parsed.message);
      await apiRequest(token, '/ofertas', { method: 'POST', body: JSON.stringify(parsed.body) });
      return data<ActionData>({ ok: true, message: `Oferta «${parsed.body.nombre}» creada.`, at: Date.now() });
    }
    if (intent === 'end') {
      const id = String(form.get('ofertaId') ?? '');
      await apiRequest(token, `/ofertas/${encodeURIComponent(id)}/terminar`, { method: 'POST' });
      return data<ActionData>({ ok: true, message: 'Oferta terminada: los precios vuelven a ser los de siempre.' });
    }
    return fail('Acción desconocida.');
  } catch (error) {
    if (error instanceof ApiError) return fail(error.message, error.status);
    throw error;
  }
}

/**
 * OR-B4-046 §4.4 (D4), stage C3 — the business's offers: a percent off or an offer price between two
 * days, for some products or a whole category, in every channel or only in the store. Everyone
 * sees them; the Owner and the Admin create and end them.
 */
export default function OffersPage() {
  const data = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const canManage = canManageOffers(layout?.user);
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const { params } = useListParams();
  const { products } = data;
  const search = filterQuery(params, OFFER_SEARCH);
  const picks = usePicks(products?.filas.map((p) => p.id) ?? [], products?.total ?? 0, search, result?.at);
  const form = useRef<HTMLDivElement>(null);
  const card = (key: string, value: string) => cardLink(params, OFFER_SEARCH, key, value);

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Productos"
        title="Ofertas"
        lead="Un precio especial entre dos fechas, que el cliente ve como «Oferta». Cuando termina, cada producto vuelve solo a su precio. Si un producto tiene su propio descuento, se cobra el más bajo de los dos: nunca se suman."
      />

      {result && (
        <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>
          {result.message}
        </p>
      )}
      {!data.available && <p className="ws-alert" role="alert">No pudimos cargar las ofertas.</p>}

      {products && (
        <KpiCards
          label="Tus productos en oferta"
          items={[
            { icon: Package, tone: 'blue', value: products.tarjetas.activos, label: 'Productos activos', to: hrefOf(cleared(params, OFFER_SEARCH)) },
            { icon: Tag, tone: 'green', value: products.tarjetas['oferta:vigente'], label: 'En oferta', ...card('oferta', 'vigente') },
            { icon: CalendarClock, tone: 'yellow', value: products.tarjetas['oferta:programada'], label: 'Oferta programada', ...card('oferta', 'programada') },
            { icon: Tags, tone: 'neutral', value: products.tarjetas['oferta:sin'], label: 'Sin oferta', ...card('oferta', 'sin') },
            { icon: Store, tone: 'orange', value: products.tarjetas['tienda:publicados'], label: 'En la tienda', ...card('tienda', 'publicados') },
          ]}
        />
      )}

      <section className="ws-card" aria-labelledby="offers-title">
        <h2 id="offers-title" className="ws-card__title">Tus ofertas</h2>
        {data.offers.length === 0 ? (
          <div className="ws-empty">
            <b>Todavía no hay ofertas.</b>
            {canManage ? 'Marcá productos en la lista y creá la primera.' : 'Las crea el Owner o un Administrador.'}
          </div>
        ) : (
          <div className="ws-table-wrap">
            <table className="ws-table ws-table--sheet ws-table--offers">
              <thead>
                <tr>
                  <th>Oferta</th>
                  <th>Qué</th>
                  <th>Para</th>
                  <th>Días</th>
                  <th>Dónde</th>
                  <th>Estado</th>
                  {canManage && <th aria-label="Acciones" />}
                </tr>
              </thead>
              <tbody>
                {data.offers.map((offer) => {
                  const state = OFFER_STATES[offer.estado];
                  return (
                    <tr key={offer.id} className={offer.estado === 'terminada' ? 'is-muted' : undefined}>
                      <td className="ws-sheet__wide"><b>{offer.nombre}</b></td>
                      <td data-label="Qué">{offerWhat(offer)}</td>
                      <td data-label="Para">{offerFor(offer)}</td>
                      <td data-label="Días">{offerDays(offer)}</td>
                      <td data-label="Dónde">{offer.soloTienda ? 'Solo tienda online' : 'Tienda, mostrador y chat'}</td>
                      <td data-label="Estado"><span className={`ws-chip ws-chip--${state.tone}`}>{state.label}</span></td>
                      {canManage && (
                        <td className={offer.estado === 'terminada' ? 'is-empty' : 'ws-sheet__wide'}>
                          {offer.estado !== 'terminada' && (
                            <Form method="post">
                              <input type="hidden" name="intent" value="end" />
                              <input type="hidden" name="ofertaId" value={offer.id} />
                              <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>
                                {offer.estado === 'programada' ? 'Cancelar' : 'Terminar'}
                              </button>
                            </Form>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {products && (
        <div className={canManage ? 'ws-workspace' : undefined}>
          <section className="ws-card" aria-label="Productos">
            <ListSearch
              definition={forRole(OFFER_SEARCH, products.opciones, params)}
              options={products.opciones}
              suggestions={products.sugerencias}
              total={products.total}
              picker={canManage && products.filas.length > 0 ? <PagePicker picks={picks} /> : null}
            />
            {products.filas.length === 0 ? (
              <NothingFound clear={isFiltered(params, OFFER_SEARCH) ? hrefOf(cleared(params, OFFER_SEARCH)) : null}>
                <b>Todavía no hay productos activos.</b>
              </NothingFound>
            ) : (
              <ul className="ws-hit">
                {products.filas.map((product) => (
                  <ProductLine key={product.id} product={product} picks={canManage ? picks : null} />
                ))}
              </ul>
            )}
            <Pagination page={pageOf(products)} noun={products.total === 1 ? 'producto' : 'productos'} />
            <PickBar picks={picks} total={products.total}>
              <button type="button" className="ws-button ws-button--primary ws-button--auto" onClick={() => form.current?.scrollIntoView({ block: 'start', behavior: 'smooth' })}>
                Crear oferta con {picks.count}
              </button>
            </PickBar>
          </section>
          {canManage && (
            <div ref={form} className="ws-offer__side">
              <NewOffer key={result?.at ?? 0} categories={data.categories} picks={picks} search={search} busy={busy} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** A product of the list with its offers, the ones running and the ones to come. */
function ProductLine({ product: p, picks }: Readonly<{ product: OfferProduct; picks: Picks | null }>) {
  return (
    <li className={`ws-hit__row${picks ? ' has-pick' : ''}`}>
      {picks && (
        <label className="ws-search__pick">
          <input type="checkbox" checked={picks.has(p.id)} aria-label={`Marcar ${p.nombre}`} onChange={() => picks.toggle(p.id)} />
        </label>
      )}
      <div className="ws-hit__what">
        <span className="ws-catalog__name">{p.nombre}</span>
        <p className="ws-hit__meta">{[p.codigoInterno, p.marca, p.publicado ? null : 'sin publicar'].filter(Boolean).join(' · ')}</p>
        {p.ofertas.length > 0 && (
          <div className="ws-hit__marks">
            {p.ofertas.map((offer) => (
              <StatusPill key={`${offer.nombre}-${offer.estado}`} tone={OFFER_STATES[offer.estado].tone}>
                {offer.nombre}: {offerWhat(offer)}
                {offer.estado === 'programada' && ' (programada)'}
              </StatusPill>
            ))}
          </div>
        )}
      </div>
      <div className="ws-hit__figure">
        <b>{formatMoney(p.precio)}</b>
      </div>
    </li>
  );
}

function NewOffer({
  categories,
  picks,
  search,
  busy,
}: {
  categories: Array<{ id: string; nombre: string }>;
  picks: Picks;
  search: string;
  busy: boolean;
}) {
  const [type, setType] = useState<'PORCENTAJE' | 'PRECIO'>('PORCENTAJE');
  const [scope, setScope] = useState<'productos' | 'categoria'>('productos');
  const today = todayAR();
  const byCategory = scope === 'categoria' && type === 'PORCENTAJE';

  return (
    <section className="ws-card" aria-labelledby="new-offer">
      <h2 id="new-offer" className="ws-card__title">Nueva oferta</h2>
      <Form method="post" className="ws-offer">
        <input type="hidden" name="intent" value="create" />
        <label className="ws-field">
          <span className="ws-field__label">Nombre</span>
          <span className="ws-field__control"><input name="nombre" required maxLength={80} placeholder="Semana de la yerba" /></span>
        </label>
        <fieldset className="ws-offer__group">
          <legend className="ws-field__label">Qué</legend>
          <label className="ws-check">
            <input type="radio" name="tipo" value="PORCENTAJE" checked={type === 'PORCENTAJE'} onChange={() => setType('PORCENTAJE')} />
            <span><b>Un porcentaje de descuento</b><small>Por ejemplo, 20 % menos sobre el precio de lista.</small></span>
          </label>
          <label className="ws-check">
            <input type="radio" name="tipo" value="PRECIO" checked={type === 'PRECIO'} onChange={() => { setType('PRECIO'); setScope('productos'); }} />
            <span><b>Un precio de oferta</b><small>Cada producto elegido se vende a ese precio.</small></span>
          </label>
        </fieldset>
        <div className="ws-offer__row">
          <label className="ws-field">
            <span className="ws-field__label">{type === 'PRECIO' ? 'Precio de oferta' : 'Descuento'}</span>
            <span className="ws-field__control">
              <input name="valor" inputMode="decimal" required placeholder={type === 'PRECIO' ? '999' : '20'} />
              <span aria-hidden="true">{type === 'PRECIO' ? '$' : '%'}</span>
            </span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Primer día</span>
            <span className="ws-field__control"><input name="desde" type="date" required defaultValue={today} min={today} /></span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Último día</span>
            <span className="ws-field__control"><input name="hasta" type="date" required min={today} /></span>
          </label>
        </div>
        <fieldset className="ws-offer__group">
          <legend className="ws-field__label">Para qué productos</legend>
          <label className="ws-check">
            <input type="radio" name="alcance" value="productos" checked={!byCategory} onChange={() => setScope('productos')} />
            <span><b>Los que marqué en la lista</b></span>
          </label>
          <label className="ws-check">
            <input
              type="radio"
              name="alcance"
              value="categoria"
              checked={byCategory}
              disabled={type === 'PRECIO'}
              onChange={() => setScope('categoria')}
            />
            <span><b>Toda una categoría</b><small>Solo con porcentaje.</small></span>
          </label>
        </fieldset>
        {byCategory ? (
          <label className="ws-field">
            <span className="ws-field__label">Categoría</span>
            <span className="ws-field__control">
              <select name="familiaId" required defaultValue="">
                <option value="" disabled>Elegí una categoría</option>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </span>
          </label>
        ) : (
          <>
            <PickedFields picks={picks} search={search} name="productoId" />
            <p className="ws-meta" aria-live="polite">
              {picks.count === 0
                ? 'Marcá los productos en la lista.'
                : `${picks.count} ${picks.count === 1 ? 'producto marcado' : 'productos marcados'} en la lista.`}
            </p>
          </>
        )}
        <label className="ws-check">
          <input type="checkbox" name="soloTienda" value="true" />
          <span><b>Solo en la tienda online</b><small>Si no la marcás, rige también en el mostrador y en el chat.</small></span>
        </label>
        <button className="ws-button ws-button--primary ws-button--auto" disabled={busy || (!byCategory && picks.count === 0)}>Crear oferta</button>
      </Form>
    </section>
  );
}
