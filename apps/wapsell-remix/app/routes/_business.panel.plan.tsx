import {
  data,
  redirect,
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type MetaFunction,
} from 'react-router';
import { useState } from 'react';
import { Form, useActionData, useLoaderData, useNavigation } from 'react-router';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { formatDateTime, formatMoney } from '~/utils/format';
import { PageHeader } from '~/components/panel/PageParts';
import { useInAndroidApp } from '~/hooks/useInAndroidApp';
import type { WapsellInvoice } from '~/utils/facturas-wapsell';
import { formatDay } from '~/utils/cuenta-corriente';

export const meta: MetaFunction = () => [{ title: 'Tu plan · Wapsell' }];
export const handle = { pageHeader: true };

type PlanId = 'NEGOCIO' | 'CADENA' | 'FRANQUICIA' | 'HOLDING';

export interface PlanBranch { id: string; nombre: string; principal: boolean; elegida: boolean }

/** GET /suscripcion (OR-B4-074). */
export interface PlanStatus {
  disponible: boolean;
  plan: PlanId;
  planDesde: string | null;
  pausada: boolean;
  diasDeGracia: number;
  /** OR-B4-075: this Business pays its plan (it registered after the ruling). */
  cobra: boolean;
  aviso: null | { motivo: 'SIN_TARJETA' | 'MORA' | 'BAJA'; pausada: boolean; pausaEl: string | null };
  diasDePrueba: number;
  /** Entering a card now gives the free days. */
  conPrueba: boolean;
  /** OR-B4-076: Wapsell's share of the plan, if any (an ended one still counts until Wapsell decides). */
  gratificacion?: null | { porcentaje: number; hasta: string };
  /** What is debited each month with that share; null for a plan «a consultar». */
  montoAPagar?: number | null;
  /** A plan the Owner chose, from its next debit (or the 1st of next month). */
  planSiguiente?: null | { plan: PlanId; desde: string | null; siguen?: string[] | null };
  /** SSD-SUC-001 §36.4: the open branches, and which ones the Owner chose for the next plan. */
  sucursales?: PlanBranch[];
  /** OR-B4-086: the invoices Wapsell made to this Business, newest first. */
  facturas?: WapsellInvoice[];
  planes: Array<{ id: PlanId; nombre: string; precioMensual: number | null; precioConGratificacion?: number | null; locales?: number | null }>;
  suscripcion: null | {
    id: string;
    plan: PlanId;
    estado: 'PENDIENTE' | 'ACTIVA' | 'EN_MORA' | 'CANCELADA';
    montoMensual: string;
    emailPagador: string;
    pagadoHasta: string | null;
    enPrueba: boolean;
    sinPagarDesde: string | null;
    pausaEl: string | null;
  };
}

export const STATES: Record<NonNullable<PlanStatus['suscripcion']>['estado'], { chip: string; text: string }> = {
  PENDIENTE: { chip: 'ws-chip--warning', text: 'Falta cargar la tarjeta' },
  ACTIVA: { chip: 'ws-chip--success', text: 'Débito automático activo' },
  EN_MORA: { chip: 'ws-chip--warning', text: 'No se pudo cobrar' },
  CANCELADA: { chip: 'ws-chip--muted', text: 'Dado de baja' },
};

/** A plan's monthly price, with Wapsell's share when it has one (OR-B4-076). */
export function planPrice(p: PlanStatus['planes'][number]): string {
  if (p.precioMensual === null) return 'a consultar con Wapsell';
  const net = p.precioConGratificacion;
  if (net != null && net !== p.precioMensual) {
    return net === 0 ? `bonificado (${formatMoney(p.precioMensual)} por mes)` : `${formatMoney(net)} por mes (de ${formatMoney(p.precioMensual)})`;
  }
  return `${formatMoney(p.precioMensual)} por mes`;
}

/** The plan's name, from the list the API returns. */
export function planName(status: PlanStatus, id: PlanId): string {
  return status.planes.find((p) => p.id === id)?.nombre ?? id;
}

/** What to choose when the branches do not fit in `id` (SSD-SUC-001 §36.4). Null when they do. */
export function branchChoice(status: PlanStatus, id: PlanId) {
  const max = status.planes.find((p) => p.id === id)?.locales ?? null;
  const branches = status.sucursales ?? [];
  if (id === status.plan || max === null || branches.length <= max) return null;
  return {
    main: branches.find((b) => b.principal)?.nombre ?? 'la principal',
    others: branches.filter((b) => !b.principal),
    /** How many go on besides the main one. */
    room: max - 1,
  };
}

/** Which branches go on with the smaller plan. Without a choice, the oldest ones do. */
function BranchChoice({ status, plan }: Readonly<{ status: PlanStatus; plan: PlanId }>) {
  const choice = branchChoice(status, plan);
  if (!choice) return null;
  const rest = 'Las demás quedan en solo lectura: se pueden mirar, pero no vender. No se borra nada y vuelven si subís de plan.';
  if (choice.room === 0) {
    return <p className="ws-notice">Ese plan incluye un solo local: sigue {choice.main}. {rest}</p>;
  }
  return (
    <fieldset className="ws-field">
      <legend className="ws-field__label">Sucursales que siguen</legend>
      <p>
        {choice.main} sigue siempre. Elegí hasta {choice.room} más; si no elegís, siguen las más antiguas. {rest}
      </p>
      {choice.others.map((b) => (
        <label key={b.id} className="ws-check">
          <input type="checkbox" name="sucursal" value={b.id} defaultChecked={b.elegida} /> {b.nombre}
        </label>
      ))}
    </fieldset>
  );
}

/**
 * Tu plan — OR-B4-074 (Owner 2026-12-30): the Owner pays the Wapsell plan with a monthly debit on
 * a card, through Mercado Pago. Wapsell never sees the card: the Owner enters it in Mercado Pago.
 * OR-B4-085: inside the Android app it only shows the plan; it is chosen, changed and paid on the web.
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  try {
    const status = await apiRequest<PlanStatus>(token, '/suscripcion');
    return data({ status, denied: false, error: null as string | null });
  } catch (error) {
    if (error instanceof ApiError && error.status === 403) return data({ status: null, denied: true, error: null });
    if (error instanceof ApiError) return data({ status: null, denied: false, error: error.message });
    throw error;
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = form.get('intent');
  try {
    if (intent === 'subscribe') {
      const { url } = await apiRequest<{ url: string }>(token, '/suscripcion', {
        method: 'POST',
        body: JSON.stringify({ plan: String(form.get('plan') ?? ''), email: String(form.get('email') ?? '') }),
      });
      return redirect(url);
    }
    if (intent === 'change-plan') {
      const sucursales = form.getAll('sucursal').map(String);
      const changed = await apiRequest<{ planSiguiente: PlanId | null; desde: string | null }>(token, '/suscripcion/plan', {
        method: 'POST',
        body: JSON.stringify({ plan: String(form.get('plan') ?? ''), ...(sucursales.length > 0 ? { sucursales } : {}) }),
      });
      return data({
        ok: true,
        message: changed.planSiguiente && changed.desde
          ? `Listo: el plan nuevo rige desde el ${formatDateTime(changed.desde)}.`
          : 'Listo: seguís con tu plan actual.',
      });
    }
    if (intent === 'cancel') {
      await apiRequest(token, '/suscripcion', { method: 'DELETE' });
      return data({ ok: true, message: 'Diste de baja el débito automático. No se te va a cobrar más.' });
    }
    return data({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
  } catch (error) {
    if (error instanceof ApiError) return data({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

export default function TuPlan() {
  const { status, denied, error } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  const inApp = useInAndroidApp();
  const sub = status?.suscripcion ?? null;
  const paying = sub !== null && sub.estado !== 'PENDIENTE';
  // OR-B4-076: Wapsell pays the whole plan, so there is no card to enter.
  const fullyGranted = status?.gratificacion != null && status.montoAPagar === 0;
  // Without a card and with something to pay, the plan is chosen when entering the card.
  const canChangePlan = paying || fullyGranted;
  const [nextPlan, setNextPlan] = useState<PlanId | null>(status?.planSiguiente?.plan ?? status?.plan ?? null);

  return (
    <div className="ws-page">
      <PageHeader
        eyebrow="Wapsell"
        title="Tu plan"
        lead={inApp ? 'El plan de Wapsell de tu negocio.' : 'Pagá tu plan de Wapsell con débito automático en tu tarjeta, a través de Mercado Pago.'}
      />

      {result?.message ? <output className={result.ok ? 'ws-notice' : 'ws-alert'}>{result.message}</output> : null}
      {denied ? <p className="ws-alert">Solo el Owner del negocio puede ver y pagar el plan.</p> : null}
      {error ? <p className="ws-alert">{error}</p> : null}

      {status?.aviso?.motivo === 'SIN_TARJETA' ? (
        <p className="ws-alert" role="alert">
          {inApp
            ? 'Tu negocio todavía no está habilitado: el resto del panel y tu tienda online están cerrados. No se puede habilitar desde la app.'
            : `Para empezar a usar Wapsell, cargá una tarjeta de crédito o débito. Los primeros ${status.diasDePrueba} días son gratis: el primer débito llega después. Hasta entonces el resto del panel y tu tienda online quedan cerrados.`}
        </p>
      ) : null}
      {status?.pausada && status.aviso?.motivo !== 'SIN_TARJETA' ? (
        <p className="ws-alert">
          {status.aviso?.motivo === 'BAJA'
            ? 'Tu tienda está en pausa porque diste de baja el plan: no muestra sus productos ni toma pedidos nuevos.'
            : `Tu tienda está en pausa porque el plan lleva ${status.diasDeGracia} días sin pagarse: no muestra sus productos ni toma pedidos nuevos.`}{' '}
          El panel y tus datos siguen acá. Apenas se pague, vuelve a abrir.
        </p>
      ) : null}
      {status?.aviso?.motivo === 'BAJA' && !status.pausada && status.aviso.pausaEl ? (
        <p className="ws-notice">
          Diste de baja el débito: tu plan sigue hasta el {formatDateTime(status.aviso.pausaEl)}. Después la tienda se pausa, hasta que vuelvas a pagar.
        </p>
      ) : null}

      {status ? (
        <section className="ws-card" aria-labelledby="plan-actual">
          <h2 id="plan-actual" className="ws-card__title">Plan {planName(status, status.plan)}</h2>
          {status.planDesde ? <p>Desde el {formatDateTime(status.planDesde)}.</p> : null}
          {status.gratificacion ? (
            <p className="ws-notice">
              Wapsell te bonifica el {status.gratificacion.porcentaje}% del plan
              {status.montoAPagar === 0
                ? ': no pagás nada.'
                : status.montoAPagar != null
                  ? `: pagás ${formatMoney(status.montoAPagar)} por mes.`
                  : '.'}
            </p>
          ) : null}
          {status.planSiguiente?.desde ? (
            <p>
              Elegiste el plan {planName(status, status.planSiguiente.plan)}: rige desde el {formatDateTime(status.planSiguiente.desde)}.
              {status.planSiguiente.siguen?.length
                ? ` Sucursales que siguen: ${status.planSiguiente.siguen.join(', ')}. Las demás quedan en solo lectura.`
                : ''}
            </p>
          ) : null}
          {sub ? (
            <>
              <p>
                <span className={`ws-chip ${STATES[sub.estado].chip}`}>{STATES[sub.estado].text}</span>{' '}
                Plan {planName(status, sub.plan)} · {formatMoney(sub.montoMensual)} por mes · cuenta {sub.emailPagador}
              </p>
              {sub.pagadoHasta ? (
                <p>
                  {sub.enPrueba
                    ? `Prueba gratis hasta el ${formatDateTime(sub.pagadoHasta)}: ese día llega el primer débito.`
                    : `Pagado hasta el ${formatDateTime(sub.pagadoHasta)}.`}
                </p>
              ) : null}
              {sub.estado === 'EN_MORA' && sub.pausaEl && !status.pausada ? (
                <p className="ws-alert">
                  {inApp
                    ? 'No se pudo cobrar el plan y se va a volver a intentar'
                    : 'Mercado Pago no pudo cobrar el plan y lo va a volver a intentar. Revisá la tarjeta en Mercado Pago'}
                  : si sigue sin pagarse, la tienda se pausa el {formatDateTime(sub.pausaEl)}.
                </p>
              ) : null}
              {sub.estado === 'PENDIENTE' && !inApp ? (
                <p className="ws-notice">Todavía no cargaste la tarjeta en Mercado Pago. Podés volver a elegir el plan abajo.</p>
              ) : null}
              {paying ? (
                <Form method="post" onSubmit={(event) => {
                  const lasts = status.cobra ? ' Tu plan sigue hasta el último día pagado; después la tienda se pausa.' : '';
                  if (!window.confirm(`¿Dar de baja el débito automático del plan? No se te va a cobrar más.${lasts}`)) event.preventDefault();
                }}>
                  <input type="hidden" name="intent" value="cancel" />
                  <button className="ws-button ws-button--outline ws-button--auto" type="submit" disabled={busy}>Dar de baja el débito</button>
                </Form>
              ) : null}
            </>
          ) : inApp ? null : (
            <p>Todavía no pagás el plan con débito automático.</p>
          )}
          {inApp ? <p className="ws-meta">Desde la app no se puede contratar ni cambiar el plan.</p> : null}
        </section>
      ) : null}

      {status?.facturas?.length ? (
        <section className="ws-card" aria-labelledby="facturas-wapsell">
          <h2 id="facturas-wapsell" className="ws-card__title">Facturas de Wapsell</h2>
          <ul>
            {status.facturas.map((f) => (
              <li key={f.id}>
                {formatDay(f.fecha)} · {formatMoney(f.monto)} ·{' '}
                <a className="ws-link ws-link--inline" href={`/panel/plan/factura/${f.id}`} download>Descargar {f.numero}</a>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {status && canChangePlan && !inApp ? (
        <section className="ws-card" aria-labelledby="cambiar-plan">
          <h2 id="cambiar-plan" className="ws-card__title">Cambiar de plan</h2>
          <p>
            Podés subir o bajar de plan cuando quieras. El cambio rige a mes vencido: desde tu próximo débito
            {paying ? '' : ' (o el 1.º del mes que viene si no pagás nada)'}.
          </p>
          <Form method="post" className="ws-form">
            <input type="hidden" name="intent" value="change-plan" />
            <fieldset className="ws-field">
              <legend className="ws-field__label">Plan</legend>
              {status.planes.map((p) => (
                <label key={p.id} className="ws-check">
                  <input
                    type="radio"
                    name="plan"
                    value={p.id}
                    defaultChecked={p.id === (status.planSiguiente?.plan ?? status.plan)}
                    onChange={() => setNextPlan(p.id)}
                    disabled={p.precioMensual === null}
                    required
                  />{' '}
                  {p.nombre} · {planPrice(p)}
                </label>
              ))}
            </fieldset>
            {nextPlan ? <BranchChoice status={status} plan={nextPlan} /> : null}
            <button className="ws-button ws-button--outline ws-button--auto" type="submit" disabled={busy}>
              Cambiar de plan
            </button>
          </Form>
        </section>
      ) : null}

      {status && !paying && !fullyGranted && !inApp ? (
        status.disponible ? (
          <section className="ws-card" aria-labelledby="elegir-plan">
            <h2 id="elegir-plan" className="ws-card__title">Elegí tu plan</h2>
            <p>
              Te llevamos a Mercado Pago para cargar la tarjeta de crédito o débito (Visa, Mastercard, Cordobesa y otras que acepte Mercado Pago). Wapsell no ve los datos de tu tarjeta.
              {status.conPrueba
                ? `Los primeros ${status.diasDePrueba} días son gratis; después se cobra el mismo día cada mes.`
                : 'Se cobra el mismo día cada mes.'}
            </p>
            <Form method="post" className="ws-form">
              <input type="hidden" name="intent" value="subscribe" />
              <fieldset className="ws-field">
                <legend className="ws-field__label">Plan</legend>
                {status.planes.map((p) => (
                  <label key={p.id} className="ws-check">
                    <input
                      type="radio"
                      name="plan"
                      value={p.id}
                      defaultChecked={p.id === (sub?.plan ?? status.plan)}
                      disabled={p.precioMensual === null}
                      required
                    />{' '}
                    {p.nombre} · {planPrice(p)}
                  </label>
                ))}
              </fieldset>
              <label className="ws-field">
                <span className="ws-field__label">Email de tu cuenta de Mercado Pago</span>
                <span className="ws-field__control">
                  <input name="email" type="email" required maxLength={254} defaultValue={sub?.emailPagador ?? ''} autoComplete="email" />
                </span>
              </label>
              <button className="ws-button ws-button--primary ws-button--auto" type="submit" disabled={busy}>
                {busy ? 'Abriendo Mercado Pago…' : status.conPrueba ? 'Cargar la tarjeta en Mercado Pago' : 'Pagar con Mercado Pago'}
              </button>
            </Form>
          </section>
        ) : (
          <p className="ws-notice">El pago del plan con débito automático todavía no está habilitado. Te avisamos cuando esté.</p>
        )
      ) : null}
    </div>
  );
}
