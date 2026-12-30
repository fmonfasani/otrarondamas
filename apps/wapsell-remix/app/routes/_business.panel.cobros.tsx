import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { Form, useActionData, useLoaderData, useNavigation, useSearchParams } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatDateTime } from '~/utils/format';
import { PageHeader } from '~/components/panel/PageParts';

export const meta: MetaFunction = () => [{ title: 'Cobros · Wapsell' }];
export const handle = { pageHeader: true };

interface MercadoPagoStatus {
  available: boolean;
  connected: boolean;
  mercadoPagoUserId: string | null;
  liveMode: boolean | null;
  connectedAt: string | null;
}

/** OR-B4-058 — the Business's CUIT, validated with ARCA and matching the Mercado Pago account. */
export interface CuitStatus {
  disponible: boolean;
  cuit: string | null;
  cuitFormateado: string | null;
  estado: 'PENDIENTE' | 'FALTA_MP' | 'VALIDADO' | 'RECHAZADO' | null;
  razonSocial: string | null;
  motivo: string | null;
  avisos: string[];
  verificadoAt: string | null;
  exento: boolean;
  vence: string | null;
  diasRestantes: number | null;
  limitado: boolean;
}

export const CUIT_STATES: Record<NonNullable<CuitStatus['estado']>, { chip: string; text: string }> = {
  VALIDADO: { chip: 'ws-chip--success', text: 'Validado' },
  PENDIENTE: { chip: 'ws-chip--warning', text: 'Pendiente de validar' },
  FALTA_MP: { chip: 'ws-chip--warning', text: 'Falta Mercado Pago' },
  RECHAZADO: { chip: 'ws-chip--muted', text: 'No validado' },
};

/** D-PAY-21 (SPEC-PAY-001 §37.5) — the account the store's customers transfer to. */
export interface TransferSettings {
  activo: boolean;
  alias: string | null;
  cbu: string | null;
  titular: string | null;
}

/** The CBU/CVU in its two blocks (bank and branch, account), easier to check against the bank's. */
export function cbuText(cbu: string): string {
  return cbu.length === 22 ? `${cbu.slice(0, 8)} ${cbu.slice(8)}` : cbu;
}

/** What the Owner reads after saving the transfer account. */
export function transferOutcome(settings: TransferSettings): string {
  return settings.activo
    ? 'Listo: tu tienda ofrece pagar por transferencia. Vas a confirmar cada una cuando te llegue.'
    : 'Guardamos los datos. La tienda no ofrece transferencia hasta que la actives.';
}

/** Outcome of Mercado Pago's redirect (?mp=…), as the API reports it. */
export const CALLBACK_NOTICES: Record<string, { ok: boolean; text: string }> = {
  conectado: { ok: true, text: 'Listo: tu cuenta de Mercado Pago quedó conectada. Lo que cobres en la tienda entra ahí.' },
  cancelado: { ok: false, text: 'Cancelaste la autorización en Mercado Pago. No se conectó nada.' },
  'otra-cuenta': { ok: false, text: 'Esa cuenta de Mercado Pago ya está conectada a otro negocio de Wapsell.' },
  error: { ok: false, text: 'No pudimos conectar la cuenta. Probá de nuevo; si sigue fallando, avisanos.' },
};

/**
 * Cobros — the Business's Mercado Pago account (OR-B4-032), Owner only (OR-B4-033).
 * Connecting sends the Owner to Mercado Pago to authorize Wapsell; Wapsell never sees
 * their Mercado Pago password and keeps the tokens encrypted.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  try {
    const status = await apiRequest<MercadoPagoStatus>(token, '/cobros/mercadopago');
    const cuit = await settle(apiRequest<CuitStatus>(token, '/negocio/cuit'));
    const transfer = await settle(apiRequest<{ transferencia: TransferSettings }>(token, '/negocio/transferencia'));
    return data({ status, cuit, transfer: transfer?.transferencia ?? null, denied: false, error: null as string | null });
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) return data({ status: null, cuit: null, transfer: null, denied: true, error: null });
    if (error instanceof ApiError) return data({ status: null, cuit: null, transfer: null, denied: false, error: error.message });
    throw error;
  }
}

/** What the Owner reads right after saving or checking the CUIT. */
export function cuitOutcome(cuit: CuitStatus): string {
  if (cuit.estado === 'VALIDADO') return 'Listo: ARCA confirmó el CUIT y coincide con tu cuenta de Mercado Pago.';
  if (cuit.estado === 'FALTA_MP') return 'ARCA confirmó el CUIT. Conectá tu cuenta de Mercado Pago para terminar la validación.';
  if (cuit.estado === 'PENDIENTE') return 'Guardamos el CUIT. ARCA no respondió todavía: lo volvemos a intentar solos.';
  return cuit.motivo ?? 'No pudimos validar el CUIT.';
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = form.get('intent');
  try {
    if (intent === 'cuit') {
      const cuit = await apiRequest<CuitStatus>(token, '/negocio/cuit', {
        method: 'PUT',
        body: JSON.stringify({ cuit: String(form.get('cuit') ?? '') }),
      });
      return data({ ok: cuit.estado !== 'RECHAZADO', message: cuitOutcome(cuit) });
    }
    if (intent === 'cuit-verify') {
      const cuit = await apiRequest<CuitStatus>(token, '/negocio/cuit/verificar', { method: 'POST' });
      return data({ ok: cuit.estado !== 'RECHAZADO', message: cuitOutcome(cuit) });
    }
    if (intent === 'transferencia') {
      const field = (name: string) => {
        const value = form.get(name);
        return typeof value === 'string' ? value : '';
      };
      const saved = await apiRequest<{ transferencia: TransferSettings }>(token, '/negocio/transferencia', {
        method: 'PUT',
        body: JSON.stringify({
          activo: form.get('activo') === 'true',
          alias: field('alias'),
          cbu: field('cbu'),
          titular: field('titular'),
        }),
      });
      return data({ ok: true, message: transferOutcome(saved.transferencia) });
    }
    if (intent === 'connect') {
      const { url } = await apiRequest<{ url: string }>(token, '/cobros/mercadopago/conectar', { method: 'POST' });
      return redirect(url);
    }
    if (intent === 'disconnect') {
      await apiRequest(token, '/cobros/mercadopago', { method: 'DELETE' });
      return data({ ok: true, message: 'Desconectaste Mercado Pago. La tienda ya no ofrece pagar online.' });
    }
    return data({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
  } catch (error) {
    if (error instanceof ApiError) return data({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

export default function Cobros() {
  const { status, cuit, transfer, denied, error } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const [params] = useSearchParams();
  // The ?mp= outcome of Mercado Pago's redirect is stale once the Owner did something else here.
  const notice = result ? undefined : CALLBACK_NOTICES[params.get('mp') ?? ''];
  const busy = navigation.state !== 'idle';

  return (
    <div className="ws-page">
      <PageHeader
        eyebrow="Pasarela de pagos"
        title="Cobros"
        lead="Validá el CUIT del negocio, conectá tu cuenta de Mercado Pago y, si querés, aceptá transferencias a tu cuenta, sin comisión."
      />

      {notice ? <output className={notice.ok ? 'ws-notice' : 'ws-alert'}>{notice.text}</output> : null}
      {result?.message ? <output className={result.ok ? 'ws-notice' : 'ws-alert'}>{result.message}</output> : null}
      {denied ? <p className="ws-alert">Solo el Owner del negocio puede ver y conectar la cuenta de cobro.</p> : null}
      {error ? <p className="ws-alert">{error}</p> : null}

      {cuit ? <CuitCard cuit={cuit} busy={busy} /> : null}

      {status ? (
        <section className="ws-card" aria-labelledby="mp-title">
          <h2 id="mp-title" className="ws-card__title">Mercado Pago</h2>
          {status.connected ? (
            <>
              <p>
                <span className="ws-chip ws-chip--success">Conectada</span>{' '}
                Cuenta de Mercado Pago n.º {status.mercadoPagoUserId}
                {status.liveMode === false ? ' (de prueba)' : ''}
                {status.connectedAt ? ` · desde ${formatDateTime(status.connectedAt)}` : ''}
              </p>
              <Form method="post" onSubmit={(event) => {
                if (!window.confirm('¿Desconectar Mercado Pago? Tus clientes no van a poder pagar online hasta que la vuelvas a conectar.')) event.preventDefault();
              }}>
                <input type="hidden" name="intent" value="disconnect" />
                <button className="ws-button ws-button--outline ws-button--auto" type="submit" disabled={busy}>Desconectar</button>
              </Form>
            </>
          ) : status.available ? (
            <>
              <p>Te vamos a llevar a Mercado Pago para que autorices a Wapsell. No vemos tu contraseña.</p>
              <Form method="post">
                <input type="hidden" name="intent" value="connect" />
                <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>
                  {busy ? 'Abriendo Mercado Pago…' : 'Conectar Mercado Pago'}
                </button>
              </Form>
            </>
          ) : (
            <p className="ws-alert">Los cobros con Mercado Pago todavía no están habilitados en Wapsell. Te avisamos cuando estén.</p>
          )}
        </section>
      ) : null}

      {transfer ? <TransferCard transfer={transfer} busy={busy} /> : null}
    </div>
  );
}

function TransferCard({ transfer, busy }: Readonly<{ transfer: TransferSettings; busy: boolean }>) {
  const account = [
    transfer.alias ? `Alias ${transfer.alias}` : null,
    transfer.cbu ? `CBU/CVU ${cbuText(transfer.cbu)}` : null,
    transfer.titular,
  ].filter(Boolean);
  return (
    <section className="ws-card" aria-labelledby="transfer-title">
      <h2 id="transfer-title" className="ws-card__title">Transferencia</h2>
      <p>
        Tus clientes te transfieren directo a tu cuenta, sin comisión de pasarela. Vos confirmás cada transferencia cuando te llega: hasta entonces el
        pedido no entra.
      </p>
      {transfer.activo ? (
        <p>
          <span className="ws-chip ws-chip--success">Activa</span> {account.join(' · ')}
        </p>
      ) : null}
      <Form method="post" className="ws-form">
        <input type="hidden" name="intent" value="transferencia" />
        <label className="ws-field">
          <span className="ws-field__label">Alias</span>
          <span className="ws-field__control">
            <input name="alias" defaultValue={transfer.alias ?? ''} placeholder="mi.negocio.mp" maxLength={20} autoComplete="off" />
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">CBU o CVU</span>
          <span className="ws-field__control">
            <input name="cbu" inputMode="numeric" defaultValue={transfer.cbu ?? ''} placeholder="22 números" maxLength={30} autoComplete="off" />
          </span>
        </label>
        <label className="ws-field">
          <span className="ws-field__label">Titular de la cuenta</span>
          <span className="ws-field__control">
            <input name="titular" defaultValue={transfer.titular ?? ''} placeholder="Como figura en tu banco" maxLength={80} />
          </span>
        </label>
        <label className="ws-check">
          <input type="checkbox" name="activo" value="true" defaultChecked={transfer.activo} />
          <span>
            <b>Aceptar transferencias en la tienda</b>
            <small>Necesita el alias o el CBU/CVU, y el titular. Tus clientes los ven al pagar.</small>
          </span>
        </label>
        <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>
          Guardar
        </button>
      </Form>
    </section>
  );
}

function CuitCard({ cuit, busy }: { cuit: CuitStatus; busy: boolean }) {
  const state = cuit.estado ? CUIT_STATES[cuit.estado] : null;
  return (
    <section className="ws-card" aria-labelledby="cuit-title">
      <h2 id="cuit-title" className="ws-card__title">CUIT del negocio</h2>
      <p>Lo validamos con ARCA y tiene que ser del mismo titular que tu cuenta de Mercado Pago (si sos persona, alcanza con que tenga tu DNI adentro).</p>
      {cuit.cuit ? (
        <p>
          {state ? <span className={`ws-chip ${state.chip}`}>{state.text}</span> : null} CUIT {cuit.cuitFormateado}
          {cuit.razonSocial ? ` · ${cuit.razonSocial}` : ''}
          {cuit.verificadoAt ? ` · revisado ${formatDateTime(cuit.verificadoAt)}` : ''}
        </p>
      ) : null}
      {cuit.motivo && cuit.estado !== 'VALIDADO' ? <p className={cuit.estado === 'RECHAZADO' ? 'ws-alert' : 'ws-notice'}>{cuit.motivo}</p> : null}
      {cuit.avisos.length ? (
        <div className="ws-notice">
          <p>
            <b>Avisos de ARCA</b> (no frenan la validación, pero conviene resolverlos en ARCA):
          </p>
          <ul>
            {cuit.avisos.map((aviso) => (
              <li key={aviso}>{aviso}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {cuit.exento && cuit.estado !== 'VALIDADO' ? (
        <p>Tu negocio no está obligado a cargarlo porque ya estaba en Wapsell antes de esta regla, pero podés hacerlo igual.</p>
      ) : null}
      {cuit.limitado ? (
        <p className="ws-alert">Pasaron los 90 días: la tienda no toma pedidos online hasta que el CUIT quede validado. El resto del panel sigue funcionando.</p>
      ) : null}
      {!cuit.limitado && cuit.diasRestantes !== null && cuit.vence ? (
        <p>
          Tenés {cuit.diasRestantes} {cuit.diasRestantes === 1 ? 'día' : 'días'} para validarlo (hasta el {formatDateTime(cuit.vence)}). Después, la tienda deja de tomar pedidos online.
        </p>
      ) : null}
      {cuit.disponible ? null : <p className="ws-notice">La consulta a ARCA todavía no está habilitada: podés guardarlo y lo validamos apenas esté.</p>}
      <Form method="post" className="ws-form ws-form--inline">
        <input type="hidden" name="intent" value="cuit" />
        <label className="ws-field">
          <span className="ws-field__label">CUIT</span>
          <span className="ws-field__control">
            <input name="cuit" inputMode="numeric" defaultValue={cuit.cuitFormateado ?? ''} placeholder="20-12345678-3" required maxLength={20} />
          </span>
        </label>
        <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>
          {cuit.cuit ? 'Cambiar y validar' : 'Guardar y validar'}
        </button>
      </Form>
      {cuit.cuit && cuit.estado !== 'VALIDADO' ? (
        <Form method="post">
          <input type="hidden" name="intent" value="cuit-verify" />
          <button className="ws-button ws-button--outline ws-button--auto" type="submit" disabled={busy}>
            Verificar de nuevo
          </button>
        </Form>
      ) : null}
    </section>
  );
}
