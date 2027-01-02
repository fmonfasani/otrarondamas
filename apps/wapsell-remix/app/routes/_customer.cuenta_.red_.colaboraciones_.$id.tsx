import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { EarlierTerms, Field, ReasonFields, TermsFields, TermsSummary } from '~/components/red/AgreementParts';
import { getBuyer, redApi } from '~/services/buyer-session.server';
import { agreementState, canEnd, type CreatorAgreement, type Deliverable, deliverableState, endOf, endText, formatDay, isMyTurn, kindLabel, type Metrics, termsOf, textOf } from '~/utils/colaboraciones';
import { formatMoney } from '~/utils/format';
import codigosStyles from '../styles/codigos.css?url';

export const links = () => [{ rel: 'stylesheet', href: codigosStyles }];
export const meta: MetaFunction = () => [{ title: 'Colaboración · Wapsell' }];

const loginFor = (id: string) => `/es/auth/login?${new URLSearchParams({ redirectTo: '/cuenta/red/colaboraciones/' + id })}`;
type Mine = CreatorAgreement & { metricas: Metrics };

/** SSD-COL-001 COL-V08/V09 — one proposal or agreement: answer it, send what was published, end it. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const id = params.id ?? '';
  const buyer = await getBuyer(request);
  if (!buyer) return redirect(loginFor(id));
  const mine = await redApi<Mine>(`/creador/colaboraciones/${encodeURIComponent(id)}`, { jwt: buyer.jwt });
  if (!mine.ok) {
    if (mine.code === 'IDENTIDAD_SIN_UNIR') return redirect('/cuenta/red');
    throw new Response(mine.message, { status: mine.status === 400 ? 404 : mine.status });
  }
  return data({ a: mine.data }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const id = params.id ?? '';
  const buyer = await getBuyer(request);
  if (!buyer) return redirect(loginFor(id));
  const form = await request.formData();
  const text = (name: string) => textOf(form, name);
  const mine = `/creador/colaboraciones/${encodeURIComponent(id)}`;
  const expectedVersion = Number(text('version'));
  const calls: Record<string, () => { path: string; body: unknown; done: string }> = {
    aceptar: () => ({ path: `${mine}/aceptar`, body: { expectedVersion }, done: 'Listo, quedó aceptado. Tu código para compartir está en «Mis códigos».' }),
    rechazar: () => ({ path: `${mine}/rechazar`, body: { motivo: text('motivo') || undefined }, done: 'Rechazaste la propuesta.' }),
    contrapropuesta: () => ({ path: `${mine}/contrapropuesta`, body: { expectedVersion, terminos: termsOf(form) }, done: 'Contrapropuesta enviada. Ahora responde el negocio.' }),
    cancelar: () => ({ path: `${mine}/cancelar`, body: endOf(form), done: 'Cancelaste la colaboración.' }),
    enviar: () => ({ path: `/creador/entregables/${encodeURIComponent(text('entregable'))}/enviar`, body: { evidenciaUrl: text('evidenciaUrl') }, done: 'Listo, el negocio ya puede revisarla.' }),
  };
  const intent = text('intent');
  if (intent === 'chat') {
    const chat = await redApi<{ conversationId: string }>(`${mine}/chat`, { method: 'POST', jwt: buyer.jwt });
    return chat.ok ? redirect(`/cuenta/red/chats/${chat.data.conversationId}`) : data({ ok: false, message: chat.message }, { status: 400 });
  }
  if (!Object.hasOwn(calls, intent)) return data({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
  const { path, body, done } = calls[intent]();
  const result = await redApi(path, { method: 'POST', jwt: buyer.jwt, body });
  return result.ok ? data({ ok: true, message: done }) : data({ ok: false, message: result.message }, { status: 400 });
}

const SENDABLE = new Set(['PENDIENTE', 'VENCIDO', 'CAMBIOS_PEDIDOS']);

function DeliverableCard({ d, canSend, busy }: Readonly<{ d: Deliverable; canSend: boolean; busy: boolean }>) {
  return (
    <li className="wcc-card">
      <div className="wcc-card__top">
        <b>{kindLabel(d.tipo)}</b>
        <span>{d.estado === 'ENVIADO' ? 'En revisión' : deliverableState(d.estado).label}{d.tarde ? ' · Entregada tarde' : ''}</span>
      </div>
      <p>{d.descripcion}</p>
      <p>Fecha límite: {formatDay(d.fechaLimite)}</p>
      {d.comentarioRevision && d.estado === 'CAMBIOS_PEDIDOS' && <p className="wcc-note"><b>Te piden:</b> {d.comentarioRevision}</p>}
      {d.evidenciaUrl && <a href={d.evidenciaUrl} target="_blank" rel="noopener noreferrer">Ver lo que enviaste</a>}
      {canSend && SENDABLE.has(d.estado) && (
        <Form method="post" className="ws-form" preventScrollReset>
          <input type="hidden" name="entregable" value={d.id} />
          <Field label="Link de tu publicación">
            <input type="url" inputMode="url" name="evidenciaUrl" required maxLength={500} pattern="https://.+" title="Tiene que empezar con https://" placeholder="https://www.instagram.com/p/…" autoComplete="off" />
          </Field>
          <button className="wc-button" name="intent" value="enviar" disabled={busy}>Enviar</button>
        </Form>
      )}
    </li>
  );
}

function Answer({ a, busy }: Readonly<{ a: Mine; busy: boolean }>) {
  const version = <input type="hidden" name="version" value={a.version} />;
  return (
    <section className="wcc-answer" aria-label="Responder">
      {isMyTurn(a, 'CREADOR') && (
        <>
          <p>Si aceptás, el negocio mide lo que vendés con tu código mientras dure la colaboración. Si todavía no tenés uno con ellos, se crea con tu alias.</p>
          <Form method="post">
            {version}
            <button className="wc-button" name="intent" value="aceptar" disabled={busy}>Aceptar</button>
          </Form>
          {a.campana && (
            <details>
              <summary>Contraproponer</summary>
              <Form method="post" className="ws-form">
                {version}
                <TermsFields campaign={a.campana} terms={a.terminos} />
                <button className="wc-button" name="intent" value="contrapropuesta" disabled={busy}>Enviar contrapropuesta</button>
              </Form>
            </details>
          )}
        </>
      )}
      <details>
        <summary>Rechazar</summary>
        <Form method="post" className="ws-form">
          <Field label="Motivo (opcional)">
            <input name="motivo" maxLength={300} autoComplete="off" />
          </Field>
          <button className="wc-button wc-button--ghost" name="intent" value="rechazar" disabled={busy}>Rechazar la propuesta</button>
        </Form>
      </details>
    </section>
  );
}

const AUTHORS = { COMERCIO: 'El negocio', CREADOR: 'Vos' };

export default function CreatorCollaboration() {
  const { a } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const ended = endText(a, 'CREADOR');
  const m = a.metricas;
  return (
    <main className="wc-page wcc">
      <p>
        <Link to="/cuenta/red/colaboraciones">← Mis colaboraciones</Link>
      </p>
      <h1 className="wc-page__title">{a.campana?.nombre ?? 'Colaboración'}</h1>
      <div aria-live="polite">
        {result?.ok && <output className="ws-notice">{result.message}</output>}
        {result && !result.ok && <p className="ws-alert" role="alert">{result.message}</p>}
      </div>
      <section className="wcc-card" aria-label="Términos">
        <div className="wcc-card__top">
          <b>{a.comercio ? <Link to={`/tienda/${a.comercio.slug}`}>{a.comercio.nombre}</Link> : 'Negocio'}</b>
          <span>{agreementState(a, 'CREADOR').label}</span>
        </div>
        {ended && <p>{ended}</p>}
        <TermsSummary terms={a.terminos} />
        <p>Wapsell no cobra ni paga este honorario: lo arreglan entre ustedes.</p>
        <EarlierTerms versions={a.versiones} authors={AUTHORS} />
        <Form method="post">
          <button className="wc-button wc-button--ghost" name="intent" value="chat" disabled={busy}>Abrir chat</button>
        </Form>
      </section>

      {a.estado === 'PROPUESTO' && <Answer key={a.version} a={a} busy={busy} />}

      {m.medicion === 'ACTIVA' && (
        <section aria-labelledby="wcc-sold">
          <h2 id="wcc-sold">Lo que vendiste</h2>
          <dl className="wcc-totals">
            <div><dt>Ventas</dt><dd>{m.ventas}</dd></div>
            <div><dt>Monto neto</dt><dd>{formatMoney(m.neto)}</dd></div>
          </dl>
          <p><Link to="/cuenta/red/codigos">Ver mi código y mi link</Link></p>
        </section>
      )}

      <section aria-labelledby="wcc-todo">
        <h2 id="wcc-todo">Qué tenés que publicar</h2>
        <ul className="wcc-list">
          {a.entregables.map((d) => (
            <DeliverableCard key={`${d.id}-${d.estado}`} d={d} canSend={a.estado === 'EN_CURSO'} busy={busy} />
          ))}
        </ul>
        {a.estado === 'ACEPTADO' && <p>Vas a poder enviar los links desde el {formatDay(a.terminos.desde)}.</p>}
      </section>

      {canEnd(a) && (
        <section className="wcc-answer" aria-label="Cancelar">
          <details>
            <summary>Cancelar la colaboración</summary>
            <Form method="post" className="ws-form">
              <p>El negocio va a ver el motivo. No se puede deshacer.</p>
              <ReasonFields />
              <button className="wc-button wc-button--ghost" name="intent" value="cancelar" disabled={busy}>Cancelar la colaboración</button>
            </Form>
          </details>
        </section>
      )}
    </main>
  );
}
