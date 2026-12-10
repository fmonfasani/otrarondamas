import { useEffect } from 'react';
import { Link } from 'react-router';
import { Bike, Clock, CreditCard, MapPin, MessageCircle, Phone, Star, Store as StoreIcon } from 'lucide-react';
import { SampleTag } from '~/components/tiendas/TiendasParts';
import { ratingLabel, storeSample, trackP02 } from '~/utils/tiendas';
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
  pagosOnline?: boolean;
  contacto?: { telefono: string; direccion: string; horario: string; descripcion: string };
  entrega?: { envio: boolean; retiro: boolean };
};

const deliveryText = (e: { envio: boolean; retiro: boolean }) =>
  [e.envio ? 'Envío a domicilio' : null, e.retiro ? 'Retiro en el local' : null].filter(Boolean).join(' · ') || 'Coordiná la entrega por chat';

/** P02-05 Perfil de tienda — the store's card on top and its tabs (Excel v2 P02-V14 / P03-V01). */
export function StoreProfileHeader({ store, tab, ratings = null }: Readonly<{ store: ProfileStore; tab: ProfileTab; ratings?: StoreRatings | null }>) {
  const sample = storeSample(store.slug);
  // P04-V05: real ratings replace the sample once the store has any.
  const real = ratings ? ratingsHeadline(ratings) : null;
  const base = `/tienda/${store.slug}`;
  const entrega = store.entrega ?? { envio: false, retiro: true };
  useEffect(() => trackP02('store_profile_viewed', { tienda: store.slug, tab }), [store.slug, tab]);

  return (
    <section className="wt-profile" aria-labelledby="wt-profile-name">
      <div className="wt-profile__card">
        <h1 id="wt-profile-name">{store.nombre}</h1>
        {store.contacto?.descripcion ? <p className="wt-profile__desc">{store.contacto.descripcion}</p> : null}
        <ul className="wt-profile__facts">
          <li>
            {real ? (
              <>
                <Star size={15} aria-hidden="true" /> {real}
              </>
            ) : (
              <>
                <Star size={15} aria-hidden="true" /> {ratingLabel(sample.rating)} <span>({sample.opiniones} opiniones)</span> <SampleTag />
              </>
            )}
          </li>
          <li>
            <Clock size={15} aria-hidden="true" /> {sample.etaMin}–{sample.etaMax} min <SampleTag />
          </li>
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

/** Info tab: only what the store itself published, plus how it delivers and charges. */
export function StoreInfo({ store }: Readonly<{ store: ProfileStore }>) {
  const c = store.contacto;
  const entrega = store.entrega ?? { envio: false, retiro: true };
  return (
    <section className="wt-pinfo" aria-label={`Información de ${store.nombre}`}>
      <ul>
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
        <li>
          <Bike size={18} aria-hidden="true" />
          <span>
            <b>Entrega</b> {deliveryText(entrega)}
          </span>
        </li>
        <li>
          <CreditCard size={18} aria-hidden="true" />
          <span>
            <b>Pago</b> {store.pagosOnline ? 'Online con Mercado Pago' : 'Se coordina con la tienda'}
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
            <li key={`${r.createdAt}-${r.nombre}`}>
              <span className="wt-reviews__stars" aria-label={`${r.estrellas} de 5 estrellas`}>{starsText(r.estrellas)}</span>
              <p>{r.comentario}</p>
              <small>
                {r.nombre} · {new Date(r.createdAt).toLocaleDateString('es-AR', { day: 'numeric', month: 'short', timeZone: 'America/Argentina/Buenos_Aires' })}
              </small>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
