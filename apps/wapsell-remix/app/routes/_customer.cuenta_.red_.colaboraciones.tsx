import { data, redirect, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData } from 'react-router';
import { Handshake } from 'lucide-react';
import { getBuyer, redApi } from '~/services/buyer-session.server';
import { agreementState, type CreatorAgreement, feeText, formatDay, formatDays, isMyTurn, nextDeadline } from '~/utils/colaboraciones';
import codigosStyles from '../styles/codigos.css?url';

export const links = () => [{ rel: 'stylesheet', href: codigosStyles }];
export const meta: MetaFunction = () => [{ title: 'Mis colaboraciones · Wapsell' }];

/** SSD-COL-001 COL-V07 — the creator's campaigns with every business: what waits for them, and the rest. */
export async function loader({ request, url }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect('/es/auth/login?redirectTo=%2Fcuenta%2Fred%2Fcolaboraciones');
  const mine = await redApi<CreatorAgreement[]>('/creador/colaboraciones', { jwt: buyer.jwt });
  if (!mine.ok && mine.code === 'IDENTIDAD_SIN_UNIR') return redirect('/cuenta/red');
  const all = mine.ok ? mine.data : [];
  const waiting = all.filter((a) => isMyTurn(a, 'CREADOR'));
  // With nothing to answer it opens on the rest.
  const first = waiting.length > 0 || all.length === 0 ? 'propuestas' : 'todas';
  const ver = url.searchParams.get('ver') ?? first;
  return data(
    { failed: !mine.ok, ver, waiting: waiting.length, rows: ver === 'propuestas' ? waiting : all.filter((a) => !isMyTurn(a, 'CREADOR')) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

function Card({ a }: Readonly<{ a: CreatorAgreement }>) {
  const deadline = nextDeadline(a);
  return (
    <li className="wcc-card">
      <div className="wcc-card__top">
        <b>{a.comercio?.nombre ?? 'Negocio'}</b>
        <span>{agreementState(a, 'CREADOR').label}</span>
      </div>
      {a.campana && <p>{a.campana.nombre}</p>}
      <p>{formatDays(a.terminos)} · {feeText(a.terminos)}</p>
      {deadline && <p>Próxima publicación: hasta el {formatDay(deadline)}</p>}
      <div className="wcc-actions">
        <Link className="wc-button wc-button--ghost" to={`/cuenta/red/colaboraciones/${a.id}`} aria-label={`Ver la colaboración con ${a.comercio?.nombre ?? 'el negocio'}`}>
          {isMyTurn(a, 'CREADOR') ? 'Ver y responder' : 'Ver'}
        </Link>
      </div>
    </li>
  );
}

export default function CreatorCollaborations() {
  const { failed, ver, waiting, rows } = useLoaderData<typeof loader>();
  const tabs = [
    ['propuestas', waiting > 0 ? `Propuestas (${waiting})` : 'Propuestas'],
    ['todas', 'En curso e historial'],
  ] as const;
  return (
    <main className="wc-page wcc">
      <p>
        <Link to="/cuenta/red">← Mi perfil en la Red</Link>
      </p>
      <h1 className="wc-page__title">Mis colaboraciones</h1>
      <nav className="wcc-tabs" aria-label="Qué mostrar">
        {tabs.map(([value, label]) => (
          <Link key={value} to={`?ver=${value}`} aria-current={ver === value ? 'page' : undefined}>{label}</Link>
        ))}
      </nav>
      {failed && <p className="ws-alert" role="alert">No pudimos cargar tus colaboraciones. Probá de nuevo.</p>}
      {!failed && rows.length === 0 && (
        <section className="wc-empty">
          <Handshake size={36} aria-hidden="true" />
          <h2>{ver === 'propuestas' ? 'No tenés propuestas para responder' : 'Todavía no tenés colaboraciones'}</h2>
          <p>Cuando un negocio te proponga una campaña, la vas a ver acá.</p>
        </section>
      )}
      {rows.length > 0 && <ul className="wcc-list">{rows.map((a) => <Card key={a.id} a={a} />)}</ul>}
    </main>
  );
}
