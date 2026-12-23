import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { ArrowLeft, ShieldCheck } from 'lucide-react';
import { buyerSignOutCookie, getBuyer, personCall, redApi } from '~/services/buyer-session.server';
import { getStoreCustomer, signOutCookie } from '~/services/customer-session.server';
import { whoIsIn, withCookie } from '~/services/store-entry.server';
import { fetchStore, fetchStoreProduct } from '~/services/store.server';
import { loginTo } from '~/utils/explorer';
import { placeOf } from '~/utils/request-place';
import {
  DETAIL_MAX,
  REPORT_TITLES,
  reasonsOf,
  reportedOf,
  reportedPlace,
  reportPrivacy,
  type Reported,
} from '~/utils/reportes';
import reportStyles from '../styles/report.css?url';

export const links = () => [{ rel: 'stylesheet', href: reportStyles }];
export const meta: MetaFunction = () => [{ title: 'Reportar · Wapsell' }, { name: 'robots', content: 'noindex' }];

const PRIVATE = { 'Cache-Control': 'private, no-store' };

function wanted(request: Request): Reported {
  const reported = reportedOf(new URL(request.url).searchParams);
  if (!reported) throw new Response('No encontrado', { status: 404 });
  return reported;
}

/**
 * Whose report it is, and the API's door for that session: the Wapsell account, or the one someone
 * has in that store alone. The chat with a store is always read with the latter. Without either,
 * they sign in and come back.
 */
async function senderOf(request: Request, reported: Reported): Promise<{ jwt: string; door: string; cookie: string | null }> {
  const store = 'tienda' in reported ? reported.tienda : null;
  const inStore = `/${store}/tienda/reportes`;
  if (store && reported.tipo === 'CHAT') {
    const { customer, cookie } = await whoIsIn(request, store);
    if (!customer) throw redirect(`/tienda/${store}/cuenta?volver=chat`);
    return { jwt: customer.jwt, door: inStore, cookie };
  }
  const buyer = await getBuyer(request);
  if (buyer) return { jwt: buyer.jwt, door: '/auth/comprador/reportes', cookie: null };
  const customer = store ? await getStoreCustomer(request, store) : null;
  if (customer) return { jwt: customer.jwt, door: inStore, cookie: null };
  throw redirect(loginTo(placeOf(request)));
}

/** The session ended: out with it, and this same address asks to sign in. */
async function signInAgain(request: Request) {
  const headers = new Headers({ 'Set-Cookie': await buyerSignOutCookie(request) });
  headers.append('Set-Cookie', await signOutCookie(request));
  return redirect(placeOf(request), { headers });
}

/** What is being reported, by its name; or why it cannot be shown, as an HTTP status. */
async function nameOf(reported: Reported, jwt: string): Promise<string | number> {
  if (reported.tipo === 'CREADOR') {
    const profile = await redApi<{ alias: string; nombreVisible: string }>(`/@/${encodeURIComponent(reported.creador)}`);
    return profile.ok ? `${profile.data.nombreVisible} · @${profile.data.alias}` : profile.status;
  }
  if ('conversacionId' in reported) {
    const chat = await redApi<{ negocio: { nombre: string } | null }>(`/chats/${reported.conversacionId}/mensajes`, { jwt });
    return chat.ok ? (chat.data.negocio?.nombre ?? 'Negocio de Wapsell') : chat.status;
  }
  const store = await fetchStore(reported.tienda);
  if (reported.tipo !== 'PRODUCTO') return store?.nombre ?? 404;
  const product = await fetchStoreProduct(reported.tienda, reported.productoId);
  return store && product ? `${product.nombre} · ${store.nombre}` : 404;
}

/**
 * OR-B4-065 «Reportar» (Owner, 2026-12-23) — /reportar?tienda=… (and &producto= or &chat=1),
 * ?creador=… or ?chat=…: why, a few words if they want, and it goes to Wapsell. The reported one
 * never hears of it. A plain page, so it works from any screen and without JavaScript.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const reported = wanted(request);
  const { jwt, cookie } = await senderOf(request, reported);
  const nombre = await nameOf(reported, jwt).catch(() => 503);
  if (nombre === 401) throw await signInAgain(request);
  if (typeof nombre === 'number') throw new Response('No pudimos abrir esta página.', { status: nombre });
  return data({ reported, nombre }, { headers: { ...PRIVATE, ...withCookie(cookie)?.headers } });
}

type Answer = { sent: boolean; again: boolean; message: string };

export async function action({ request }: ActionFunctionArgs) {
  const reported = wanted(request);
  const { jwt, door } = await senderOf(request, reported);
  const form = await request.formData();
  const text = (name: string) => String(form.get(name) ?? '').trim();
  const result = await personCall<{ repetido: boolean }>(door, {
    method: 'POST',
    jwt,
    body: { ...reported, motivo: text('motivo'), detalle: text('detalle') },
  });
  if (result.ok) return data<Answer>({ sent: true, again: result.data.repetido, message: '' });
  if (result.status === 401) return signInAgain(request);
  return data<Answer>({ sent: false, again: false, message: result.message }, { status: result.status });
}

export default function ReportPage() {
  const { reported, nombre } = useLoaderData<typeof loader>();
  const answer = useActionData<typeof action>();
  const sending = useNavigation().state !== 'idle';
  const { href, back } = reportedPlace(reported);

  if (answer?.sent) {
    return (
      <main className="wc-page wr">
        <section className="wc-empty" role="status">
          <ShieldCheck size={36} aria-hidden="true" />
          <h1>{answer.again ? 'Ya nos habías avisado' : 'Gracias por avisar'}</h1>
          <p>{answer.again ? 'Lo estamos revisando.' : 'Lo vamos a revisar.'}</p>
          <div className="wc-actions">
            <Link className="wc-button" to={href}>
              {back}
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="wc-page wr">
      <Link className="wr__back" to={href}>
        <ArrowLeft size={18} aria-hidden="true" /> {back}
      </Link>
      <h1 className="wc-page__title">{REPORT_TITLES[reported.tipo]}</h1>
      <p className="wc-page__lead">{nombre}</p>
      <Form method="post">
        <fieldset className="wr__reasons">
          <legend>¿Qué pasa?</legend>
          {reasonsOf(reported.tipo).map(({ code, label }) => (
            <label key={code}>
              <input type="radio" name="motivo" value={code} required /> {label}
            </label>
          ))}
        </fieldset>
        <label className="wr__more">
          <span>Contanos qué pasó</span>
          <textarea name="detalle" rows={4} maxLength={DETAIL_MAX} />
          <small>Es opcional, salvo que elijas «Otro motivo».</small>
        </label>
        <p className="wr__note">{reportPrivacy(reported.tipo)}</p>
        {answer?.message ? (
          <p className="wr__error" role="alert">
            {answer.message}
          </p>
        ) : null}
        <button type="submit" className="wc-button" disabled={sending}>
          {sending ? 'Enviando…' : 'Enviar reporte'}
        </button>
      </Form>
    </main>
  );
}
