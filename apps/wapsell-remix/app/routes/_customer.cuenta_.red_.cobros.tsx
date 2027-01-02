import { data, redirect, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData } from 'react-router';
import { Wallet } from 'lucide-react';
import { getBuyer, redApi } from '~/services/buyer-session.server';
import { formatMoney } from '~/utils/format';
import { type Account, creatorState, LEGEND, monthText, type WithStore, yearOf, yearOptions } from '~/utils/liquidaciones';
import codigosStyles from '../styles/codigos.css?url';

export const links = () => [{ rel: 'stylesheet', href: codigosStyles }];
export const meta: MetaFunction = () => [{ title: 'Mis cobros · Wapsell' }];

type Row = Account & WithStore;
const ofYear = (anio: string) => (anio ? `?anio=${anio}` : '');

/** SSD-STL-001 STL-V03 — what each business owes the creator, month by month. */
export async function loader({ request, url }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect('/es/auth/login?redirectTo=%2Fcuenta%2Fred%2Fcobros');
  const anio = yearOf(url.searchParams.get('anio'));
  const mine = await redApi<{ items: Row[] }>(`/creador/cobros${ofYear(anio)}`, { jwt: buyer.jwt });
  if (!mine.ok && mine.code === 'IDENTIDAD_SIN_UNIR') return redirect('/cuenta/red');
  return data(
    { anio, years: yearOptions(), failed: !mine.ok, rows: mine.ok ? mine.data.items : [] },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

function Card({ a }: Readonly<{ a: Row }>) {
  const store = a.comercio?.nombre ?? 'Negocio';
  return (
    <li className="wcc-card">
      <div className="wcc-card__top">
        <b>{store}</b>
        <span>{creatorState(a.estado).label}</span>
      </div>
      <p>Cuenta de {monthText(a)}</p>
      <dl className="wcc-totals">
        <div><dt>Total</dt><dd>{formatMoney(a.total)}</dd></div>
        {Number(a.pagado) > 0 && <div><dt>Te informaron</dt><dd>{formatMoney(a.pagado)}</dd></div>}
      </dl>
      <div className="wcc-actions">
        <Link className="wc-button wc-button--ghost" to={`/cuenta/red/cobros/${a.businessId}/${a.id}`} aria-label={`Ver la cuenta de ${monthText(a)} con ${store}`}>
          {a.estado === 'PAGADA_INFORMADA' ? 'Ver y confirmar' : 'Ver'}
        </Link>
      </div>
    </li>
  );
}

export default function CreatorSettlements() {
  const { anio, years, failed, rows } = useLoaderData<typeof loader>();
  return (
    <main className="wc-page wcc">
      <p>
        <Link to="/cuenta/red">← Mi perfil en la Red</Link>
      </p>
      <h1 className="wc-page__title">Mis cobros</h1>
      <p className="wc-page__lead">Lo que te debe cada negocio, mes por mes. {LEGEND}</p>
      {years.length > 1 && (
        <nav className="wcc-tabs" aria-label="Año">
          {years.map((y) => (
            <Link key={y.value} to={`/cuenta/red/cobros${ofYear(y.value)}`} aria-current={anio === y.value ? 'page' : undefined}>{y.label}</Link>
          ))}
        </nav>
      )}
      {failed && <p className="ws-alert" role="alert">No pudimos cargar tus cobros. Probá de nuevo.</p>}
      {!failed && rows.length === 0 && (
        <section className="wc-empty">
          <Wallet size={36} aria-hidden="true" />
          <h2>{anio ? `No tuviste cobros en ${anio}` : 'Todavía no tenés cobros'}</h2>
          <p>Cuando cumplas un acuerdo o vendas con tu código en una campaña a porcentaje, lo vas a ver acá.</p>
        </section>
      )}
      {rows.length > 0 && <ul className="wcc-list">{rows.map((a) => <Card key={a.id} a={a} />)}</ul>}
    </main>
  );
}
