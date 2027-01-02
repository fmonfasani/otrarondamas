import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { Field } from '~/components/red/AgreementParts';
import { SettlementLines, SettlementPayments } from '~/components/red/SettlementParts';
import { getBuyer, redApi } from '~/services/buyer-session.server';
import { textOf } from '~/utils/colaboraciones';
import { type AccountDetail, accountNote, chatAgreement, creatorState, LEGEND, monthText, type WithStore } from '~/utils/liquidaciones';
import codigosStyles from '../styles/codigos.css?url';

export const links = () => [{ rel: 'stylesheet', href: codigosStyles }];
export const meta: MetaFunction = () => [{ title: 'Cobro · Wapsell' }];

type Params = { businessId?: string; id?: string };
const pathOf = (p: Params) => `${encodeURIComponent(p.businessId ?? '')}/${encodeURIComponent(p.id ?? '')}`;
const loginFor = (p: Params) => `/es/auth/login?${new URLSearchParams({ redirectTo: '/cuenta/red/cobros/' + pathOf(p) })}`;

/** SSD-STL-001 STL-V04 — one month's account: the lines the business sees, and «me llegó» or not. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect(loginFor(params));
  const mine = await redApi<AccountDetail & WithStore>(`/creador/cobros/${pathOf(params)}`, { jwt: buyer.jwt });
  if (!mine.ok) {
    if (mine.code === 'IDENTIDAD_SIN_UNIR') return redirect('/cuenta/red');
    throw new Response(mine.message, { status: mine.status === 400 ? 404 : mine.status });
  }
  return data({ a: mine.data }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function action({ request, params }: ActionFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect(loginFor(params));
  const form = await request.formData();
  const post = <T,>(path: string, body?: unknown) => redApi<T>(path, { method: 'POST', jwt: buyer.jwt, body });
  const failed = (message: string) => data({ ok: false, message }, { status: 400 });
  const mine = `/creador/cobros/${pathOf(params)}`;
  switch (form.get('intent')) {
    case 'confirmar': {
      const result = await post(`${mine}/confirmar`);
      return result.ok ? data({ ok: true, message: 'Listo, confirmaste que te llegó.' }) : failed(result.message);
    }
    case 'no-recibido': {
      const result = await post(`${mine}/no-recibido`, { motivo: textOf(form, 'motivo') });
      return result.ok ? data({ ok: true, message: 'Le avisamos al negocio en su cuenta. Hablalo también por el chat.' }) : failed(result.message);
    }
    case 'chat': {
      const chat = await post<{ conversationId: string }>(`/creador/colaboraciones/${encodeURIComponent(textOf(form, 'acuerdo'))}/chat`);
      return chat.ok ? redirect(`/cuenta/red/chats/${chat.data.conversationId}`) : failed(chat.message);
    }
    default:
      return failed('Acción desconocida.');
  }
}

export default function CreatorSettlement() {
  const { a } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const note = accountNote(a, 'CREADOR');
  const agreement = chatAgreement(a);
  const told = a.estado === 'PAGADA_INFORMADA';
  return (
    <main className="wc-page wcc">
      <p>
        <Link to="/cuenta/red/cobros">← Mis cobros</Link>
      </p>
      <h1 className="wc-page__title">Cuenta de {monthText(a)}</h1>
      <div aria-live="polite">
        {result?.ok && <output className="ws-notice">{result.message}</output>}
        {result && !result.ok && <p className="ws-alert" role="alert">{result.message}</p>}
      </div>
      <section className="wcc-card" aria-label="La cuenta">
        <div className="wcc-card__top">
          <b>{a.comercio ? <Link to={`/tienda/${a.comercio.slug}`}>{a.comercio.nombre}</Link> : 'Negocio'}</b>
          <span>{creatorState(a.estado).label}</span>
        </div>
        {note && <p>{note}</p>}
        <SettlementLines lines={a.lineas} total={a.total} />
        <p>{LEGEND}</p>
        {agreement && (
          <Form method="post">
            <input type="hidden" name="acuerdo" value={agreement} />
            <button className="wc-button wc-button--ghost" name="intent" value="chat" disabled={busy}>Abrir chat</button>
          </Form>
        )}
      </section>

      {a.pagos.length > 0 && (
        <section aria-labelledby="wcc-paid">
          <h2 id="wcc-paid">Pagos que te informaron</h2>
          <div className="wcc-card">
            <SettlementPayments payments={a.pagos} viewer="CREADOR" />
          </div>
        </section>
      )}

      {(told || a.estado === 'EN_DISPUTA') && (
        <section className="wcc-answer" aria-label="¿Te llegó?" key={a.estado}>
          <Form method="post">
            <button className="wc-button" name="intent" value="confirmar" disabled={busy}>{told ? 'Sí, me llegó' : 'Al final me llegó'}</button>
          </Form>
          {told && (
            <details>
              <summary>No me llegó</summary>
              <Form method="post" className="ws-form">
                <Field label="Qué pasó" hint="El negocio lo va a ver. No escribas números de CBU, CVU ni tarjeta.">
                  <input name="motivo" required minLength={3} maxLength={300} autoComplete="off" />
                </Field>
                <button className="wc-button wc-button--ghost" name="intent" value="no-recibido" disabled={busy}>Avisar que no me llegó</button>
              </Form>
            </details>
          )}
        </section>
      )}
    </main>
  );
}
