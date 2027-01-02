import { data, redirect, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRouteLoaderData } from 'react-router';
import { Act, creatorName, Folded } from '~/components/panel/CampaignAgreement';
import { PageHeader, ResultNote, StatusPill } from '~/components/panel/PageParts';
import { Field } from '~/components/red/AgreementParts';
import { SettlementLines, SettlementPayments } from '~/components/red/SettlementParts';
import type { loader as businessLoader } from '~/routes/_business';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, screenVisit } from '~/services/api.server';
import { amountOf, textOf } from '~/utils/colaboraciones';
import { type AccountDetail, accountNote, accountState, adjustmentOf, canPay, chatAgreement, leftToPay, LEGEND, type Line, monthText, paymentOf } from '~/utils/liquidaciones';
import { todayAR } from '~/utils/reports';
import { allows } from '~/utils/viewer';

type Detail = AccountDetail & { alias: string | null };

export const meta: MetaFunction<typeof loader> = ({ loaderData }) => [{ title: loaderData ? `Cuenta con ${creatorName(loaderData.account.alias)} · Wapsell` : 'Liquidación · Wapsell' }];
export const handle = { pageHeader: true };

/** SSD-STL-001 STL-V02 — one month's account with a creator: what adds up to it, and its payments. */
export async function loader({ request, params, url }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  try {
    const account = await apiRequest<Detail>(token, `/red/liquidaciones/${encodeURIComponent(params.id ?? '')}`, { headers: screenVisit('/liquidaciones') });
    return data({ account, moved: url.searchParams.has('ajuste'), today: todayAR() });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    // An id that is not one is a 400 in the API: for who opens the link, the account does not exist.
    throw new Response(error.message, { status: error.status === 400 ? 404 : error.status });
  }
}

export async function action({ request, params }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const id = params.id ?? '';
  const base = `/red/liquidaciones/${encodeURIComponent(id)}`;
  const line = `${base}/lineas/${encodeURIComponent(textOf(form, 'id'))}`;
  const send = (path: string, body?: unknown) => apiRequest<Detail>(token, path, { method: 'POST', ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  try {
    switch (form.get('intent')) {
      case 'pago':
        await send(`${base}/pagos`, paymentOf(form));
        return data({ ok: true, message: 'Informaste el pago. Ahora el creador confirma si le llegó.' });
      case 'monto':
        await send(`${line}/monto`, { monto: amountOf(textOf(form, 'monto')) });
        return data({ ok: true, message: 'Cargaste el honorario.' });
      case 'anular':
        await send(`${line}/anular`);
        return data({ ok: true, message: 'Anulaste el ajuste.' });
      case 'ajuste': {
        const where = await send(`${base}/ajustes`, adjustmentOf(form));
        // BR-STL-005: a closed month does not change, so it went to the one that is open.
        return where.id === id ? data({ ok: true, message: 'Agregaste el ajuste. El creador también lo ve.' }) : redirect(`/panel/liquidaciones/${where.id}?ajuste`);
      }
      case 'chat': {
        const chat = await apiRequest<{ conversationId: string }>(token, `/red/acuerdos/${encodeURIComponent(textOf(form, 'id'))}/chat`, { method: 'POST' });
        return redirect(`/panel/mensajes?c=${encodeURIComponent(chat.conversationId)}`);
      }
      default:
        return data({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
    }
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return data({ ok: false, message: error.message }, { status: error.status });
  }
}

const MONEY = { inputMode: 'decimal', required: true, autoComplete: 'off', placeholder: '15.000,00' } as const;

function PaymentForm({ account, today, busy }: Readonly<{ account: Detail; today: string; busy: boolean }>) {
  return (
    <Form method="post" className="ws-form" preventScrollReset>
      <input type="hidden" name="intent" value="pago" />
      <Field label="Fecha del pago">
        <input type="date" name="fecha" defaultValue={today} max={today} required />
      </Field>
      <Field label="Monto pagado" hint="Si pagás de más o de menos, la diferencia pasa al mes siguiente.">
        <input name="monto" defaultValue={leftToPay(account)} {...MONEY} />
      </Field>
      <Field label="Referencia (opcional)" hint="Por ejemplo, «Transferencia del viernes». Sin números de CBU, CVU ni tarjeta.">
        <input name="referencia" maxLength={120} autoComplete="off" />
      </Field>
      <Field label="Factura del creador (opcional)">
        <input name="comprobanteCreador" maxLength={40} autoComplete="off" placeholder="0001-00001234" />
      </Field>
      <button className="ws-button ws-button--primary" disabled={busy}>Informar el pago</button>
    </Form>
  );
}

function AdjustForm({ open, busy }: Readonly<{ open: boolean; busy: boolean }>) {
  return (
    <Form method="post" className="ws-form" preventScrollReset>
      <input type="hidden" name="intent" value="ajuste" />
      {!open && <p className="ws-meta">Este mes ya cerró: el ajuste entra en la cuenta del mes en curso.</p>}
      <Field label="Qué hace">
        <select name="sentido" defaultValue="resta">
          <option value="resta">Resta: le debo menos</option>
          <option value="suma">Suma: le debo más</option>
        </select>
      </Field>
      <Field label="Monto">
        <input name="monto" {...MONEY} />
      </Field>
      <Field label="Motivo" hint="El creador lo ve.">
        <textarea name="motivo" rows={2} required minLength={10} maxLength={300} placeholder="Le di mercadería a cuenta" />
      </Field>
      <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Agregar el ajuste</button>
    </Form>
  );
}

/** What the business may do with one line: fill in a fee, or take back an adjustment. */
function LineAction({ line, open, busy }: Readonly<{ line: Line; open: boolean; busy: boolean }>) {
  if (!line.id) return null;
  if (line.monto === null) {
    return (
      <Form method="post" className="ws-form" preventScrollReset>
        <input type="hidden" name="intent" value="monto" />
        <input type="hidden" name="id" value={line.id} />
        <Field label="Honorario acordado" hint="Se carga una sola vez. Después se corrige con un ajuste.">
          <input name="monto" {...MONEY} />
        </Field>
        <button className="ws-button ws-button--primary ws-button--auto" disabled={busy}>Cargar el honorario</button>
      </Form>
    );
  }
  return line.tipo === 'AJUSTE' && open && !line.anulada ? <Act intent="anular" id={line.id} label="Anular el ajuste" busy={busy} /> : null;
}

const lineActions = (open: boolean, busy: boolean) => (line: Line) => <LineAction line={line} open={open} busy={busy} />;

export default function SettlementPage() {
  const { account: a, moved, today } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state !== 'idle';
  const layout = useRouteLoaderData<typeof businessLoader>('routes/_business');
  const canManage = allows(layout?.user, 'SETTLEMENTS_MANAGE', ['OWNER', 'ADMIN']);
  const canChat = allows(layout?.user, 'CAMPAIGNS_MANAGE', ['OWNER', 'ADMIN']);
  const state = accountState(a);
  const note = accountNote(a, 'COMERCIO');
  const agreement = canChat ? chatAgreement(a) : null;
  const open = a.estado === 'ABIERTA';
  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Red · Liquidación"
        title={creatorName(a.alias)}
        lead={`Cuenta de ${monthText(a)}. ${LEGEND}`}
        selectors={<StatusPill tone={state.tone}>{state.label}</StatusPill>}
        selectorsLabel="Estado de la cuenta"
        action={agreement ? <Act intent="chat" id={agreement} label="Abrir chat" busy={busy} /> : undefined}
      />
      <div aria-live="polite">
        {moved && !result && <ResultNote ok message="El mes anterior ya había cerrado: el ajuste entró en esta cuenta." />}
        {result && <ResultNote ok={result.ok} message={result.message} />}
      </div>
      <div className={canManage ? 'ws-workspace' : undefined}>
        <section className="ws-card" aria-labelledby="lines-title" aria-busy={busy}>
          <div className="ws-card__head">
            <h2 id="lines-title" className="ws-card__title">Qué suma la cuenta</h2>
            <Link className="ws-link" to="/panel/liquidaciones">Todas las cuentas</Link>
          </div>
          {note && <p className="ws-meta">{note}</p>}
          <SettlementLines lines={a.lineas} total={a.total} actionOf={canManage ? lineActions(open, busy) : undefined} />
          {a.pagos.length > 0 && (
            <>
              <h2 className="ws-card__title">Pagos informados</h2>
              <SettlementPayments payments={a.pagos} viewer="COMERCIO" />
            </>
          )}
        </section>
        {canManage && (
          <aside className="ws-card" aria-label="Acciones de la cuenta" key={`${a.estado}-${a.pagos.length}-${a.lineas.length}`}>
            {canPay(a) && (
              <>
                <h2 className="ws-card__title">Informar un pago</h2>
                <PaymentForm account={a} today={today} busy={busy} />
              </>
            )}
            <Folded title="Agregar un ajuste">
              <AdjustForm open={open} busy={busy} />
            </Folded>
          </aside>
        )}
      </div>
    </div>
  );
}
