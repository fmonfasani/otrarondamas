import { useMemo } from 'react';
import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { useLoaderData, useSearchParams } from 'react-router';
import { Tag } from 'lucide-react';
import { favoriteIds, getBuyer } from '~/services/buyer-session.server';
import { fetchExplorer } from '~/services/store.server';
import { EMPTY_EXPLORER, type ExplorerProduct, type ExplorerStore } from '~/utils/explorer';
import { ProductCard, StoreGrid } from '~/components/explorer/ExplorerCards';
import explorerStyles from '../styles/explorer.css?url';

export const links = () => [{ rel: 'stylesheet', href: explorerStyles }];
export const meta: MetaFunction = () => [{ title: 'Ofertas · Wapsell' }];

/**
 * App Cliente, P06 «Ofertas» (Owner, 2026-12-09: a root destination). Today's offers of every store,
 * as GET /explorar already prices them (offer in force, the store's own rules: OR-B4-046/051), and
 * the stores that have offers. Nothing is discounted here: the price shown is the one the store charges.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  const [explorer, favs] = await Promise.all([fetchExplorer().catch(() => null), favoriteIds(buyer)]);
  return data(
    { explorer: explorer ?? EMPTY_EXPLORER, failed: !explorer, signedIn: Boolean(buyer), favs },
    { headers: { 'Cache-Control': 'private, max-age=30' } },
  );
}

function OfertasBody({
  failed,
  products,
  stores,
  fav,
}: Readonly<{
  failed: boolean;
  products: ExplorerProduct[];
  stores: ExplorerStore[];
  fav: (id: string) => { on: boolean; signedIn: boolean };
}>) {
  if (failed) return <p className="wx-empty" role="alert">No pudimos cargar las ofertas. Probá de nuevo en unos minutos.</p>;
  if (products.length === 0 && stores.length === 0) {
    return <p className="wx-empty">Hoy no hay ofertas. Volvé pronto: los negocios publican las suyas todos los días.</p>;
  }
  return (
    <>
      {products.length > 0 ? (
        <div className="wc-offers">
          {products.map((p) => (
            <ProductCard key={`${p.tienda.slug}-${p.productoId}`} product={p} fav={fav(p.productoId)} />
          ))}
        </div>
      ) : null}
      {stores.length > 0 ? (
        <section className="wx-section" aria-labelledby="wc-offer-stores">
          <h2 id="wc-offer-stores">Tiendas con ofertas · {stores.length}</h2>
          <StoreGrid stores={stores} />
        </section>
      ) : null}
    </>
  );
}

export default function Ofertas() {
  const { explorer, failed, signedIn, favs } = useLoaderData<typeof loader>();
  const [params, setParams] = useSearchParams();
  const tienda = params.get('tienda');
  const all = explorer.carruseles.ofertas;
  const offerStores = useMemo(() => explorer.negocios.filter((s) => s.ofertas > 0), [explorer.negocios]);
  const shopsInList = useMemo(
    () => [...new Map(all.map((p) => [p.tienda.slug, p.tienda.nombre])).entries()],
    [all],
  );
  const products = tienda ? all.filter((p) => p.tienda.slug === tienda) : all;
  const fav = (id: string) => ({ on: favs.includes(id), signedIn });
  const choose = (slug: string | null) => {
    const next = new URLSearchParams(params);
    if (slug) next.set('tienda', slug);
    else next.delete('tienda');
    setParams(next, { replace: true, preventScrollReset: true });
  };

  return (
    <div className="wx">
      <div className="wc-page wc-page--head">
        <h1 className="wc-page__title">
          <Tag size={24} aria-hidden="true" className="wc-title-icon" /> Ofertas
        </h1>
        <p className="wc-page__lead">Las ofertas de hoy de los negocios de Wapsell, con el precio que cobra cada tienda.</p>
      </div>
      {shopsInList.length > 1 ? (
        <nav className="wx-chips" aria-label="Ofertas por tienda">
          <button type="button" className={tienda ? '' : 'is-on'} onClick={() => choose(null)} aria-pressed={!tienda}>
            Todas
          </button>
          {shopsInList.map(([slug, nombre]) => (
            <button key={slug} type="button" className={tienda === slug ? 'is-on' : ''} onClick={() => choose(tienda === slug ? null : slug)} aria-pressed={tienda === slug}>
              {nombre}
            </button>
          ))}
        </nav>
      ) : null}
      <OfertasBody failed={failed} products={products} stores={tienda ? [] : offerStores} fav={fav} />
    </div>
  );
}
