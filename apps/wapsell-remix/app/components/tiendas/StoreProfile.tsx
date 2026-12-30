import { useEffect } from 'react';
import { Link } from 'react-router';
import { Bike, Clock, CreditCard, MapPin, MessageCircle, Phone, Star, Store as StoreIcon } from 'lucide-react';
import { BlockLink } from '~/components/customer/Blocks';
import { ReportLink } from '~/components/customer/ReportLink';
import { StoreHeader } from '~/components/store/StoreHeader';
import type { Brand } from '~/utils/marca';
import { trackP02 } from '~/utils/tiendas';
import { ratingsHeadline, starsText, type StoreRatings } from '~/utils/ratings';

export const PROFILE_TABS = [
  ['catalogo', 'Catálogo'],
  ['ofertas', 'Ofertas'],
  ['info', 'Info'],
  ['opiniones', 'Opiniones'],
] as const;
export type ProfileTab = (typeof PROFILE_TABS)[number][0];

/** The open tab: «Ofertas» is the catalog with the offer filter; Info and Opiniones travel as ?seccion=. */
export function profileTabOf(url: URL): ProfileTab {
  const seccion = url.searchParams.get('seccion');
  if (seccion === 'info' || seccion === 'opiniones') return seccion;
  return url.searchParams.get('oferta') === '1' ? 'ofertas' : 'catalogo';
}

export function profileTabHref(base: string, tab: ProfileTab): string {
  if (tab === 'ofertas') return `${base}?oferta=1`;
  if (tab === 'info' || tab === 'opiniones') return `${base}?seccion=${tab}`;
  return base;
}

type ProfileStore = {
  nombre: string;
  slug: string;
  /** OR-B4-074: paused for its plan; the customer never learns why. */
  pausada?: boolean;
  pagosOnline?: boolean;
  /** D-PAY-22: the store takes transfers to its account. */
  transferencia?: boolean;
  contacto?: { telefono: string; direccion: string; horario: string; descripcion: string };
  entrega?: { envio: boolean; retiro: boolean };
};

const deliveryText = (e: { envio: boolean; retiro: boolean }) =>
  [e.envio ? 'Envío a domicilio' : null, e.retiro ? 'Retiro en el local' : null].filter(Boolean).join(' · ') || 'Coordiná la entrega por chat';

/** P02-05 Perfil de tienda — the store's card on top and its tabs (Excel v2 P02-V14 / P03-V01). */
export function StoreProfileHeader({ store, tab, ratings = null }: Readonly<{ store: ProfileStore; tab: ProfileTab; ratings?: StoreRatings | null }>) {
  // P04-V05: the stars of its delivered orders; without any, the header says nothing about them.
  const stars = ratings ? ratingsHeadline(ratings) : null;
  const base = `/tienda/${store.slug}`;
  const entrega = store.entrega ?? { envio: false, retiro: true };
  useEffect(() => trackP02('store_profile_viewed', { tienda: store.slug, tab }), [store.slug, tab]);

  return (
    <section className="wt-profile" aria-labelledby="wt-profile-name">
      <div className="wt-profile__card">
        <h1 id="wt-profile-name">{store.nombre}</h1>
        {store.contacto?.descripcion ? <p className="wt-profile__desc">{store.contacto.descripcion}</p> : null}
        <ul className="wt-profile__facts">
          {stars ? (
            <li>
              <Star size={15} aria-hidden="true" /> {stars}
            </li>
          ) : null}
          <li>
            <Bike size={15} aria-hidden="true" /> {deliveryText(entrega)}
          </li>
          {store.contacto?.horario ? (
            <li>
              <StoreIcon size={15} aria-hidden="true" /> {store.contacto.horario}
            </li>
          ) : null}
        </ul>
        <div className="wt-profile__actions">
          <a className="wc-button" href={`${base}/chat`}>
            <MessageCircle size={16} aria-hidden="true" /> Escribir a la tienda
          </a>
          <span className="wc-reports">
            <ReportLink reported={{ tipo: 'TIENDA', tienda: store.slug }}>Reportar</ReportLink>
            <BlockLink tienda={store.slug}>Bloquear</BlockLink>
          </span>
        </div>
      </div>
      <nav className="wt-ptabs" aria-label={`Secciones de ${store.nombre}`}>
        {PROFILE_TABS.map(([key, label]) => (
          <Link key={key} to={profileTabHref(base, key)} className={`wt-ptab${tab === key ? ' is-on' : ''}`} aria-current={tab === key ? 'page' : undefined} preventScrollReset>
            {label}
          </Link>
        ))}
      </nav>
    </section>
  );
}

/** Where the store is, when it opens and its phone: only what it loaded. */
function ContactFacts({ contacto: c }: Readonly<Pick<ProfileStore, 'contacto'>>) {
  return (
    <>
      {c?.direccion ? (
        <li>
          <MapPin size={18} aria-hidden="true" />
          <span>
            <b>Dirección</b> {c.direccion}
          </span>
        </li>
      ) : null}
      {c?.horario ? (
        <li>
          <Clock size={18} aria-hidden="true" />
          <span>
            <b>Horario</b> {c.horario}
          </span>
        </li>
      ) : null}
      {c?.telefono ? (
        <li>
          <Phone size={18} aria-hidden="true" />
          <span>
            <b>Teléfono</b> {c.telefono}
          </span>
        </li>
      ) : null}
    </>
  );
}

/**
 * OR-B4-065 — a store Wapsell suspended: nothing to buy, and what someone who already bought there
 * needs (the chat, their purchases, and where it is).
 */
export function SuspendedStore({ store, customerName }: Readonly<{ store: ProfileStore & { marca?: Brand }; customerName: string | null }>) {
  return (
    <main className="store-shell">
      <StoreHeader store={store} customerName={customerName} />
      <section className="wt-profile" aria-labelledby="wt-profile-name">
        <div className="wt-profile__card">
          <h1 id="wt-profile-name">{store.nombre}</h1>
          <p className="wt-profile__desc">
            {store.pausada ? 'Esta tienda no está disponible por ahora' : 'Esta tienda está suspendida'}: no muestra sus productos ni toma pedidos nuevos. Si ya le compraste, podés escribirle y seguir tu pedido.
          </p>
          <div className="wt-profile__actions">
            <a className="wc-button" href={`/tienda/${store.slug}/chat`}>
              <MessageCircle size={16} aria-hidden="true" /> Escribir a la tienda
            </a>
            <Link className="wc-button wc-button--ghost" to="/compras">
              Ver mis compras
            </Link>
          </div>
        </div>
      </section>
      <section className="wt-pinfo" aria-label={`Información de ${store.nombre}`}>
        <ul>
          <ContactFacts contacto={store.contacto} />
        </ul>
      </section>
    </main>
  );
}

/** Info tab: only what the store itself published, plus how it delivers and charges. */
export function StoreInfo({ store }: Readonly<{ store: ProfileStore }>) {
  const c = store.contacto;
  const entrega = store.entrega ?? { envio: false, retiro: true };
  return (
    <section className="wt-pinfo" aria-label={`Información de ${store.nombre}`}>
      <ul>
        <ContactFacts contacto={c} />
        <li>
          <Bike size={18} aria-hidden="true" />
          <span>
            <b>Entrega</b> {deliveryText(entrega)}
          </span>
        </li>
        <li>
          <CreditCard size={18} aria-hidden="true" />
          <span>
            <b>Pago</b> {paymentText(store)}
          </span>
        </li>
      </ul>
      {!c?.direccion && !c?.horario && !c?.telefono ? <p className="wt-pnote">La tienda todavía no cargó su dirección, horario ni teléfono. Podés preguntarle por chat.</p> : null}
    </section>
  );
}

/**
 * Opiniones tab (P04-V05): the store's real ratings — the average, how many, and the latest
 * comments. Customers rate their delivered orders; nothing here is invented.
 */
export function StoreReviews({ store, ratings }: Readonly<{ store: ProfileStore; ratings: StoreRatings | null }>) {
  const headline = ratings ? ratingsHeadline(ratings) : null;
  return (
    <section className="wt-previews" aria-label={`Opiniones de ${store.nombre}`}>
      {headline ? (
        <p className="wt-previews__score">
          <Star size={22} aria-hidden="true" /> {headline}
        </p>
      ) : (
        <p className="wt-pnote">Todavía no hay opiniones de clientes. Cuando los clientes califiquen sus compras, las vas a ver acá.</p>
      )}
      {ratings?.recientes.length ? (
        <ul className="wt-reviews">
          {ratings.recientes.map((r) => (
            <li key={r.id}>
              <span className="wt-reviews__stars" aria-label={`${r.estrellas} de 5 estrellas`}>{starsText(r.estrellas)}</span>
              <p>{r.comentario}</p>
              <small>
                {r.nombre} · {new Date(r.createdAt).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', timeZone: 'America/Argentina/Buenos_Aires' })}
              </small>
              <ReportLink reported={{ tipo: 'OPINION', tienda: store.slug, opinionId: r.id }}>Reportar</ReportLink>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/** How the store charges, as its info tab says it. */
export function paymentText(store: Readonly<{ pagosOnline?: boolean; transferencia?: boolean }>) {
  if (store.pagosOnline && store.transferencia) return 'Online con Mercado Pago o por transferencia';
  if (store.pagosOnline) return 'Online con Mercado Pago';
  if (store.transferencia) return 'Por transferencia bancaria';
  return 'Se coordina con la tienda';
}
