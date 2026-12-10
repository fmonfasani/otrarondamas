import { useEffect, useMemo, useState } from 'react';
import { readZone, type Zone } from '~/utils/zone';
import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData, useSearchParams } from 'react-router';
import { ChevronRight, Croissant, Flame, Heart, MapPin, MoreHorizontal, Pill, Plus, Beef, Apple, ShoppingCart, Store, Tag, UtensilsCrossed, Candy } from 'lucide-react';
import { firstName, initials, offersBanner, rubroIcon, suggestedStores, type RubroIcon } from '~/utils/home';
import { trackP02 } from '~/utils/tiendas';
import { buyerApi, favoriteIds, getBuyer } from '~/services/buyer-session.server';
import { productLink, type Purchases } from '~/utils/purchases';
import { fetchExplorer } from '~/services/store.server';
import { EMPTY_EXPLORER, filterStores } from '~/utils/explorer';
import { ExplorerSearch } from '~/components/explorer/ExplorerSearch';
import { Carousel, ProductCard, StoreCard, StoreGrid } from '~/components/explorer/ExplorerCards';
import explorerStyles from '../styles/explorer.css?url';

export const links = () => [{ rel: 'stylesheet', href: explorerStyles }];

export const meta: MetaFunction = () => [
  { title: 'Explorar · Wapsell' },
  { name: 'description', content: 'Los negocios de tu barrio en Wapsell: tiendas, ofertas del día y chat con cada negocio.' },
];

/**
 * Marketplace, step 2 (Owner, 2026-11-26) — «Explorar», the customer app's home, PedidosYa-like:
 * Wapsell on top, a search box, rubros, carousels (today's offers, most ordered, best sellers,
 * new on Wapsell) and every store. Public: anyone looks; buying and chatting ask for an account.
 * Step 3: the search box searches every store (/buscar) and suggests while typing.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  const [explorer, favs, compras] = await Promise.all([
    fetchExplorer().catch(() => null),
    favoriteIds(buyer),
    buyer ? buyerApi<Purchases>('/compras', { jwt: buyer.jwt }).catch(() => null) : Promise.resolve(null),
  ]);
  // I05: a failure here only hides the block; the rest of Inicio keeps working.
  const frecuentes = compras?.ok ? compras.data.frecuentes.filter((f) => f.disponible).slice(0, 3) : [];
  return data(
    { explorer: explorer ?? EMPTY_EXPLORER, failed: !explorer, buyer: buyer ? { nombre: buyer.nombre } : null, favs, frecuentes },
    { headers: { 'Cache-Control': 'private, max-age=30' } },
  );
}

const RUBRO_ICONS: Record<RubroIcon, React.ReactNode> = {
  super: <ShoppingCart size={22} aria-hidden="true" />,
  resto: <UtensilsCrossed size={22} aria-hidden="true" />,
  panaderia: <Croissant size={22} aria-hidden="true" />,
  farmacia: <Pill size={22} aria-hidden="true" />,
  kiosco: <Candy size={22} aria-hidden="true" />,
  carne: <Beef size={22} aria-hidden="true" />,
  verdura: <Apple size={22} aria-hidden="true" />,
  tienda: <Store size={22} aria-hidden="true" />,
};

export default function Explorar() {
  const { explorer, failed, buyer, favs, frecuentes } = useLoaderData<typeof loader>();
  const fav = (productoId: string) => ({ on: favs.includes(productoId), signedIn: Boolean(buyer) });
  const trends = explorer.tendencias ?? { terminos: [], productos: [] };
  const [params] = useSearchParams();
  const rubro = params.get('rubro');
  const searching = Boolean(rubro);
  const stores = useMemo(() => filterStores(explorer.negocios, { rubro }), [explorer.negocios, rubro]);
  const name = firstName(buyer?.nombre);
  const [zone, setZone] = useState<Zone | null>(null);
  useEffect(() => setZone(readZone()), []);
  const banner = offersBanner(explorer.carruseles.ofertas);
  const suggested = suggestedStores(explorer.carruseles.masPedidos, explorer.negocios);
  useEffect(() => {
    trackP02('home_viewed', { conSesion: Boolean(buyer), fallo: failed });
    if (failed) trackP02('home_content_load_failed', { seccion: 'explorer' });
  }, []); // run once per visit

  return (
    <div className="wx">
      <header className="wx-top wx-home-top">
        <Link to="/explorar" className="wx-brand" aria-label="Wapsell, inicio">
          wapsell<span>.</span>
        </Link>
        <span className="wx-top__actions">
          {buyer ? (
            <Link to="/favoritos" className="wx-account wx-account--icon" aria-label="Mis favoritos">
              <Heart size={17} aria-hidden="true" />
            </Link>
          ) : null}
          {/* Mi perfil lives in Inicio (Owner, 2026-12-09): the bar keeps Chat instead. */}
          {buyer ? (
            <Link to="/cuenta" className="wx-avatar" aria-label={`Mi perfil, ${buyer.nombre}`}>
              {initials(buyer.nombre)}
            </Link>
          ) : (
            <Link to="/es/auth/login?redirectTo=%2Fexplorar" className="wx-account">
              Ingresar
            </Link>
          )}
        </span>
      </header>

      <div className="wx-hello">
        <h1>{name ? `¡Hola, ${name}!` : '¡Hola!'}</h1>
        <p>¿Qué necesitás hoy?</p>
      </div>

      {/* I06: no GPS is asked here; the map asks only when the customer opens it. */}
      <Link to="/zona?volver=%2Fexplorar" className="wx-where" onClick={() => trackP02('home_module_opened', { modulo: 'zona', origen: 'ubicacion' })}>
        <MapPin size={17} aria-hidden="true" />
        <span>{zone ? zone.nombre : 'Elegí tu zona'}</span>
        <small>{zone ? 'Cambiar' : 'Sin GPS'}</small>
        <ChevronRight size={16} aria-hidden="true" />
      </Link>

      {/* Step 3: Enter searches every store; the suggestions come while typing. */}
      <ExplorerSearch popular={trends.terminos} />

      {trends.terminos.length > 0 ? (
        <nav className="wx-trends" aria-label="Lo que más se busca">
          <span>Lo que más se busca</span>
          {trends.terminos.map((t) => (
            <Link key={t} to={`/buscar?q=${encodeURIComponent(t)}`}>
              {t}
            </Link>
          ))}
        </nav>
      ) : null}

      {explorer.rubros.length > 0 ? (
        <nav className="wx-cats" aria-label="Rubros">
          {explorer.rubros.slice(0, 4).map((r) => (
            <Link
              key={r}
              to={`/tiendas?rubro=${encodeURIComponent(r)}`}
              onClick={() => trackP02('home_category_selected', { rubro: r })}
              aria-current={rubro === r ? 'true' : undefined}
            >
              <span className="wx-cats__icon">{RUBRO_ICONS[rubroIcon(r)]}</span>
              <span className="wx-cats__label">{r}</span>
            </Link>
          ))}
          <Link to="/tiendas" onClick={() => trackP02('home_module_opened', { modulo: 'tiendas', origen: 'rubros' })}>
            <span className="wx-cats__icon">
              <MoreHorizontal size={22} aria-hidden="true" />
            </span>
            Más
          </Link>
        </nav>
      ) : null}

      {failed ? <p className="wx-empty">No pudimos cargar los negocios. Probá en un ratito.</p> : null}

      {searching ? (
        <>
          <section className="wx-section" aria-labelledby="wx-found">
            <h2 id="wx-found">{rubro ?? 'Negocios'} · {stores.length}</h2>
            {stores.length === 0 ? <p className="wx-empty">No encontramos negocios con esa búsqueda.</p> : <StoreGrid stores={stores} />}
          </section>
          {rubro ? (
            <p className="wx-more">
              <Link to={`/buscar?rubro=${encodeURIComponent(rubro)}`}>Ver todos los productos de {rubro}</Link>
            </p>
          ) : null}
        </>
      ) : (
        <>
          {banner ? (
            <Link to="/ofertas" className="wx-banner" onClick={() => trackP02('home_banner_clicked', { destino: 'ofertas' })}>
              <strong>{banner.title}</strong>
              <span>{banner.detail}</span>
              <em>Ver ofertas</em>
            </Link>
          ) : null}
          {frecuentes.length > 0 ? (
            <section className="wx-section" aria-labelledby="wx-freq">
              <div className="wx-section__head">
                <h2 id="wx-freq">Comprás seguido</h2>
                <Link to="/compras" className="wx-section__more">
                  Ver todas
                </Link>
              </div>
              <ul className="wx-list">
                {frecuentes.map((f) => (
                  <li key={`${f.tienda.slug}-${f.productoId}`}>
                    <div className="wx-list__text">
                      <strong>{f.nombre}</strong>
                      <small>{f.tienda.nombre}</small>
                    </div>
                    <Link
                      to={productLink(f)}
                      className="wx-list__add"
                      aria-label={`Volver a comprar ${f.nombre} en ${f.tienda.nombre}`}
                      onClick={() => trackP02('home_recent_purchase_selected', { tipo: 'frecuente', origen: 'inicio' })}
                    >
                      <Plus size={18} aria-hidden="true" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {suggested.length > 0 ? (
            <Carousel title="Tiendas para vos" icon={<Store size={18} aria-hidden="true" />} more={{ to: '/tiendas?todas=1', label: 'Ver todas' }}>
              {suggested.map((s) => (
                <StoreCard key={s.slug} store={s} compact />
              ))}
            </Carousel>
          ) : null}
          {explorer.carruseles.ofertas.length > 0 ? (
            <Carousel title="Ofertas destacadas" icon={<Tag size={18} aria-hidden="true" />} more={{ to: '/ofertas', label: 'Ver todas' }}>
              {explorer.carruseles.ofertas.map((p) => (
                <ProductCard key={`${p.tienda.slug}-${p.productoId}`} product={p} fav={fav(p.productoId)} />
              ))}
            </Carousel>
          ) : null}
          {explorer.carruseles.masVendidos.length > 0 ? (
            <Carousel title="Lo que más se lleva" more={{ to: '/para-vos', label: 'Para vos' }}>
              {explorer.carruseles.masVendidos.map((p) => (
                <ProductCard key={`${p.tienda.slug}-${p.productoId}`} product={p} fav={fav(p.productoId)} />
              ))}
            </Carousel>
          ) : null}
          {trends.productos.length > 0 ? (
            <Carousel title="Lo más buscado" icon={<Flame size={18} aria-hidden="true" />}>
              {trends.productos.map((p) => (
                <ProductCard key={`${p.tienda.slug}-${p.productoId}`} product={p} fav={fav(p.productoId)} />
              ))}
            </Carousel>
          ) : null}
          {explorer.carruseles.nuevos.length > 0 ? (
            <Carousel title="Nuevos en Wapsell" more={{ to: '/tiendas?todas=1', label: 'Ver todas' }}>
              {explorer.carruseles.nuevos.map((s) => (
                <StoreCard key={s.slug} store={s} compact />
              ))}
            </Carousel>
          ) : null}
          {explorer.negocios.length === 0 && !failed ? (
            <p className="wx-empty">Pronto vas a encontrar acá los negocios de tu barrio.</p>
          ) : (
            <p className="wx-more">
              <Link to="/tiendas?todas=1" onClick={() => trackP02('home_module_opened', { modulo: 'tiendas', origen: 'todas' })}>
                {explorer.negocios.length === 1 ? 'Ver el negocio de Wapsell' : `Ver los ${explorer.negocios.length} negocios de Wapsell`}
              </Link>
            </p>
          )}
        </>
      )}

      <footer className="wx-foot">
        <Link to="/vender">¿Tenés un negocio? Vendé en Wapsell</Link>
      </footer>
    </div>
  );
}
