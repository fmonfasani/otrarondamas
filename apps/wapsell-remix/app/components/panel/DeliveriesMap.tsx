import { useEffect, useRef } from 'react';
import { Link, useRevalidator } from 'react-router';
import { WapsellMap, type MapPin } from '~/components/map/WapsellMap';
import { useClock } from '~/hooks/useClock';
import { distanceLabel, type LatLng } from '~/utils/map';
import { arrivalOf, arrivalText } from '~/utils/tracking';
import type { LiveDeliveries } from '~/utils/deliveries-panel';

/** New positions are read this often while somebody is out. */
const POLL_MS = 15_000;

/** SSD-FUL-001 FUL-V05 — who is out with an order now, on the map and in a list that says the same. */
export function DeliveriesMap({ live, tiles, ahora }: Readonly<{ live: LiveDeliveries; tiles: string | null; ahora: number }>) {
  const now = useClock(ahora, 15_000);
  const revalidator = useRevalidator();
  const revalidate = useRef(revalidator.revalidate);
  revalidate.current = revalidator.revalidate;
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') revalidate.current();
    }, POLL_MS);
    return () => window.clearInterval(timer);
  }, []);

  const out = live.entregas.map((d) => ({ ...d, arrival: arrivalOf(d.posicion, d.destino, d.posicion?.at, now, d.trayecto?.km) }));
  const nameOf = (d: { numero: number | null }) => (d.numero ? `Pedido N° ${d.numero}` : 'Pedido');
  const pins: MapPin[] = out.flatMap((d) => (d.destino ? [{ id: d.id, label: nameOf(d), detail: d.direccion ?? undefined, tipo: 'destino' as const, ...d.destino }] : []));
  if (live.local) pins.push({ id: 'local', label: live.local.nombre, detail: 'Tu local', tipo: 'tienda', lat: live.local.lat, lng: live.local.lng });
  const couriers = out.flatMap((d) => (d.posicion ? [{ id: d.id, label: `${d.repartidor ?? 'Repartidor'}, ${nameOf(d)}`, lat: d.posicion.lat, lng: d.posicion.lng }] : []));
  const pending = out.flatMap((d): LatLng[][] => (d.posicion && d.destino ? [d.trayecto?.puntos ?? [d.posicion, d.destino]] : []));
  const places: LatLng[] = [...pins, ...couriers, ...pending.flat()];

  return (
    <section className="ws-card ws-live-map" aria-labelledby="live-map-title">
      <h2 id="live-map-title" className="ws-card__title">En la calle ahora</h2>
      <div className="ws-live-map__body">
        {places.length > 0 ? (
          <WapsellMap
            label="Mapa de las entregas en camino"
            className="ws-live-map__box"
            tiles={tiles}
            center={places[0]}
            zoom={14}
            pins={pins}
            couriers={couriers}
            pending={pending}
            fit={places}
            fitKey={out.map((d) => `${d.id}${d.posicion ? '+' : '-'}${d.trayecto?.plan ?? ''}`).join()}
          />
        ) : null}
        <ul className="ws-live-map__list">
          {out.map((d) => (
            <li key={d.id}>
              <Link to={`/panel/pedidos/${d.id}`}>
                <b>{d.repartidor ?? 'Repartidor'}</b> · {nameOf(d)}
              </Link>
              <span>{d.direccion ?? 'Sin dirección'}</span>
              <span className={d.arrival?.staleMinutes == null && d.arrival ? 'is-live' : 'is-quiet'}>
                {d.arrival
                  ? d.arrival.staleMinutes === null
                    ? `${arrivalText(d.arrival)}, ${distanceLabel(d.arrival.km)}`
                    : arrivalText(d.arrival)
                  : d.posicion
                    ? 'Sin punto de entrega en el mapa'
                    : 'Todavía no llegó su ubicación'}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
