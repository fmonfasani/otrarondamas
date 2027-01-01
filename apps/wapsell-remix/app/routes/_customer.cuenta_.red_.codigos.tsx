import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { TicketPercent } from 'lucide-react';
import { CopyLink } from '~/components/panel/CopyLink';
import { getBuyer, redApi } from '~/services/buyer-session.server';
import { customerSite } from '~/services/sitio.server';
import { creatorLink } from '~/utils/atribucion';
import codigosStyles from '../styles/codigos.css?url';

export const links = () => [{ rel: 'stylesheet', href: codigosStyles }];
export const meta: MetaFunction = () => [{ title: 'Mis códigos · Wapsell' }];

const LOGIN = '/es/auth/login?redirectTo=%2Fcuenta%2Fred%2Fcodigos';

type Code = { id: string; businessId: string; codigo: string; estado: string; comercio: { nombre: string; slug: string } };
type Result = { ok: boolean; message: string };

/**
 * SSD-ATR-001 ATR-V04 — the creator's codes, by business: what was proposed (Aceptar / Rechazar,
 * D-ATR-01 A) and the ones that count, each with its link to share.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect(LOGIN);
  const codes = await redApi<Code[]>('/creador/codigos', { jwt: buyer.jwt });
  if (!codes.ok && codes.code === 'IDENTIDAD_SIN_UNIR') return redirect('/cuenta/red');
  return data({ codes: codes.ok ? codes.data : [], failed: !codes.ok, site: customerSite() }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function action({ request }: ActionFunctionArgs) {
  const buyer = await getBuyer(request);
  if (!buyer) return redirect(LOGIN);
  const form = await request.formData();
  const text = (name: string) => encodeURIComponent(String(form.get(name) ?? ''));
  const intent = form.get('intent');
  if (intent !== 'aceptar' && intent !== 'rechazar') return data<Result>({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
  const done = await redApi(`/creador/codigos/${text('businessId')}/${text('id')}/${intent}`, { method: 'POST', jwt: buyer.jwt });
  if (!done.ok) return data<Result>({ ok: false, message: done.message }, { status: 400 });
  return data<Result>({
    ok: true,
    message: intent === 'aceptar' ? 'Listo, el código es tuyo. Compartí el link para que cuente lo que vendés.' : 'Rechazaste la propuesta.',
  });
}

function Proposal({ code, busy }: Readonly<{ code: Code; busy: boolean }>) {
  return (
    <li className="wcc-card">
      <div className="wcc-card__top">
        <b>{code.comercio.nombre}</b>
        <span>Te propone un código</span>
      </div>
      <span className="wcc-code">{code.codigo}</span>
      <p>Si aceptás, el negocio ve cuánto vendés con este código. Vos ves el monto y la fecha de cada venta, nunca quién compró.</p>
      <Form method="post" className="wcc-actions">
        <input type="hidden" name="id" value={code.id} />
        <input type="hidden" name="businessId" value={code.businessId} />
        <button className="wc-button" name="intent" value="aceptar" disabled={busy}>Aceptar</button>
        <button className="wc-button wc-button--ghost" name="intent" value="rechazar" disabled={busy}>Rechazar</button>
      </Form>
    </li>
  );
}

export function CreatorTabs({ current }: Readonly<{ current: 'codigos' | 'resultados' }>) {
  return (
    <nav className="wcc-tabs" aria-label="Códigos y ventas">
      <Link to="/cuenta/red/codigos" aria-current={current === 'codigos' ? 'page' : undefined}>Mis códigos</Link>
      <Link to="/cuenta/red/resultados" aria-current={current === 'resultados' ? 'page' : undefined}>Mis resultados</Link>
    </nav>
  );
}

export default function CreatorCodes() {
  const { codes, failed, site } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const proposed = codes.filter((c) => c.estado === 'PROPUESTO');
  const mine = codes.filter((c) => c.estado === 'ACTIVO' || c.estado === 'PAUSADO');
  return (
    <main className="wc-page wcc">
      <p>
        <Link to="/cuenta/red">← Mi perfil en la Red</Link>
      </p>
      <h1 className="wc-page__title">Mis códigos</h1>
      <CreatorTabs current="codigos" />
      <div aria-live="polite">
        {result?.ok && <output className="ws-notice">{result.message}</output>}
        {result && !result.ok && <p className="ws-alert" role="alert">{result.message}</p>}
      </div>
      {failed ? (
        <p className="ws-alert" role="alert">No pudimos cargar tus códigos. Probá de nuevo.</p>
      ) : proposed.length + mine.length === 0 ? (
        <section className="wc-empty">
          <TicketPercent size={36} aria-hidden="true" />
          <h2>Todavía no tenés códigos</h2>
          <p>Cuando un negocio te proponga uno, lo vas a poder aceptar acá.</p>
        </section>
      ) : null}
      {proposed.length > 0 && (
        <section aria-labelledby="wcc-new">
          <h2 id="wcc-new">Te proponen</h2>
          <ul className="wcc-list">
            {proposed.map((code) => <Proposal key={code.id} code={code} busy={busy} />)}
          </ul>
        </section>
      )}
      {mine.length > 0 && (
        <section aria-labelledby="wcc-mine">
          <h2 id="wcc-mine">Tus códigos</h2>
          <ul className="wcc-list">
            {mine.map((code) => (
              <li key={code.id} className="wcc-card">
                <div className="wcc-card__top">
                  <b>{code.comercio.nombre}</b>
                  <span>{code.estado === 'ACTIVO' ? 'Activo' : 'Pausado'}</span>
                </div>
                <span className="wcc-code">{code.codigo}</span>
                {code.estado === 'ACTIVO' ? (
                  <div className="wcc-actions">
                    <CopyLink value={creatorLink(site, code.comercio.slug, code.codigo)} />
                  </div>
                ) : (
                  <p>Por ahora no cuenta ventas nuevas.</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
