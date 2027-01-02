import { data, redirect, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useLoaderData, useSubmit } from 'react-router';
import { ChartNoAxesColumn } from 'lucide-react';
import { getBuyer, redApi } from '~/services/buyer-session.server';
import { formatDateTime, formatMoney } from '~/utils/format';
import { PERIODS, periodFrom } from '~/utils/reports';
import codigosStyles from '../styles/codigos.css?url';
import { CreatorTabs } from './_customer.cuenta_.red_.codigos';

export const links = () => [{ rel: 'stylesheet', href: codigosStyles }];
export const meta: MetaFunction = () => [{ title: 'Mis resultados · Wapsell' }];

type Results = {
  comercios: Array<{
    comercio: { nombre: string; slug: string };
    ventas: number;
    montoNeto: string;
    detalle: Array<{ fecha: string; monto: string; estado: string }>;
  }>;
};

/**
 * SSD-ATR-001 ATR-V05 — what the creator sold, by business and period: how many, how much and when
 * (D-ATR-05 A). Nothing of who bought nor what (BR-ATR-013); the API does not even send it.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect('/es/auth/login?redirectTo=%2Fcuenta%2Fred%2Fresultados');
  const params = new URL(request.url).searchParams;
  const { desde, hasta, periodo } = periodFrom(params.has('periodo') ? params : new URLSearchParams('periodo=30d'));
  const results = await redApi<Results>(`/creador/atribuciones?desde=${desde}&hasta=${hasta}`, { jwt: buyer.jwt });
  if (!results.ok && results.code === 'IDENTIDAD_SIN_UNIR') return redirect('/cuenta/red');
  return data({ comercios: results.ok ? results.data.comercios : [], failed: !results.ok, periodo }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export default function CreatorResults() {
  const { comercios, failed, periodo } = useLoaderData<typeof loader>();
  const submit = useSubmit();
  return (
    <main className="wc-page wcc">
      <p>
        <Link to="/cuenta/red">← Mi perfil en la Red</Link>
      </p>
      <h1 className="wc-page__title">Mis resultados</h1>
      <CreatorTabs current="resultados" />
      <Form method="get" className="ws-form">
        <label className="ws-field">
          <span className="ws-field__label">Período</span>
          <span className="ws-field__control">
            <select name="periodo" defaultValue={periodo} onChange={(event) => void submit(event.currentTarget.form, { replace: true })}>
              {PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </span>
        </label>
        <noscript><button className="wc-button">Ver</button></noscript>
      </Form>
      {failed ? <p className="ws-alert" role="alert">No pudimos cargar tus resultados. Probá de nuevo.</p> : null}
      {!failed && comercios.length === 0 ? (
        <section className="wc-empty">
          <ChartNoAxesColumn size={36} aria-hidden="true" />
          <h2>Sin ventas en este período</h2>
          <p>Cuando alguien compre con tu código o tu link, lo ves acá en unos minutos.</p>
          <div className="wc-actions">
            <Link className="wc-button" to="/cuenta/red/codigos">Ver mis códigos</Link>
          </div>
        </section>
      ) : null}
      <ul className="wcc-list">
        {comercios.map(({ comercio, ventas, montoNeto, detalle }) => (
          <li key={comercio.slug} className="wcc-card">
            <div className="wcc-card__top"><b>{comercio.nombre}</b></div>
            <dl className="wcc-totals">
              <div><dt>Ventas</dt><dd>{ventas}</dd></div>
              <div><dt>Monto neto</dt><dd>{formatMoney(montoNeto)}</dd></div>
            </dl>
            <details>
              <summary>Ver cada venta</summary>
              <ul className="wcc-sales">
                {detalle.map((sale) => (
                  <li key={`${sale.fecha}-${sale.monto}`}>
                    <span>{formatDateTime(sale.fecha)}</span>
                    {sale.estado === 'REVERTIDA' ? <span>Anulada o devuelta</span> : <b>{formatMoney(sale.monto)}</b>}
                  </li>
                ))}
              </ul>
            </details>
          </li>
        ))}
      </ul>
      <p className="wc-page__lead">El monto es de los productos, sin el envío y descontando lo que se devolvió. No mostramos quién compró.</p>
    </main>
  );
}
