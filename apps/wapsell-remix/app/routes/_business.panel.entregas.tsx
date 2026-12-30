import {
  data,
  type ActionFunctionArgs,
  type LinksFunction,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, useActionData, useLoaderData, useNavigation, useRevalidator } from 'react-router';
import { useEffect, useRef, useState } from 'react';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { mapTiles } from '~/services/map.server';
import { WapsellMap } from '~/components/map/WapsellMap';
import { distanceKm, frameStep } from '~/utils/map';
import { currentJob, isDeliveryCode, navigationLinks, type CourierDay } from '~/utils/deliveries';
import { formatMoney } from '~/utils/format';
import maplibreStyles from '../styles/maplibre-gl.css?url';
import mapStyles from '../styles/map.css?url';
import courierStyles from '../styles/courier.css?url';

export const links: LinksFunction = () => [
  { rel: 'stylesheet', href: maplibreStyles },
  { rel: 'stylesheet', href: mapStyles },
  { rel: 'stylesheet', href: courierStyles },
];

export const meta: MetaFunction = () => [{ title: 'Mis entregas · Wapsell' }];

/** New deliveries given to the courier show up this often. */
const POLL_MS = 15_000;
/** The courier's position goes to the customer at most this often. */
const SEND_EVERY_MS = 10_000;

type ActionData = { ok: boolean; message: string };

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  try {
    return data({ day: await apiRequest<CourierDay>(token, '/entregas/mias'), error: null as string | null, tiles: mapTiles() });
  } catch (error) {
    if (error instanceof ApiError) {
      return data({ day: { negocio: '', aCobrar: { envios: 0, monto: '0' }, entregas: [] } as CourierDay, error: error.message, tiles: mapTiles() });
    }
    throw error;
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = String(form.get('intent') ?? '');
  const id = encodeURIComponent(String(form.get('orderId') ?? ''));
  try {
    if (intent === 'depart') {
      await apiRequest(token, `/entregas/${id}/salgo`, { method: 'POST' });
      return data<ActionData>({ ok: true, message: 'Saliste. El cliente ya te ve en el mapa.' });
    }
    if (intent === 'deliver') {
      const codigo = String(form.get('codigo') ?? '').trim();
      if (!isDeliveryCode(codigo)) return data<ActionData>({ ok: false, message: 'El código tiene 4 números.' }, { status: 400 });
      await apiRequest(token, `/entregas/${id}/entregar`, { method: 'POST', body: JSON.stringify({ codigo }) });
      return data<ActionData>({ ok: true, message: '¡Entregado! Gracias.' });
    }
    if (intent === 'failed') {
      const motivo = String(form.get('motivo') ?? '').trim();
      await apiRequest(token, `/entregas/${id}/no-entregado`, { method: 'POST', body: JSON.stringify({ motivo }) });
      return data<ActionData>({ ok: true, message: 'Listo. Volvé al local con el pedido.' });
    }
    return data<ActionData>({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
  } catch (error) {
    if (error instanceof ApiError) return data<ActionData>({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

type Sharing = 'off' | 'on' | 'denied' | 'unsupported';

/** While a delivery is on its way, the phone's position goes to the customer every few seconds. */
function useShareLocation(orderId: string | null, onSent: () => void) {
  const [sharing, setSharing] = useState<Sharing>('off');
  const [here, setHere] = useState<{ lat: number; lng: number } | null>(null);
  const lastSent = useRef(0);
  const sent = useRef(onSent);
  sent.current = onSent;
  useEffect(() => {
    if (!orderId) {
      setSharing('off');
      return;
    }
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setSharing('unsupported');
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      (position) => {
        const point = { lat: position.coords.latitude, lng: position.coords.longitude };
        setHere(point);
        setSharing('on');
        if (Date.now() - lastSent.current < SEND_EVERY_MS) return;
        lastSent.current = Date.now();
        const body = new FormData();
        body.set('orderId', orderId);
        body.set('lat', String(point.lat));
        body.set('lng', String(point.lng));
        fetch('/panel/entregas/posicion', { method: 'POST', body, credentials: 'same-origin' })
          .then(() => sent.current())
          .catch(() => {
            // The next position goes anyway.
          });
      },
      (error) => setSharing(error.code === error.PERMISSION_DENIED ? 'denied' : 'off'),
      { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [orderId]);
  return { sharing, here };
}

/**
 * While a delivery is on its way the phone's screen stays on: with it off the browser stops giving
 * positions and the customer loses the courier. Asked again each time the page comes back to view.
 */
function useScreenOn(active: boolean) {
  useEffect(() => {
    if (!active || typeof navigator === 'undefined' || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    const ask = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const got = await navigator.wakeLock.request('screen');
        if (done) await got.release();
        else lock = got;
      } catch {
        // Battery saver or an old phone: the delivery works the same.
      }
    };
    void ask();
    document.addEventListener('visibilitychange', ask);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', ask);
      void lock?.release().catch(() => undefined);
    };
  }, [active]);
}

const SHARING_TEXT: Record<Sharing, string> = {
  on: 'Compartiendo tu ubicación',
  off: 'Buscando tu ubicación…',
  denied: 'Activá la ubicación para que el cliente te vea',
  unsupported: 'Este teléfono no comparte la ubicación',
};

/** Fase 5 (OR-B4-054) — the courier's screen, dark like the approved mockup («Repartidor»). */
export default function CourierPage() {
  const { day, error, tiles } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const job = currentJob(day.entregas);
  const onTheWay = job?.estado === 'EN_CAMINO';
  const revalidator = useRevalidator();
  // Each position sent brings back the way left from there: it changes when they take another street.
  const { sharing, here } = useShareLocation(onTheWay ? job.id : null, () => revalidate.current());
  useScreenOn(Boolean(onTheWay));

  const revalidate = useRef(revalidator.revalidate);
  revalidate.current = revalidator.revalidate;
  useEffect(() => {
    const timer = window.setInterval(() => revalidate.current(), POLL_MS);
    return () => window.clearInterval(timer);
  }, []);

  const links = job?.destino ? navigationLinks(job.destino) : null;
  const left = here && onTheWay && job.destino ? job.trayecto?.puntos ?? [here, job.destino] : null;
  const others = day.entregas.filter((other) => other.id !== job?.id);

  return (
    <main className="wc-courier">
      {job?.destino ? (
        <div className="wc-courier__map">
          <WapsellMap
            label="Mapa de la entrega"
            className="wc-courier__mapbox"
            tiles={tiles}
            theme="oscuro"
            center={here ?? job.destino}
            zoom={15}
            pins={[{ id: 'destino', label: 'Destino', tipo: 'destino', ...job.destino }]}
            courier={here}
            pending={left ? [left] : []}
            fit={here ? [here, job.destino, ...(left ?? [])] : undefined}
            fitKey={here ? `${job.id}:${frameStep(distanceKm(here, job.destino))}:${job.trayecto?.plan ?? ''}` : job.id}
          />
          <div className="wc-courier__top">
            {onTheWay ? (
              <output className={`wc-courier__pill ${sharing === 'on' ? 'is-on' : ''}`}>
                <span aria-hidden="true" className="wc-courier__dot" />
                {SHARING_TEXT[sharing]}
              </output>
            ) : (
              <span className="wc-courier__pill">Para retirar en el local</span>
            )}
            <span className="wc-courier__pill">{job.numero ? `Entrega N° ${job.numero}` : 'Entrega'}</span>
          </div>
        </div>
      ) : null}

      <section className="wc-courier__sheet" aria-label="Entrega">
        {error ? <p className="wc-courier__error" role="alert">{error}</p> : null}
        {result ? (
          <p className={result.ok ? 'wc-courier__ok' : 'wc-courier__error'} role={result.ok ? 'status' : 'alert'}>
            {result.message}
          </p>
        ) : null}

        {job ? (
          <>
            <div className="wc-courier__dest">
              <span className="wc-courier__label">DESTINO</span>
              <strong>{job.direccion ?? 'Sin dirección'}</strong>
              <span className="wc-courier__muted">
                {job.cliente ?? 'Cliente'}
                {job.indicaciones ? ` · «${job.indicaciones}»` : ''}
              </span>
              {job.telefono ? (
                <span className="wc-courier__muted">
                  Teléfono: <a href={`tel:${job.telefono.replace(/[^\d+]/g, '')}`}>{job.telefono}</a>
                </span>
              ) : job.estado === 'ASIGNADO' ? (
                // D-FUL-06 A: the customer's phone shows once the courier is on the way.
                <span className="wc-courier__muted">El teléfono del cliente aparece cuando salís.</span>
              ) : null}
            </div>

            {links ? (
              <div className="wc-courier__nav">
                <a href={links.google} target="_blank" rel="noreferrer">Abrir en Google Maps</a>
                <a href={links.waze} target="_blank" rel="noreferrer">Abrir en Waze</a>
              </div>
            ) : null}

            <div className="wc-courier__fee">
              <span>Este envío es tuyo</span>
              <strong>{formatMoney(job.costoEnvio)}</strong>
            </div>

            <details className="wc-courier__items">
              <summary>Qué llevás ({job.items.reduce((sum, item) => sum + item.cantidad, 0)})</summary>
              <ul>
                {job.items.map((item) => (
                  <li key={item.producto}>
                    {item.cantidad} × {item.producto}
                  </li>
                ))}
              </ul>
            </details>

            {onTheWay ? (
              <>
                <Form method="post" className="wc-courier__code">
                  <input type="hidden" name="intent" value="deliver" />
                  <input type="hidden" name="orderId" value={job.id} />
                  <label htmlFor="codigo">Código del cliente</label>
                  <input
                    id="codigo"
                    name="codigo"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="\d{4}"
                    maxLength={4}
                    required
                    aria-describedby="codigo-ayuda"
                  />
                  <span id="codigo-ayuda" className="wc-courier__muted">
                    Pedíselo a quien recibe. Sin el código no se puede entregar. Te quedan {job.intentosRestantes} intentos.
                  </span>
                  <button type="submit" className="wc-courier__primary" disabled={busy}>
                    Confirmar entrega
                  </button>
                </Form>
                <details className="wc-courier__failed">
                  <summary>No se pudo entregar</summary>
                  <Form method="post">
                    <input type="hidden" name="intent" value="failed" />
                    <input type="hidden" name="orderId" value={job.id} />
                    <label className="wc-courier__muted" htmlFor="motivo">¿Qué pasó?</label>
                    <select id="motivo" name="motivo" defaultValue="No había nadie para recibirlo">
                      <option>No había nadie para recibirlo</option>
                      <option>El cliente no tenía el código</option>
                      <option>No encontré la dirección</option>
                      <option>El cliente no lo quiso recibir</option>
                    </select>
                    <button type="submit" className="wc-courier__secondary" disabled={busy}>
                      Marcar no entregado
                    </button>
                  </Form>
                </details>
              </>
            ) : (
              <Form method="post">
                <input type="hidden" name="intent" value="depart" />
                <input type="hidden" name="orderId" value={job.id} />
                <button type="submit" className="wc-courier__primary" disabled={busy}>
                  Retiré el pedido, salgo
                </button>
                <p className="wc-courier__muted">Al salir, el cliente empieza a verte en el mapa.</p>
              </Form>
            )}
          </>
        ) : (
          <div className="wc-courier__empty">
            <h1>No tenés entregas ahora</h1>
            <p className="wc-courier__muted">Cuando {day.negocio || 'el negocio'} te dé una, aparece acá sola.</p>
          </div>
        )}

        {others.length > 0 ? (
          <p className="wc-courier__muted">Después: {others.map((other) => (other.numero ? `N° ${other.numero}` : 'otra')).join(', ')}.</p>
        ) : null}

        <div className="wc-courier__owed">
          <span>Te deben</span>
          <strong>
            {formatMoney(day.aCobrar.monto)} · {day.aCobrar.envios} {day.aCobrar.envios === 1 ? 'envío' : 'envíos'}
          </strong>
        </div>
      </section>
    </main>
  );
}
