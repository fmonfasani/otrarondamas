import { useEffect } from 'react';
import { data, Link, useLoaderData, useSearchParams, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { ChevronLeft } from 'lucide-react';
import { buyerApi, favoriteIds, getBuyer } from '~/services/buyer-session.server';
import { fetchExplorer } from '~/services/store.server';
import { EMPTY_EXPLORER, type FavoriteProduct } from '~/utils/explorer';
import { forYou } from '~/utils/home';
import { trackP02 } from '~/utils/tiendas';
import { ProductCard, StoreGrid } from '~/components/explorer/ExplorerCards';
import explorerStyles from '../styles/explorer.css?url';

export const links = () => [{ rel: 'stylesheet', href: explorerStyles }];
export const meta: MetaFunction = () => [{ title: 'Para vos · Wapsell' }];

const TABS = [
  ['', 'Recomendados'],
  ['productos', 'Productos'],
  ['tiendas', 'Tiendas'],
] as const;

/**
 * Inicio I02 «Para vos». It reorders what the explorer already shows using the customer's saved
 * favorites (the only preference Wapsell keeps today); with none it is general content and says so.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  const [explorer, favs, ids] = await Promise.all([
    fetchExplorer(buyer).catch(() => null),
    buyer ? buyerApi<{ favoritos: FavoriteProduct[] }>('/favoritos', { jwt: buyer.jwt }).catch(() => null) : Promise.resolve(null),
    favoriteIds(buyer),
  ]);
  const favoritos = favs?.ok ? favs.data.favoritos : [];
  return data(
    { mix: forYou(explorer ?? EMPTY_EXPLORER, favoritos), failed: !explorer, signedIn: Boolean(buyer), favs: ids },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export default function ParaVos() {
  const { mix, failed, signedIn, favs } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const ver = params.get('ver') ?? '';
  useEffect(() => {
    trackP02('home_module_opened', { modulo: 'para_vos', personal: mix.personal });
  }, []); // once per visit
  const showProducts = ver !== 'tiendas';
  const showStores = ver !== 'productos';

  return (
    <div className="wx">
      <header className="wx-page-top">
        <Link to="/explorar" aria-label="Volver a Inicio" className="wx-back">
          <ChevronLeft size={22} aria-hidden="true" />
        </Link>
        <h1>Para vos</h1>
      </header>
      <nav className="wx-tabs" aria-label="Qué ver">
        {TABS.map(([id, label]) => (
          <Link key={id} to={id ? `?ver=${id}` : '.'} replace preventScrollReset aria-current={ver === id ? 'page' : undefined}>
            {label}
          </Link>
        ))}
      </nav>
      <p className="wx-reason">
        {mix.reason}
        {!mix.personal ? (signedIn ? '. Guardá productos con ♡ y esta página se arma con lo tuyo.' : '. Ingresá y guardá productos para verla a tu medida.') : null}
      </p>
      {failed ? <p className="wx-empty">No pudimos cargar las recomendaciones. Probá en un ratito.</p> : null}

      {showProducts ? (
        <section className="wx-section" aria-labelledby="pv-prod">
          <h2 id="pv-prod">Productos</h2>
          {mix.products.length === 0 ? (
            <p className="wx-empty">Todavía no hay productos para mostrarte.</p>
          ) : (
            <div className="wx-grid wx-grid--products">
              {mix.products.map((p) => (
                <ProductCard key={`${p.tienda.slug}-${p.productoId}`} product={p} fav={{ on: favs.includes(p.productoId), signedIn }} />
              ))}
            </div>
          )}
        </section>
      ) : null}
      {showStores ? (
        <section className="wx-section" aria-labelledby="pv-stores">
          <h2 id="pv-stores">Comercios sugeridos</h2>
          {mix.stores.length === 0 ? <p className="wx-empty">Todavía no hay comercios para mostrarte.</p> : <StoreGrid stores={mix.stores} />}
        </section>
      ) : null}
    </div>
  );
}
