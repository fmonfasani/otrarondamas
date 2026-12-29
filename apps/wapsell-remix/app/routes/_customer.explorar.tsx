import { useEffect } from 'react';
import { data, redirect, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useNavigation } from 'react-router';
import { SlidersHorizontal, Store, Tag } from 'lucide-react';
import { MAX_PAGES, offersApart, showingHref, showingOf, showingQuery, suggestedStores, type Showing } from '~/utils/home';
import { trackP02 } from '~/utils/tiendas';
import { zoneOf } from '~/utils/zone';
import { buyerApi, favoriteIds, getBuyer } from '~/services/buyer-session.server';
import type { Purchases } from '~/utils/purchases';
import { fetchExplorer, fetchExplorerSearch } from '~/services/store.server';
import { EMPTY_EXPLORER, EMPTY_SEARCH, searchHref } from '~/utils/explorer';
import { ExplorerSearch } from '~/components/explorer/ExplorerSearch';
import { Carousel, ProductCard, StoreCard } from '~/components/explorer/ExplorerCards';
import { BuyAgain, HomeTop, NothingToShow, Picks, Showcase } from '~/components/explorer/HomeParts';
import explorerStyles from '../styles/explorer.css?url';

export const links = () => [{ rel: 'stylesheet', href: explorerStyles }];

export const meta: MetaFunction = () => [
  { title: 'Comprar en Wapsell' },
  { name: 'description', content: 'Productos y ofertas de los negocios de tu barrio, todos en un solo lugar.' },
];

/**
 * OR-B4-062 (Owner, 2026-12-23) — Inicio, the customer app's home: the products of every store
 * together, without choosing one first. The categories filter them right here; the stores take
 * turns and the ones in the customer's zone go first. Public: anyone looks; buying and chatting ask
 * for an account. Stores by rubro, which used to open here, are in Tiendas.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const { searchParams } = new URL(request.url);
  const rubro = searchParams.get('rubro');
  if (rubro) return redirect(`/tiendas?rubro=${encodeURIComponent(rubro)}`);
  const showing = showingOf(searchParams);
  const zona = zoneOf(request.headers.get('Cookie'));
  const buyer = await getBuyer(request);
  const [found, explorer, favs, compras, me] = await Promise.all([
    fetchExplorerSearch(showingQuery(showing, zona), buyer).catch(() => null),
    fetchExplorer(buyer).catch(() => null),
    favoriteIds(buyer),
    buyer ? buyerApi<Purchases>('/compras', { jwt: buyer.jwt }).catch(() => null) : Promise.resolve(null),
    buyer ? buyerApi<{ foto: string | null }>('/me', { jwt: buyer.jwt }).catch(() => null) : Promise.resolve(null),
  ]);
  const { negocios, carruseles, tendencias } = explorer ?? EMPTY_EXPLORER;
  return data(
    {
      showing,
      found: found ?? EMPTY_SEARCH,
      failed: !found,
      zona: zona?.nombre ?? null,
      nombre: buyer?.nombre ?? null,
      // Their photo (the one from Google, if they did not pick another); initials without one.
      foto: me?.ok ? me.data.foto : null,
      favs,
      ofertas: carruseles.ofertas,
      negocios: suggestedStores(carruseles.masPedidos, negocios, 8),
      populares: tendencias?.terminos ?? [],
      // I05: a failure here only hides the block; the rest of Inicio keeps working.
      frecuentes: compras?.ok ? compras.data.frecuentes.filter((f) => f.disponible).slice(0, 6) : [],
    },
    // Always asked again: changing the zone or a ♥ has to show at once.
    { headers: { 'Cache-Control': 'private, no-cache' } },
  );
}

/** Where a tap is going while the answer travels: other products, or more of the same. */
function useGoing(showing: Showing): { to: Showing; more: boolean } | null {
  const { state, location } = useNavigation();
  if (state !== 'loading' || location.pathname !== '/explorar') return null;
  const to = showingOf(new URLSearchParams(location.search));
  return { to, more: to.categoria === showing.categoria && to.oferta === showing.oferta && to.pagina > showing.pagina };
}

export default function Inicio() {
  const { showing, found, failed, zona, nombre, foto, favs, ofertas, negocios, populares, frecuentes } = useLoaderData<typeof loader>();
  const going = useGoing(showing);
  const everything = !showing.categoria && !showing.oferta;
  const signedIn = nombre !== null;
  useEffect(() => {
    trackP02('home_viewed', { conSesion: signedIn, fallo: failed });
    if (failed) trackP02('home_content_load_failed', { seccion: 'productos' });
  }, []); // run once per visit

  const stores =
    everything && negocios.length > 0 ? (
      <Carousel title="Negocios" icon={<Store size={18} aria-hidden="true" />} more={{ to: '/tiendas?todas=1', label: 'Ver todos' }}>
        {negocios.map((s) => (
          <StoreCard key={s.slug} store={s} compact />
        ))}
      </Carousel>
    ) : null;

  return (
    <div className="wx">
      <HomeTop nombre={nombre} foto={foto} zona={zona} />
      <h1 className="wx-sr">Comprar en Wapsell</h1>
      {/* Step 3: Enter searches every store; the suggestions come while typing. */}
      <ExplorerSearch popular={populares} placeholder="Buscá productos, marcas o negocios" />
      <Picks
        showing={going?.to ?? showing}
        categorias={found.facetas.categorias}
        conOfertas={ofertas.length > 0 || showing.oferta}
        paraVos={favs.length > 0}
      />

      {everything ? <BuyAgain products={frecuentes} /> : null}
      {everything && offersApart(ofertas.length, found.total) ? (
        <Carousel title="Ofertas de hoy" icon={<Tag size={18} aria-hidden="true" />} more={{ to: showingHref({ oferta: true }), label: 'Ver todas' }}>
          {ofertas.map((p) => (
            <ProductCard key={`${p.tienda.slug}-${p.productoId}`} product={p} fav={{ on: favs.includes(p.productoId), signedIn }} />
          ))}
        </Carousel>
      ) : null}

      <section className="wx-section" aria-labelledby="wx-products">
        <div className="wx-section__head">
          <h2 id="wx-products">
            {showing.categoria ?? (showing.oferta ? 'Ofertas de hoy' : 'Productos')}
            {everything || failed ? null : <small>{found.total}</small>}
          </h2>
          {found.total > 0 ? (
            <Link
              to={searchHref(new URLSearchParams(), { categoria: showing.categoria, oferta: showing.oferta ? '1' : null })}
              className="wx-section__more"
              onClick={() => trackP02('search_filter_opened', { from: 'inicio' })}
            >
              <SlidersHorizontal size={14} aria-hidden="true" /> Filtrar
            </Link>
          ) : null}
        </div>
        {found.productos.length === 0 ? (
          <>
            <NothingToShow showing={showing} failed={failed} />
            {stores}
          </>
        ) : (
          <Showcase products={found.productos} favs={favs} signedIn={signedIn} busy={going !== null && !going.more}>
            {stores}
          </Showcase>
        )}
        <More showing={showing} shown={found.productos.length} total={found.total} loading={going?.more ?? false} />
      </section>

      <footer className="wx-foot">
        <Link to="/vender">¿Tenés un negocio? Vendé en Wapsell</Link>
      </footer>
    </div>
  );
}

/** «Ver más» adds products below without losing the place, and stays in the link. */
function More({ showing, shown, total, loading }: Readonly<{ showing: Showing; shown: number; total: number; loading: boolean }>) {
  if (shown >= total) return null;
  return (
    <div className="wx-loadmore">
      <p>
        Viste {shown} de {total} productos
      </p>
      {showing.pagina < MAX_PAGES ? (
        <Link to={showingHref({ ...showing, pagina: showing.pagina + 1 })} replace preventScrollReset className="wc-button wc-button--ghost" aria-disabled={loading || undefined}>
          {loading ? 'Cargando…' : 'Ver más productos'}
        </Link>
      ) : (
        <p>Para encontrar lo que falta, buscá por nombre o elegí una categoría.</p>
      )}
    </div>
  );
}
