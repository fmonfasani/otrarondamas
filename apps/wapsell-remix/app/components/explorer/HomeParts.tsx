import { useEffect, useRef } from 'react';
import { Link } from 'react-router';
import { ChevronDown, Heart, MapPin, Tag } from 'lucide-react';
import { AddButton } from '~/components/cart/AddButton';
import { formatMoney } from '~/utils/format';
import { fold, loginTo, type ExplorerFound, type ExplorerSearchResult } from '~/utils/explorer';
import { initials, showingHref, type Showing } from '~/utils/home';
import { productLink, type FrequentProduct } from '~/utils/purchases';
import { trackP02 } from '~/utils/tiendas';
import { ProductCard } from './ExplorerCards';

/** OR-B4-062 — the parts of Inicio, where the products of every store come first. */

/** The name, the zone and the account in one row, so the products start right below. */
export function HomeTop({ nombre, foto, zona }: Readonly<{ nombre: string | null; foto: string | null; zona: string | null }>) {
  return (
    <header className="wx-top wx-home-top">
      <Link to="/explorar" className="wx-brand" aria-label="Wapsell, inicio">
        wapsell<span>.</span>
      </Link>
      {/* I06: no GPS is asked here; the map asks only when the customer opens it. */}
      <Link
        to="/zona?volver=%2Fexplorar"
        className="wx-zone"
        aria-label={zona ? `Tu zona: ${zona}. Cambiarla` : undefined}
        onClick={() => trackP02('home_module_opened', { modulo: 'zona', origen: 'ubicacion' })}
      >
        <MapPin size={15} aria-hidden="true" />
        <span>{zona ? zona.split(',')[0] : 'Elegí tu zona'}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </Link>
      <span className="wx-top__actions">
        {nombre === null ? (
          <Link to={loginTo('/explorar')} className="wx-account">
            Ingresar
          </Link>
        ) : (
          <>
            <Link to="/favoritos" className="wx-account wx-account--icon" aria-label="Mis favoritos">
              <Heart size={17} aria-hidden="true" />
            </Link>
            {/* Mi perfil lives in Inicio (Owner, 2026-12-09): the bar keeps Chat instead. */}
            <Link to="/cuenta" className="wx-avatar" aria-label={`Mi perfil, ${nombre}`}>
              {foto ? <img src={`/cuenta/foto?v=${foto}`} alt="" /> : initials(nombre)}
            </Link>
          </>
        )}
      </span>
    </header>
  );
}

/** The row that chooses: all, only offers, or one category. The products below change on the same page. */
export function Picks({
  showing,
  categorias,
  conOfertas,
  paraVos,
}: Readonly<{ showing: Showing; categorias: ExplorerSearchResult['facetas']['categorias']; conOfertas: boolean; paraVos: boolean }>) {
  const row = useRef<HTMLElement>(null);
  // Coming back from a product, the chosen one may be far to the right.
  useEffect(() => {
    const chosen = row.current?.querySelector<HTMLElement>('[aria-current]');
    if (row.current && chosen) row.current.scrollLeft = chosen.offsetLeft - (row.current.clientWidth - chosen.offsetWidth) / 2;
  }, []);
  const chosen = fold(showing.categoria ?? '');
  const mark = (on: boolean) => (on ? { className: 'is-on', 'aria-current': 'true' as const } : {});
  return (
    <nav className="wx-chips" aria-label="Qué productos ver" ref={row}>
      <Link to={showingHref()} preventScrollReset {...mark(!chosen && !showing.oferta)}>
        Todo
      </Link>
      {conOfertas ? (
        <Link to={showingHref({ oferta: true })} preventScrollReset {...mark(showing.oferta)}>
          <Tag size={14} aria-hidden="true" /> Ofertas
        </Link>
      ) : null}
      {paraVos ? <Link to="/para-vos">Para vos</Link> : null}
      {categorias.map(({ nombre }) => (
        <Link
          key={nombre}
          to={showingHref({ categoria: nombre })}
          preventScrollReset
          onClick={() => trackP02('home_category_selected', { categoria: nombre })}
          {...mark(chosen === fold(nombre))}
        >
          {nombre}
        </Link>
      ))}
    </nav>
  );
}

/** I05 — what the customer buys again and again, at today's price: «+» puts it in the cart. */
export function BuyAgain({ products }: Readonly<{ products: FrequentProduct[] }>) {
  if (products.length === 0) return null;
  return (
    <section className="wx-section" aria-labelledby="wx-freq">
      <div className="wx-section__head">
        <h2 id="wx-freq">Comprás seguido</h2>
        <Link to="/compras" className="wx-section__more">
          Ver todas
        </Link>
      </div>
      <ul className="wx-rail wx-again">
        {products.map((f) => (
          <li key={`${f.tienda.slug}-${f.productoId}`}>
            <Link to={productLink(f)} onClick={() => trackP02('home_recent_purchase_selected', { tipo: 'frecuente', origen: 'inicio' })}>
              <b>{f.nombre}</b>
              <small>
                {f.precio === null ? null : `${formatMoney(f.precio)} · `}
                {f.tienda.nombre}
              </small>
            </Link>
            {f.precio === null ? null : <AddButton product={{ ...f, precio: f.precio }} />}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Products before the row of stores, which comes in among them so nobody has to choose one first. */
const BEFORE_STORES = 8;
/** The photos on the first screen of a phone. */
const ON_SCREEN = 4;

/** The products of every store; `children` is the row that goes in among them. */
export function Showcase({
  products,
  favs,
  signedIn,
  busy,
  children,
}: Readonly<{ products: ExplorerFound[]; favs: string[]; signedIn: boolean; busy: boolean; children?: React.ReactNode }>) {
  const card = (p: ExplorerFound, eager = false) => (
    <ProductCard key={`${p.tienda.slug}-${p.productoId}`} product={p} fav={{ on: favs.includes(p.productoId), signedIn }} eager={eager} />
  );
  return (
    <div className={`wx-results wx-showcase${busy ? ' is-busy' : ''}`} aria-busy={busy}>
      {products.slice(0, BEFORE_STORES).map((p, i) => card(p, i < ON_SCREEN))}
      {children ? <div className="wx-showcase__row">{children}</div> : null}
      {products.slice(BEFORE_STORES).map((p) => card(p))}
    </div>
  );
}

/** Nothing to show: says why and where to go from there. */
export function NothingToShow({ showing, failed }: Readonly<{ showing: Showing; failed: boolean }>) {
  if (failed) {
    return (
      <div className="wx-empty" role="alert">
        <p>No pudimos cargar los productos.</p>
        <Link to={showingHref(showing)} replace>
          Probar de nuevo
        </Link>
      </div>
    );
  }
  if (!showing.categoria && !showing.oferta) {
    return <p className="wx-empty">Pronto vas a encontrar acá los productos de los negocios de tu barrio.</p>;
  }
  return (
    <div className="wx-empty">
      <p>{showing.categoria ? `Ahora no hay productos en «${showing.categoria}».` : 'Hoy no hay ofertas.'}</p>
      <Link to={showingHref()}>Ver todos los productos</Link>
    </div>
  );
}
