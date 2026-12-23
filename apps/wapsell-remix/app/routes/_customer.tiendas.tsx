import { useEffect, useMemo, useState } from 'react';
import { readZone, type Zone } from '~/utils/zone';
import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useLoaderData, useSearchParams } from 'react-router';
import { ArrowRight, LocateFixed, MapPin, Search, SlidersHorizontal, WifiOff } from 'lucide-react';
import { buyerApi, favoriteIds, getBuyer } from '~/services/buyer-session.server';
import { fetchExplorer } from '~/services/store.server';
import { EMPTY_EXPLORER, type FavoriteProduct } from '~/utils/explorer';
import type { LatLng } from '~/utils/map';
import { favouriteStores, nearStores, trackP02 } from '~/utils/tiendas';
import { storeMark } from '~/utils/store';
import { Carousel, ProductCard } from '~/components/explorer/ExplorerCards';
import { CategoryChips, CategoryGrid, SampleTag, SectionHeader, StoreRowCard, StoreTile } from '~/components/tiendas/TiendasParts';
import explorerStyles from '../styles/explorer.css?url';
import tiendasStyles from '../styles/tiendas.css?url';

export const links = () => [
  { rel: 'stylesheet', href: explorerStyles },
  { rel: 'stylesheet', href: tiendasStyles },
];
export const meta: MetaFunction = () => [{ title: 'Tiendas · Wapsell' }];

const FIRST = 6;

function locationLabel(located: boolean, locating: boolean) {
  if (located) return 'Cerca de tu ubicación';
  return locating ? 'Buscando dónde estás…' : 'Usar mi ubicación';
}

/**
 * P02-01 «Home de Tiendas» (inventario v2: P02-V05, with V10 categorías, V11 cercanas, V12 favoritas,
 * V13 frecuentes and V16 promocionales as sections). Real data from GET /explorar and the buyer's
 * favourites; rating, ETA and frequent stores are D06 samples, tagged «Muestra».
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  const [explorer, favs, favourites] = await Promise.all([
    fetchExplorer().catch(() => null),
    favoriteIds(buyer),
    buyer
      ? buyerApi<{ favoritos: FavoriteProduct[] }>('/favoritos', { jwt: buyer.jwt }).then((r) => (r.ok ? r.data.favoritos : []))
      : Promise.resolve([] as FavoriteProduct[]),
  ]);
  return data(
    {
      explorer: explorer ?? EMPTY_EXPLORER,
      failed: !explorer,
      buyer: buyer ? { nombre: buyer.nombre } : null,
      favs,
      favourites: favourites.map((f) => ({ tienda: { slug: f.tienda.slug } })),
    },
    { headers: { 'Cache-Control': 'private, max-age=30' } },
  );
}

/** «Cerca mío»: asks the browser only when tapped; the place stays in this page (never stored). */
function useNearMe() {
  const [gps, setMe] = useState<LatLng | null>(null);
  // I06: without GPS, the zone the customer chose by hand (saved on this phone) sorts the list.
  const [zone, setZone] = useState<Zone | null>(null);
  useEffect(() => setZone(readZone()), []);
  const me = gps ?? zone?.centro ?? null;
  const [state, setState] = useState<'idle' | 'locating' | 'denied' | 'unavailable'>('idle');
  const locate = () => {
    if (!('geolocation' in navigator)) return setState('unavailable');
    setState('locating');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setMe({ lat: p.coords.latitude, lng: p.coords.longitude });
        setState('idle');
      },
      () => setState('denied'),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
    );
  };
  return { me, zone: gps ? null : zone, state, locate };
}

export default function TiendasHome() {
  const { explorer, failed, buyer, favs, favourites } = useLoaderData<typeof loader>();
  const [params, setParams] = useSearchParams();
  const rubro = params.get('rubro');
  const all = params.get('todas') === '1';
  const { me, zone, state, locate } = useNearMe();

  useEffect(() => trackP02('stores_home_viewed', { stores: explorer.negocios.length, failed }), [explorer.negocios.length, failed]);

  const near = useMemo(
    () => nearStores(explorer.negocios.filter((s) => !rubro || s.rubro === rubro), me),
    [explorer.negocios, rubro, me],
  );
  const favStores = useMemo(() => favouriteStores(explorer.negocios, favourites), [explorer.negocios, favourites]);
  const offers = explorer.carruseles.ofertas;
  const bestOff = Math.max(0, ...offers.map((p) => p.descuentoPorcentaje ?? 0));
  const fav = (id: string) => ({ on: favs.includes(id), signedIn: Boolean(buyer) });
  const set = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true, preventScrollReset: true });
  };

  return (
    <div className="wx wt">
      <header className="wt-top">
        <Link to="/explorar" className="wt-brand" aria-label="Wapsell, inicio">
          wapsell<span>.</span>
        </Link>
        {/* D07: Mi perfil is not in the bar; it opens from the header. */}
        <Link to={buyer ? '/cuenta' : '/es/auth/login?redirectTo=%2Ftiendas'} className="wt-avatar" aria-label={buyer ? 'Mi perfil' : 'Ingresar'}>
          {buyer ? storeMark(buyer.nombre) : 'Ingresar'}
        </Link>
      </header>

      <div className="wt-intro">
        <p className="wt-eyebrow">TIENDAS</p>
        <h1>Tiendas</h1>
        <p>Descubrí comercios, productos y ofertas de tu zona.</p>
        <div className="wt-where">
          <button type="button" className="wt-location" onClick={locate} disabled={state === 'locating'}>
            {me ? <MapPin size={16} aria-hidden="true" /> : <LocateFixed size={16} aria-hidden="true" />}
            {zone ? `Cerca de ${zone.nombre}` : locationLabel(Boolean(me), state === 'locating')}
          </button>
          <Link to="/zona?volver=%2Ftiendas" className="wt-hint wt-zonelink">
            {zone ? 'Cambiar zona' : 'Elegir zona sin GPS'}
          </Link>
        </div>
        {state === 'denied' || state === 'unavailable' ? (
          <p className="wt-hint" role="status">
            No pudimos saber dónde estás. Podés seguir sin ubicación o revisar el permiso del navegador.
          </p>
        ) : null}
      </div>

      <div className="wt-searchrow">
        <Form method="get" action="/buscar" role="search" className="wt-search" onSubmit={() => trackP02('search_submitted', { from: 'tiendas' })}>
          <Search size={18} aria-hidden="true" />
          <input type="search" name="q" placeholder="Buscar tiendas, productos, ofertas…" aria-label="Buscar tiendas, productos u ofertas" onFocus={() => trackP02('search_started', { from: 'tiendas' })} />
        </Form>
        <Link to="/buscar" className="wt-filterbtn" aria-label="Filtros" onClick={() => trackP02('search_filter_opened', { from: 'tiendas' })}>
          <SlidersHorizontal size={20} aria-hidden="true" />
        </Link>
      </div>

      {explorer.rubros.length > 0 ? <CategoryChips rubros={explorer.rubros} active={rubro} onChoose={(r) => set('rubro', r)} /> : null}

      {offers.length > 0 ? (
        <Link to="/ofertas" className="wt-banner">
          <span>
            <b>Ofertas de la semana</b>
            {bestOff > 0 ? <small>Hasta {Math.round(bestOff)}% OFF</small> : <small>{offers.length} productos en oferta</small>}
          </span>
          <ArrowRight size={22} aria-hidden="true" />
        </Link>
      ) : null}

      <section className="wt-section" aria-labelledby="wt-cercanas">
        <SectionHeader id="wt-cercanas" title={me ? 'Tiendas cercanas' : rubro ?? 'Tiendas'} />
        <NearList failed={failed} stores={all ? near : near.slice(0, FIRST)} total={near.length} rubro={rubro} onClear={() => set('rubro', null)} />
        {!all && near.length > FIRST ? (
          <button type="button" className="wt-showall" onClick={() => set('todas', '1')}>
            Ver las {near.length} tiendas
          </button>
        ) : null}
      </section>

      {explorer.rubros.length > 1 && !rubro ? (
        <section className="wt-section" aria-labelledby="wt-categorias">
          <SectionHeader id="wt-categorias" title="Explorá por categorías" />
          <CategoryGrid stores={explorer.negocios} rubros={explorer.rubros} />
        </section>
      ) : null}

      {offers.length > 0 ? (
        <Carousel title="Ofertas destacadas">
          {offers.map((p) => (
            <ProductCard key={`${p.tienda.slug}-${p.productoId}`} product={p} fav={fav(p.productoId)} />
          ))}
        </Carousel>
      ) : null}

      {favStores.length > 0 ? (
        <section className="wt-section" aria-labelledby="wt-favoritas">
          <SectionHeader id="wt-favoritas" title="Tiendas favoritas" to="/favoritos" more="Mis favoritos" />
          <div className="wx-rail">
            {favStores.map((s) => (
              <StoreTile key={s.slug} store={s} />
            ))}
          </div>
        </section>
      ) : null}

      {explorer.carruseles.masPedidos.length > 0 ? (
        <section className="wt-section" aria-labelledby="wt-frecuentes">
          <SectionHeader id="wt-frecuentes" title="Frecuentes" />
          <p className="wt-note">
            <SampleTag /> Cuando compres seguido en una tienda va a aparecer acá. Mientras, las más pedidas de Wapsell.
          </p>
          <div className="wx-rail">
            {explorer.carruseles.masPedidos.map((s) => (
              <StoreTile key={s.slug} store={s} />
            ))}
          </div>
        </section>
      ) : null}

      {explorer.carruseles.nuevos.length > 0 ? (
        <section className="wt-section" aria-labelledby="wt-nuevas">
          <SectionHeader id="wt-nuevas" title="Nuevas en Wapsell" />
          <div className="wt-list">
            {explorer.carruseles.nuevos.slice(0, 3).map((s) => (
              <StoreRowCard key={s.slug} store={s} km={null} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function NearList({
  failed,
  stores,
  total,
  rubro,
  onClear,
}: Readonly<{ failed: boolean; stores: ReturnType<typeof nearStores>; total: number; rubro: string | null; onClear: () => void }>) {
  if (failed) {
    return (
      <div className="wc-empty" role="alert">
        <WifiOff size={32} aria-hidden="true" />
        <h2>Sin conexión</h2>
        <p>No pudimos cargar las tiendas. Revisá tu internet y volvé a intentar.</p>
        <a href="/tiendas" className="wc-button wc-button--ghost">Reintentar</a>
      </div>
    );
  }
  if (total === 0) {
    return (
      <div className="wc-empty">
        <Search size={32} aria-hidden="true" />
        <h2>No encontramos tiendas</h2>
        <p>{rubro ? `Todavía no hay tiendas de ${rubro}.` : 'Pronto vas a encontrar acá los negocios de tu zona.'}</p>
        {rubro ? (
          <button type="button" className="wc-button wc-button--ghost" onClick={onClear}>
            Ver todos los rubros
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <div className="wt-list">
      {stores.map((s) => (
        <StoreRowCard key={s.slug} store={s} km={s.km} />
      ))}
    </div>
  );
}
