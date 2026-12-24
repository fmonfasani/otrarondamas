import { useEffect, useState } from 'react';
import { data, Link, useLoaderData, useNavigate, useSearchParams, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Check, ChevronLeft, MapPin } from 'lucide-react';
import { getBuyer } from '~/services/buyer-session.server';
import { fetchExplorer } from '~/services/store.server';
import { trackP02 } from '~/utils/tiendas';
import { readZone, safeBack, saveZone, zonesOf, type Zone } from '~/utils/zone';
import explorerStyles from '../styles/explorer.css?url';

export const links = () => [{ rel: 'stylesheet', href: explorerStyles }];
export const meta: MetaFunction = () => [{ title: 'Tu zona · Wapsell' }];

/** Inicio I06 — choose the zone by hand: no GPS, saved only on this phone. */
export async function loader({ request }: LoaderFunctionArgs) {
  const explorer = await fetchExplorer(await getBuyer(request)).catch(() => null);
  return data({ zonas: explorer ? zonesOf(explorer.negocios) : [], failed: !explorer }, { headers: { 'Cache-Control': 'private, no-cache' } });
}

export default function ZonaPage() {
  const { zonas, failed } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const back = safeBack(params.get('volver'));
  const navigate = useNavigate();
  const [current, setCurrent] = useState<Zone | null>(null);
  useEffect(() => setCurrent(readZone()), []);

  const choose = (zone: Zone | null) => {
    saveZone(zone);
    trackP02('home_location_changed', { modo: zone ? 'zona' : 'sin_zona' });
    navigate(back);
  };

  return (
    <div className="wx">
      <header className="wx-page-top">
        <Link to={back} aria-label="Volver" className="wx-back">
          <ChevronLeft size={22} aria-hidden="true" />
        </Link>
        <h1>Tu zona</h1>
      </header>
      <p className="wx-reason">Elegí dónde estás para ver primero los negocios más cercanos. Queda guardada solo en este teléfono.</p>
      {failed ? <p className="wx-empty">No pudimos cargar las zonas. Probá en un ratito.</p> : null}
      {!failed && zonas.length === 0 ? <p className="wx-empty">Todavía no hay negocios con ubicación para elegir una zona.</p> : null}
      <ul className="wx-list wx-zones">
        {zonas.map((z) => {
          const on = current?.id === z.id;
          return (
            <li key={z.id}>
              <button type="button" className="wx-list__row" onClick={() => choose(z)} aria-pressed={on}>
                <MapPin size={18} aria-hidden="true" />
                <span className="wx-list__text">
                  <strong>{z.nombre}</strong>
                  <small>
                    {z.tiendas} {z.tiendas === 1 ? 'negocio' : 'negocios'}
                  </small>
                </span>
                {on ? <Check size={18} aria-label="Elegida" /> : null}
              </button>
            </li>
          );
        })}
      </ul>
      {current ? (
        <p className="wx-more">
          <button type="button" className="wx-linkbtn" onClick={() => choose(null)}>
            Quitar mi zona
          </button>
        </p>
      ) : null}
    </div>
  );
}
