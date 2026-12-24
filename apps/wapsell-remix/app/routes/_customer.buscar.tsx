import { useEffect, useRef } from 'react';
import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useLoaderData, useSubmit } from 'react-router';
import { Heart, SlidersHorizontal, Store, X } from 'lucide-react';
import { favoriteIds, getBuyer } from '~/services/buyer-session.server';
import { fetchExplorer, fetchExplorerSearch } from '~/services/store.server';
import { formatMoney } from '~/utils/format';
import { activeFilterCount, apiParamsFor, EMPTY_SEARCH, fold, UPCOMING_FILTERS, RESULT_TABS, resultTabOf, SEARCH_ORDERS, searchHref, searchParamsOf, tabHref } from '~/utils/explorer';
import { trackP02 } from '~/utils/tiendas';
import { ExplorerSearch } from '~/components/explorer/ExplorerSearch';
import { Carousel, ProductCard, StoreCard } from '~/components/explorer/ExplorerCards';
import explorerStyles from '../styles/explorer.css?url';

export const links = () => [{ rel: 'stylesheet', href: explorerStyles }];

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [
  { title: loaderData?.result.q ? `${loaderData.result.q} · Buscar en Wapsell` : 'Buscar en Wapsell' },
  { name: 'description', content: 'Buscá productos, marcas y negocios en todas las tiendas de Wapsell.' },
];

/**
 * Marketplace, step 3 (Owner, 2026-11-26) — Wapsell's search across every store: products, brands
 * and stores, forgiving typos («¿Quisiste decir…?»), with filters (rubro, brand, price, «en
 * oferta», «abierto ahora») and order (relevance, best sellers, price, newest). Everything travels
 * in the link, so a search can be shared. Public, like Explorar.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const params = searchParamsOf(url);
  const tab = resultTabOf(url.searchParams.get('tipo'));
  // The page link keeps the tab; the API only gets the search filters.
  const page = new URLSearchParams(params);
  if (tab !== 'todo') page.set('tipo', tab);
  const buyer = await getBuyer(request);
  const [result, favs, explorer] = await Promise.all([
    fetchExplorerSearch(apiParamsFor(params, tab), buyer).catch(() => null),
    favoriteIds(buyer),
    fetchExplorer(buyer).catch(() => null),
  ]);
  return data(
    { result: result ?? { ...EMPTY_SEARCH, q: params.get('q') ?? '' }, failed: !result, params: page.toString(), tab, buyer: buyer ? { nombre: buyer.nombre } : null, favs, popular: explorer?.tendencias?.terminos ?? [] },
    { headers: { 'Cache-Control': 'private, no-cache' } },
  );
}

export default function Buscar() {
  const { result, failed, params: raw, tab, buyer, favs, popular } = useLoaderData<typeof loader>();
  const params = new URLSearchParams(raw);
  const submit = useSubmit();
  const filters = useRef<HTMLDetailsElement>(null);
  // A new search (filters applied, a chip removed, another page) closes the sheet.
  useEffect(() => filters.current?.removeAttribute('open'), [raw]);
  const marcas = params.getAll('marca');
  const rubro = params.get('rubro');
  const categoria = params.get('categoria');
  const oferta = params.has('oferta');
  const abierto = params.has('abierto');
  const orden = params.get('orden') ?? 'relevancia';
  const min = params.get('min');
  const max = params.get('max');
  // What a new search from the box keeps: the filters, never the page.
  const keep = [...params.entries()].filter(([k]) => k !== 'q' && k !== 'pagina') as Array<[string, string]>;
  const chips: Array<{ label: string; href: string }> = [
    ...(rubro ? [{ label: rubro, href: searchHref(params, { rubro: null }) }] : []),
    ...(categoria ? [{ label: categoria, href: searchHref(params, { categoria: null }) }] : []),
    ...marcas.map((m) => ({ label: m, href: searchHref(params, { marca: marcas.filter((x) => x !== m) }) })),
    ...(min || max
      ? [{ label: `${min ? `desde ${formatMoney(min)}` : ''}${min && max ? ' ' : ''}${max ? `hasta ${formatMoney(max)}` : ''}`, href: searchHref(params, { min: null, max: null }) }]
      : []),
  ];

  // P02-V15: with nothing found, offer to drop the filters (keeping the words and the tab).
  const filtered = chips.length > 0 || (oferta && tab !== 'ofertas') || abierto;
  const clearHref = tabHref(new URLSearchParams(result.q ? { q: result.q } : {}), tab);
  const active = activeFilterCount(params);

  return (
    <div className="wx">
      <header className="wx-top">
        <Link to="/explorar" className="wx-brand" aria-label="Wapsell, explorar">
          wapsell<span>.</span>
        </Link>
        <span className="wx-top__actions">
          {buyer ? (
            <Link to="/favoritos" className="wx-account wx-account--icon" aria-label="Mis favoritos">
              <Heart size={17} aria-hidden="true" />
            </Link>
          ) : null}
          <Link to={buyer ? '/cuenta' : `/es/auth/login?redirectTo=${encodeURIComponent(`/buscar?${raw}`)}`} className="wx-account">
            {buyer ? `Hola, ${buyer.nombre.split(' ')[0]}` : 'Ingresar'}
          </Link>
        </span>
      </header>

      <ExplorerSearch defaultValue={result.q} keep={keep} popular={popular} from="buscar" />

      <nav className="wx-tabs" aria-label="Tipo de resultado">
        {RESULT_TABS.map(([key, label]) => {
          let count: number | null = null;
          if (key === 'tiendas') count = result.negocios.length;
          else if (key === 'productos' && tab !== 'ofertas') count = result.total;
          return (
            <Link
              key={key}
              to={tabHref(params, key)}
              className={`wx-tab${tab === key ? ' is-on' : ''}`}
              aria-current={tab === key ? 'page' : undefined}
              preventScrollReset
              onClick={() => trackP02('search_results_tab', { tipo: key })}
            >
              {label}
              {count !== null && !failed ? <small>{count}</small> : null}
            </Link>
          );
        })}
      </nav>

      <div className="wx-tools">
        {tab === 'ofertas' ? null : (
          <Link to={searchHref(params, { oferta: oferta ? null : '1' })} className={`wx-toggle${oferta ? ' is-on' : ''}`} aria-pressed={oferta} preventScrollReset>
            En oferta
          </Link>
        )}
        <Link to={searchHref(params, { abierto: abierto ? null : '1' })} className={`wx-toggle${abierto ? ' is-on' : ''}`} aria-pressed={abierto} preventScrollReset>
          Abierto ahora
        </Link>
        {/* A tap on the dark backdrop (the details itself) closes the sheet. */}
        <details
          className="wx-filters"
          ref={filters}
          onClick={(e) => {
            if (e.target === e.currentTarget) e.currentTarget.open = false;
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') filters.current?.removeAttribute('open');
          }}
          onToggle={(event) => {
            if (event.currentTarget.open) trackP02('search_filter_opened', { from: 'buscar', activos: active });
          }}
        >
          <summary>
            <SlidersHorizontal size={15} aria-hidden="true" /> Filtros
            {active > 0 ? <span className="wx-count" aria-label={`${active} elegidos`}>{active}</span> : null}
          </summary>
          <Form method="get" action="/buscar" className="wx-sheet" onSubmit={() => trackP02('search_filters_applied', { from: 'buscar' })}>
            <div className="wx-sheet__head">
              <b>Filtros</b>
              {active > 0 ? (
                <Link to={clearHref} className="wx-sheet__clear" preventScrollReset>
                  Limpiar
                </Link>
              ) : null}
              <button type="button" aria-label="Cerrar filtros" onClick={() => filters.current?.removeAttribute('open')}>
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            {[...params.entries()]
              .filter(([k]) => ['q', 'orden', 'tipo'].includes(k))
              .map(([k, v]) => (
                <input key={k} type="hidden" name={k} value={v} />
              ))}
            <fieldset>
              <legend>Disponibilidad</legend>
              <label>
                <input type="checkbox" name="abierto" value="1" defaultChecked={abierto} /> Abierto ahora
              </label>
              {tab === 'ofertas' ? null : (
                <label>
                  <input type="checkbox" name="oferta" value="1" defaultChecked={oferta} /> En oferta
                </label>
              )}
            </fieldset>
            {result.facetas.rubros.length > 0 ? (
              <fieldset>
                <legend>Rubro</legend>
                <label>
                  <input type="radio" name="rubro" value="" defaultChecked={!rubro} /> Todos
                </label>
                {result.facetas.rubros.map((r) => (
                  <label key={r}>
                    <input type="radio" name="rubro" value={r} defaultChecked={rubro === r} /> {r}
                  </label>
                ))}
              </fieldset>
            ) : null}
            {result.facetas.categorias.length > 0 ? (
              <fieldset>
                <legend>Categoría</legend>
                <label>
                  <input type="radio" name="categoria" value="" defaultChecked={!categoria} /> Todas
                </label>
                {result.facetas.categorias.map((c) => (
                  <label key={c.nombre}>
                    <input type="radio" name="categoria" value={c.nombre} defaultChecked={fold(categoria ?? '') === fold(c.nombre)} /> {c.nombre} <small>{c.cantidad}</small>
                  </label>
                ))}
              </fieldset>
            ) : null}
            {result.facetas.marcas.length > 0 ? (
              <fieldset>
                <legend>Marca</legend>
                {result.facetas.marcas.map((m) => (
                  <label key={m.nombre}>
                    <input type="checkbox" name="marca" value={m.nombre} defaultChecked={marcas.includes(m.nombre)} /> {m.nombre} <small>{m.cantidad}</small>
                  </label>
                ))}
              </fieldset>
            ) : null}
            <fieldset className="wx-range">
              <legend>
                Precio
                {result.facetas.precio ? (
                  <small>
                    De {formatMoney(result.facetas.precio.min)} a {formatMoney(result.facetas.precio.max)}
                  </small>
                ) : null}
              </legend>
              <label>
                Desde $
                <input type="number" name="min" min={0} inputMode="numeric" defaultValue={min ?? ''} />
              </label>
              <label>
                Hasta $
                <input type="number" name="max" min={0} inputMode="numeric" defaultValue={max ?? ''} />
              </label>
            </fieldset>
            <fieldset className="wx-upcoming" disabled>
              <legend>
                Próximamente <small>todavía no filtran</small>
              </legend>
              {UPCOMING_FILTERS.map(([id, label, values]) => (
                <div key={id} className="wx-upcoming__row">
                  <span>{label}</span>
                  <span className="wx-upcoming__chips">
                    {values.map((v) => (
                      <button key={v} type="button" disabled>
                        {v}
                      </button>
                    ))}
                  </span>
                </div>
              ))}
            </fieldset>
            <button type="submit">Ver resultados</button>
          </Form>
        </details>
        <Form method="get" action="/buscar" className="wx-order" onChange={(e) => submit(e.currentTarget, { preventScrollReset: true })}>
          {[...params.entries()]
            .filter(([k]) => k !== 'orden' && k !== 'pagina')
            .map(([k, v], i) => (
              <input key={`${k}-${i}`} type="hidden" name={k} value={v} />
            ))}
          <label>
            <select name="orden" defaultValue={orden} aria-label="Ordenar">
              {SEARCH_ORDERS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <noscript>
            <button type="submit">Ordenar</button>
          </noscript>
        </Form>
      </div>

      {chips.length > 0 ? (
        <div className="wx-active" aria-label="Filtros elegidos">
          {chips.map((c) => (
            <Link key={c.label} to={c.href} preventScrollReset>
              {c.label} <X size={13} aria-label="Quitar" />
            </Link>
          ))}
          {active > 1 ? (
            <Link to={clearHref} className="wx-active__clear" preventScrollReset>
              Limpiar todo
            </Link>
          ) : null}
        </div>
      ) : null}

      {result.sugerencia ? (
        <p className="wx-didyoumean">
          ¿Quisiste decir <Link to={searchHref(params, { q: result.sugerencia })}>{result.sugerencia}</Link>?
        </p>
      ) : null}

      {failed ? <p className="wx-empty">No pudimos buscar ahora. Probá en un ratito.</p> : null}

      {tab === 'todo' && result.negocios.length > 0 ? (
        <Carousel title="Negocios" icon={<Store size={18} aria-hidden="true" />}>
          {result.negocios.map((s) => (
            <StoreCard key={s.slug} store={s} compact />
          ))}
        </Carousel>
      ) : null}

      {tab === 'tiendas' ? (
        <section className="wx-section" aria-labelledby="wx-results">
          <h2 id="wx-results">
            {result.negocios.length === 1 ? '1 tienda' : `${result.negocios.length} tiendas`}
            {result.q ? <small> para «{result.q}»</small> : null}
          </h2>
          {result.negocios.length === 0 && !failed ? (
            <NoResults what="tiendas" q={result.q} clearHref={filtered ? clearHref : null} />
          ) : (
            <div className="wx-results wx-results--stores">
              {result.negocios.map((s) => (
                <StoreCard key={s.slug} store={s} />
              ))}
            </div>
          )}
        </section>
      ) : (
      <section className="wx-section" aria-labelledby="wx-results">
        <h2 id="wx-results">
          {productCount(result.total, tab === 'ofertas')}
          {result.q ? <small> para «{result.q}»</small> : null}
        </h2>
        {result.total === 0 && !failed ? (
          <NoResults what={tab === 'ofertas' ? 'ofertas' : 'productos'} q={result.q} clearHref={filtered ? clearHref : null} />
        ) : (
          <div className="wx-results">
            {result.productos.map((p) => (
              <ProductCard key={`${p.tienda.slug}-${p.productoId}`} product={p} fav={{ on: favs.includes(p.productoId), signedIn: Boolean(buyer) }} />
            ))}
          </div>
        )}
      </section>
      )}

      {tab !== 'tiendas' && result.paginas > 1 ? (
        <nav className="wx-pages" aria-label="Páginas">
          {result.pagina > 1 ? <Link to={searchHref(params, { pagina: String(result.pagina - 1) })}>Anterior</Link> : <span />}
          <span>
            Página {result.pagina} de {result.paginas}
          </span>
          {result.pagina < result.paginas ? <Link to={searchHref(params, { pagina: String(result.pagina + 1) })}>Siguiente</Link> : <span />}
        </nav>
      ) : null}

      <footer className="wx-foot">
        <Link to="/explorar">Volver a Explorar</Link>
      </footer>
    </div>
  );
}

function productCount(total: number, offers: boolean): string {
  const noun = offers ? ['oferta', 'ofertas'] : ['producto', 'productos'];
  return total === 1 ? `1 ${noun[0]}` : `${total} ${noun[1]}`;
}

/** P02-V15 Sin resultados — say what was not found and how to widen the search. */
function NoResults({ what, q, clearHref }: Readonly<{ what: string; q: string; clearHref: string | null }>) {
  return (
    <div className="wx-empty">
      <p>
        No encontramos {what}
        {q ? ` para «${q}»` : ''}.
      </p>
      <p>Probá con menos palabras, otra marca{clearHref ? ' o sacando filtros' : ''}.</p>
      <p className="wx-empty__actions">
        {clearHref ? <Link to={clearHref}>Sacar todos los filtros</Link> : null}
        <Link to="/tiendas">Ver todas las tiendas</Link>
      </p>
    </div>
  );
}
