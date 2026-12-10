import { useMemo } from 'react';
import { data, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useSearchParams } from 'react-router';
import { Map as MapIcon, Search } from 'lucide-react';
import { fetchExplorer } from '~/services/store.server';
import { EMPTY_EXPLORER, filterStores, type ExplorerStore } from '~/utils/explorer';
import { StoreGrid } from '~/components/explorer/ExplorerCards';
import explorerStyles from '../styles/explorer.css?url';

export const links = () => [{ rel: 'stylesheet', href: explorerStyles }];
export const meta: MetaFunction = () => [{ title: 'Tiendas · Wapsell' }];

/**
 * App Cliente, P02 «Tiendas» (maqueta P01_Inicio, 4.º destino): every store on Wapsell's explorer,
 * searchable by name and filtered by rubro, with the map one tap away. Public, same data as Explorar.
 */
export async function loader() {
  const explorer = await fetchExplorer().catch(() => null);
  return data(
    { explorer: explorer ?? EMPTY_EXPLORER, failed: !explorer },
    { headers: { 'Cache-Control': 'private, max-age=30' } },
  );
}

function TiendasList({ failed, stores }: Readonly<{ failed: boolean; stores: ExplorerStore[] }>) {
  if (failed) return <p className="wx-empty" role="alert">No pudimos cargar las tiendas. Probá de nuevo en unos minutos.</p>;
  if (stores.length === 0) return <p className="wx-empty">No encontramos tiendas con esa búsqueda.</p>;
  return <StoreGrid stores={stores} />;
}

export default function Tiendas() {
  const { explorer, failed } = useLoaderData<typeof loader>();
  const [params, setParams] = useSearchParams();
  const rubro = params.get('rubro');
  const q = params.get('q') ?? '';
  const stores = useMemo(() => filterStores(explorer.negocios, { rubro, q }), [explorer.negocios, rubro, q]);
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true, preventScrollReset: true });
  };

  return (
    <div className="wx">
      <div className="wc-page wc-page--head">
        <h1 className="wc-page__title">Tiendas</h1>
        <p className="wc-page__lead">Los negocios de Wapsell. Entrá a uno para ver su catálogo y escribirle.</p>
      </div>
      <form role="search" className="wx-search wc-search" onSubmit={(e) => e.preventDefault()}>
        <Search size={18} aria-hidden="true" />
        <input
          type="search"
          value={q}
          onChange={(e) => set('q', e.target.value || null)}
          placeholder="Buscar tiendas"
          aria-label="Buscar tiendas"
        />
      </form>
      {explorer.rubros.length > 0 ? (
        <nav className="wx-chips" aria-label="Rubros">
          <button type="button" className={rubro ? '' : 'is-on'} onClick={() => set('rubro', null)} aria-pressed={!rubro}>
            Todos
          </button>
          {explorer.rubros.map((r) => (
            <button key={r} type="button" className={rubro === r ? 'is-on' : ''} onClick={() => set('rubro', rubro === r ? null : r)} aria-pressed={rubro === r}>
              {r}
            </button>
          ))}
        </nav>
      ) : null}
      <section className="wx-section" aria-labelledby="wc-tiendas">
        <h2 id="wc-tiendas">
          {rubro ?? 'Todas'} · {stores.length}
          <Link to="/mapa" className="wc-maplink">
            <MapIcon size={16} aria-hidden="true" /> Ver en el mapa
          </Link>
        </h2>
        <TiendasList failed={failed} stores={stores} />
      </section>
    </div>
  );
}
