import { Link } from 'react-router';
import {
  Apple,
  Beef,
  Bike,
  ChevronRight,
  Coffee,
  Croissant,
  LayoutGrid,
  Pill,
  PawPrint,
  ShoppingBag,
  ShoppingBasket,
  ShoppingCart,
  Star,
  Store,
  UtensilsCrossed,
  Wine,
} from 'lucide-react';
import { OpenNow } from '~/components/explorer/ExplorerCards';
import { fold, storeCover, storeLine, type ExplorerStore } from '~/utils/explorer';
import { distanceLabel } from '~/utils/map';
import { ratingsHeadline } from '~/utils/ratings';
import { storeMark } from '~/utils/store';

/** P02 components (Wapsell_Cliente_02 v2 · Componentes_por_contexto), on the Design System tokens. */

/** Section Header: title and, when there is more to see, «Ver todas». */
export function SectionHeader({ id, title, to, more = 'Ver todas' }: Readonly<{ id: string; title: string; to?: string; more?: string }>) {
  return (
    <div className="wt-section__head">
      <h2 id={id}>{title}</h2>
      {to ? (
        <Link to={to} className="wt-more">
          {more} <ChevronRight size={15} aria-hidden="true" />
        </Link>
      ) : null}
    </div>
  );
}

const RUBRO_ICONS: ReadonlyArray<readonly [string, typeof Store]> = [
  ['super', ShoppingCart],
  ['mercad', ShoppingBasket],
  ['almac', ShoppingBag],
  ['kiosc', Store],
  ['bebid', Wine],
  ['panad', Croissant],
  ['confit', Croissant],
  ['caf', Coffee],
  ['restau', UtensilsCrossed],
  ['comid', UtensilsCrossed],
  ['carnic', Beef],
  ['verdul', Apple],
  ['farmac', Pill],
  ['mascot', PawPrint],
];

/** The icon of a rubro (by its name), a shop when none fits. */
export function rubroIcon(rubro: string): typeof Store {
  const name = fold(rubro);
  return RUBRO_ICONS.find(([key]) => name.includes(key))?.[1] ?? Store;
}

/** Category Chips: «Todas» plus every rubro; selection lives in the URL (?rubro=). */
export function CategoryChips({
  rubros,
  active,
  onChoose,
}: Readonly<{ rubros: string[]; active: string | null; onChoose: (rubro: string | null) => void }>) {
  return (
    <nav className="wt-cats" aria-label="Rubros">
      <button type="button" className={active ? 'wt-cat' : 'wt-cat is-on'} aria-pressed={!active} onClick={() => onChoose(null)}>
        <LayoutGrid size={22} aria-hidden="true" />
        <span>Todas</span>
      </button>
      {rubros.map((r) => {
        const Icon = rubroIcon(r);
        return (
          <button key={r} type="button" className={active === r ? 'wt-cat is-on' : 'wt-cat'} aria-pressed={active === r} onClick={() => onChoose(active === r ? null : r)}>
            <Icon size={22} aria-hidden="true" />
            <span>{r}</span>
          </button>
        );
      })}
    </nav>
  );
}

/** Category Grid (P02-V10): rubros as tiles, with how many stores each has (real count). */
export function CategoryGrid({ stores, rubros }: Readonly<{ stores: ExplorerStore[]; rubros: string[] }>) {
  return (
    <ul className="wt-grid">
      {rubros.map((r) => {
        const Icon = rubroIcon(r);
        const count = stores.filter((s) => s.rubro === r).length;
        return (
          <li key={r}>
            <Link to={`/tiendas?rubro=${encodeURIComponent(r)}#wt-cercanas`} className="wt-tile">
              <Icon size={26} aria-hidden="true" />
              <b>{r}</b>
              <small>{count === 1 ? '1 tienda' : `${count} tiendas`}</small>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** How a store delivers, as it set it. */
function DeliveryModes({ envio, retiro }: Readonly<{ envio: boolean; retiro: boolean }>) {
  return (
    <span className="wt-card__line">
      {envio ? (
        <span className="wt-mode">
          <Bike size={13} aria-hidden="true" /> Envío a domicilio
        </span>
      ) : null}
      {retiro ? (
        <span className="wt-mode">
          <ShoppingBag size={13} aria-hidden="true" /> Retiro
        </span>
      ) : null}
    </span>
  );
}

/**
 * Store Card (P02, horizontal): its name, rubro, city, open/closed, distance, offers, stars and how
 * it delivers. OR-B4-064: all real, and what the store does not have is not on the card.
 */
export function StoreRowCard({ store, km }: Readonly<{ store: ExplorerStore; km: number | null }>) {
  const cover = storeCover(store);
  const stars = store.valoracion ? ratingsHeadline({ promedio: store.valoracion.promedio, cantidad: store.valoracion.opiniones }) : null;
  return (
    <Link to={`/tienda/${store.slug}`} className="wt-card">
      <span className="wt-card__media">
        {cover ? <img src={cover} alt="" loading="lazy" /> : <span className="wx-store__mark">{storeMark(store.nombre)}</span>}
      </span>
      <span className="wt-card__body">
        <b className="wt-card__name">{store.nombre}</b>
        {stars ? (
          <span className="wt-card__line">
            <span className="wt-rating">
              <Star size={13} aria-hidden="true" /> {stars}
            </span>
          </span>
        ) : null}
        <span className="wt-card__line">
          {km === null ? <span>{storeLine(store)}</span> : <span>{distanceLabel(km)}</span>}
          <OpenNow open={store.abiertoAhora} />
          {store.ofertas > 0 ? <span className="wt-offers">{store.ofertas === 1 ? '1 oferta' : `${store.ofertas} ofertas`}</span> : null}
        </span>
        {store.entrega ? <DeliveryModes {...store.entrega} /> : null}
      </span>
    </Link>
  );
}

/** Compact store tile for rails (favourites, most ordered). */
export function StoreTile({ store }: Readonly<{ store: ExplorerStore }>) {
  const cover = storeCover(store);
  return (
    <Link to={`/tienda/${store.slug}`} className="wt-tilecard">
      <span className="wt-tilecard__logo">
        {cover ? <img src={cover} alt="" loading="lazy" /> : <span>{storeMark(store.nombre)}</span>}
      </span>
      <b>{store.nombre}</b>
    </Link>
  );
}
