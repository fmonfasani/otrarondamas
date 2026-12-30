import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LinksFunction,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRevalidator } from 'react-router';
import { useEffect, useRef } from 'react';
import { ApiError } from '~/services/api.server';
import { getStoreCustomer } from '~/services/customer-session.server';
import { mapTiles } from '~/services/map.server';
import { acceptOrderChange, cancelCustomerOrder, fetchOrderRating, fetchOrderTracking, fetchStore, rateCustomerOrder } from '~/services/store.server';
import { MAX_COMMENT, STAR_LABELS, starsFrom, starsText } from '~/utils/ratings';
import { useLiveSource } from '~/hooks/useLiveUpdates';
import { useClock } from '~/hooks/useClock';
import { WapsellMap, type MapPin } from '~/components/map/WapsellMap';
import { arrivalOf, arrivalText, isActive, isDelivery, trackingHeadline, trackingSteps, trackingStepTimes, type TrackedOrder } from '~/utils/tracking';
import { formatMoney } from '~/utils/format';
import { distanceLabel, frameStep, type LatLng } from '~/utils/map';
import { trackP02 } from '~/utils/tiendas';
import maplibreStyles from '../styles/maplibre-gl.css?url';
import mapStyles from '../styles/map.css?url';
import trackingStyles from '../styles/tracking.css?url';

export const links: LinksFunction = () => [
  { rel: 'stylesheet', href: maplibreStyles },
  { rel: 'stylesheet', href: mapStyles },
  { rel: 'stylesheet', href: trackingStyles },
];

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [
  { title: loaderData ? `Tu pedido | ${loaderData.store.nombre}` : 'Tu pedido' },
  { name: 'theme-color', content: '#0e1014' },
];

/** Without the live stream, the screen asks this often. */
const POLL_MS = 20_000;

export async function loader({ request, params }: LoaderFunctionArgs) {
  const slug = params.slug ?? '';
  const id = params.id ?? '';
  const customer = await getStoreCustomer(request, slug);
  if (!customer) throw redirect(`/tienda/${slug}/cuenta?volver=${encodeURIComponent(`pedido:${id}`)}`);
  const store = await fetchStore(slug).catch(() => null);
  if (!store) throw new Response('Tienda no encontrada', { status: 404 });
  try {
    const order = await fetchOrderTracking(customer.jwt, slug, id);
    // P04-V05: a delivered order can be rated once; a failed read just hides the box.
    const rating = order.estado === 'ENTREGADO' ? await fetchOrderRating(customer.jwt, slug, id).then((r) => r.valoracion).catch(() => undefined) : undefined;
    return data({ store, order, rating, tiles: mapTiles(), ahora: Date.now() });
  } catch (error) {
    if (error instanceof ApiError && [400, 404].includes(error.status)) throw new Response('Pedido no encontrado', { status: 404 });
    if (error instanceof ApiError && [401, 403].includes(error.status)) throw redirect(`/tienda/${slug}/cuenta`);
    throw error;
  }
}

/** While the store has not accepted it, the customer may cancel (the money goes back by itself). */
export async function action({ request, params }: ActionFunctionArgs) {
  const slug = params.slug ?? '';
  const customer = await getStoreCustomer(request, slug);
  if (!customer) return redirect(`/tienda/${slug}/cuenta`);
  const form = await request.formData();
  try {
    if (form.get('intent') === 'rate') {
      const estrellas = starsFrom(form.get('estrellas'));
      if (!estrellas) return data({ message: 'Elegí de 1 a 5 estrellas.' as string | null }, { status: 400 });
      const comentario = String(form.get('comentario') ?? '').trim().slice(0, MAX_COMMENT);
      await rateCustomerOrder(customer.jwt, slug, params.id ?? '', estrellas, comentario);
      return data({ message: null as string | null });
    }
    if (form.get('intent') === 'aceptar-cambio') {
      await acceptOrderChange(customer.jwt, slug, params.id ?? '');
      return data({ message: null as string | null });
    }
    await cancelCustomerOrder(customer.jwt, slug, params.id ?? '');
    return data({ message: null as string | null });
  } catch (error) {
    if (error instanceof ApiError) return data({ message: error.message }, { status: error.status });
    throw error;
  }
}


/** Fase 4 (OR-B4-054) — the customer follows their order, dark like Uber. */
export default function TrackOrder() {
  const { store, order, rating, tiles, ahora } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  // «Listo en N min»: first drawn with the server's time, then every 20 seconds.
  const now = useClock(ahora, 20_000);
  const active = isActive(order.estado);

  // Live while the order is on its way: the store's changes reach this screen at once.
  const live = useLiveSource(active ? `/tienda/${store.slug}/chat/eventos` : null);
  const revalidator = useRevalidator();
  const revalidate = useRef(revalidator.revalidate);
  revalidate.current = revalidator.revalidate;
  useEffect(() => {
    const offOrder = live.subscribe('pedido', (data) => {
      if (data?.orderId === order.id) revalidate.current();
    });
    const offChat = live.subscribe('cambio', () => revalidate.current());
    return () => {
      offOrder();
      offChat();
    };
  }, [live, order.id]);
  useEffect(() => {
    if (!active || live.live) return;
    const timer = window.setInterval(() => revalidate.current(), POLL_MS);
    return () => window.clearInterval(timer);
  }, [active, live.live]);

  useEffect(() => {
    trackP02('order_tracking_opened', { estado: order.estado, entrega: isDelivery(order as TrackedOrder) ? 'envio' : 'retiro' });
  }, [order.id]);

  const tracked = order as TrackedOrder;
  const steps = trackingSteps(tracked);
  const stepTimes = trackingStepTimes(tracked);
  const delivery = isDelivery(tracked);
  const pins: MapPin[] = [];
  if (store.centro) pins.push({ id: 'tienda', label: store.nombre, tipo: 'tienda', ...store.centro });
  if (delivery && tracked.destino) pins.push({ id: 'destino', label: 'Tu dirección', tipo: 'destino', ...tracked.destino });
  const path = tracked.recorrido ?? [];
  const courierAt = tracked.estado === 'EN_CAMINO' ? path.at(-1) ?? null : null;
  const center = courierAt ?? ((delivery && tracked.destino) || store.centro);
  const arrival = arrivalOf(courierAt, tracked.destino, tracked.ultimaPosicionAt, now, tracked.trayecto?.km);
  const headline = trackingHeadline(tracked, now, arrival);
  const left = courierAt && tracked.destino ? tracked.trayecto?.puntos ?? [courierAt, tracked.destino] : null;
  const places = [courierAt, ...pins, ...(left ?? [])].filter((p): p is LatLng => p !== null);
  // Framed again at each step and when the courier is near, not at every position.
  const fitKey = `${tracked.estado}:${courierAt ? 'con' : 'sin'}:${arrival ? frameStep(arrival.km) : ''}:${tracked.trayecto?.plan ?? ''}`;

  return (
    <main className="wt-track">
      <div className="wt-track__map">
        {center ? (
          <WapsellMap
            label="Mapa de tu pedido"
            className="wt-track__mapbox"
            tiles={tiles}
            theme="oscuro"
            center={center}
            zoom={14}
            pins={pins}
            route={path}
            courier={courierAt}
            pending={left ? [left] : []}
            fit={places.length > 1 ? places : undefined}
            fitKey={fitKey}
          />
        ) : null}
        <div className="wt-track__top">
          <Link to={`/tienda/${store.slug}/cuenta`} className="wt-track__back" aria-label="Volver a mis pedidos">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </Link>
          <span className="wt-track__pill">
            {tracked.numero ? `Pedido N° ${tracked.numero}` : 'Tu pedido'} · {store.nombre}
          </span>
        </div>
      </div>

      <section className="wt-track__sheet" aria-label="Estado del pedido">
        <span aria-hidden="true" className="wt-track__grip" />
        <div className="wt-track__headline">
          <div>
            <h1>{headline.title}</h1>
            {headline.detail ? <p>{headline.detail}</p> : null}
            {arrival ? (
              <p className="wt-track__arrival">
                {arrival.staleMinutes === null ? `Está ${distanceLabel(arrival.km)} de tu dirección. El tiempo es estimado.` : `${arrivalText(arrival)}.`}
              </p>
            ) : null}
          </div>
          <span className={`wt-track__chip ${tracked.estado === 'CANCELADO' ? 'wt-track__chip--off' : ''}`}>{headline.chip}</span>
        </div>

        {steps.reached >= 0 ? (
          <div className="wt-track__steps" role="img" aria-label={`Paso ${steps.reached + 1} de ${steps.labels.length}: ${steps.labels[steps.reached]}`}>
            <div className="wt-track__bars" style={{ gridTemplateColumns: `repeat(${steps.labels.length}, minmax(0, 1fr))` }}>
              {steps.labels.map((label, index) => (
                <span key={label} className={index <= steps.reached ? 'is-done' : ''} />
              ))}
            </div>
            <div className="wt-track__labels" style={{ gridTemplateColumns: `repeat(${steps.labels.length}, minmax(0, 1fr))` }}>
              {steps.labels.map((label, index) => (
                <span key={label} className={index === steps.reached ? 'is-now' : ''}>
                  {label}
                  {stepTimes[index] ? <small className="wt-track__time">{stepTimes[index]}</small> : null}
                </span>
              ))}
            </div>
          </div>
        ) : null}

        {tracked.codigoEntrega ? (
          <div className="wt-track__box wt-track__code">
            <span className="wt-track__muted">Tu código de entrega</span>
            <strong aria-label={`Código ${tracked.codigoEntrega.split('').join(' ')}`}>{tracked.codigoEntrega}</strong>
            <span className="wt-track__muted">
              Decíselo a {tracked.repartidor ?? 'quien te lo lleve'} cuando llegue. Sin el código no puede entregarte el pedido.
            </span>
          </div>
        ) : null}

        {delivery && tracked.repartidor ? (
          <div className="wt-track__box wt-track__courier">
            <span className="wt-track__muted">Te lo lleva</span>
            <strong>{tracked.repartidor}</strong>
          </div>
        ) : null}

        <div className="wt-track__box">
          {delivery ? (
            <>
              <span className="wt-track__muted">Lo llevan a</span>
              <strong>{tracked.direccionEntrega ?? 'Tu dirección'}</strong>
              {tracked.indicacionesEntrega ? <span className="wt-track__muted">«{tracked.indicacionesEntrega}»</span> : null}
            </>
          ) : (
            <>
              <span className="wt-track__muted">Lo retirás en</span>
              <strong>{store.contacto?.direccion || store.nombre}</strong>
              {store.contacto?.horario ? <span className="wt-track__muted">{store.contacto.horario}</span> : null}
            </>
          )}
        </div>

        <details className="wt-track__order">
          <summary>
            Ver el pedido · {formatMoney(Number(tracked.total) + Number(tracked.costoEnvio))}
          </summary>
          {tracked.observaciones ? <p className="wt-track__notes">Tus observaciones: {tracked.observaciones}</p> : null}
          <ul>
            {tracked.items.map((item) => (
              <li key={item.producto}>
                {item.cantidad} × {item.producto}
              </li>
            ))}
          </ul>
          <dl className="wt-track__sum">
            <dt>Productos</dt>
            <dd>{formatMoney(tracked.total)}</dd>
            {Number(tracked.costoEnvio) > 0 ? (
              <>
                <dt>Envío</dt>
                <dd>{formatMoney(tracked.costoEnvio)}</dd>
              </>
            ) : null}
            <dt className="is-total">Total</dt>
            <dd className="is-total">{formatMoney(Number(tracked.total) + Number(tracked.costoEnvio))}</dd>
          </dl>
        </details>

        {rating === null ? (
          <Form method="post" className="wt-rate">
            <input type="hidden" name="intent" value="rate" />
            <fieldset>
              <legend>¿Cómo estuvo tu pedido?</legend>
              <div className="wt-rate__stars">
                {/* 5 → 1 in the page, shown 1 → 5 (row-reverse): a star lights the ones before it. */}
                {STAR_LABELS.map((label, index) => ({ label, value: index + 1 }))
                  .reverse()
                  .map(({ label, value }) => (
                    <label key={label} title={label}>
                      <input type="radio" name="estrellas" value={value} required />
                      <span aria-hidden="true">★</span>
                      <span className="visually-hidden">
                        {value} {value > 1 ? 'estrellas' : 'estrella'}: {label}
                      </span>
                    </label>
                  ))}
              </div>
            </fieldset>
            <textarea name="comentario" maxLength={MAX_COMMENT} rows={3} placeholder="Contá cómo te fue (opcional)" aria-label="Comentario" />
            <button type="submit" className="wt-track__button" disabled={navigation.state !== 'idle'}>
              Enviar calificación
            </button>
          </Form>
        ) : null}
        {rating ? (
          <div className="wt-rate wt-rate--done">
            <strong>Tu calificación</strong>
            <span className="wt-rate__given" aria-label={`${rating.estrellas} de 5 estrellas`}>{starsText(rating.estrellas)}</span>
            {rating.comentario ? <p>{rating.comentario}</p> : null}
          </div>
        ) : null}

        {tracked.estado === 'REQUIERE_MODIFICACION' ? (
          <div className="wt-change" role="region" aria-label="El negocio te pide un cambio">
            <strong>Lo que te propone el negocio</strong>
            <p>{tracked.motivoModificacion}</p>
            <Form method="post">
              <input type="hidden" name="intent" value="aceptar-cambio" />
              <button type="submit" className="wt-track__button wt-track__button--primary" disabled={navigation.state !== 'idle'}>
                Aceptar como queda
              </button>
            </Form>
          </div>
        ) : null}

        {result?.message ? (
          <p className="wt-track__error" role="alert">
            {result.message}
          </p>
        ) : null}

        <div className="wt-track__actions">
          <Link to={`/tienda/${store.slug}/chat`} className="wt-track__button">
            Chatear con el negocio
          </Link>
          {tracked.estado === 'RECIBIDO' || tracked.estado === 'REQUIERE_MODIFICACION' ? (
            <Form method="post">
              <button type="submit" className="wt-track__button" disabled={navigation.state !== 'idle'}>
                {tracked.estado === 'RECIBIDO' ? 'Cancelar pedido' : 'Cancelar y que me devuelvan'}
              </button>
            </Form>
          ) : (
            <Link to={`/tienda/${store.slug}`} className="wt-track__button">
              Volver a la tienda
            </Link>
          )}
        </div>
      </section>
    </main>
  );
}
