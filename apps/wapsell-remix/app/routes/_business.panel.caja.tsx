import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { ArrowDownCircle, ArrowUpCircle, Banknote, ListChecks, Wallet } from 'lucide-react';
import { KpiCards, PageHeader, StatusPill } from '~/components/panel/PageParts';
import { NonCashSummary, type NonCashSummaryData } from '~/components/panel/NonCashSummary';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest, settle } from '~/services/api.server';
import { formatDateTime, formatMoney, parseArsNumber } from '~/utils/format';

export const meta: MetaFunction = () => [{ title: 'Caja · Wapsell' }];
export const handle = { pageHeader: true };

interface CashStatus {
  caja: {
    nombre: string;
    estado: 'ABIERTA' | 'EN_ARQUEO' | 'CERRADA';
    fondoFijo: string;
    /** D-CASH-02: the business's own difference threshold (5000 by default). */
    umbralDiferencia?: string;
    /** D-CASH-21: hour (0-23) at which the business day starts. */
    inicioDiaHora?: number;
  };
  aperturaVigente: { montoInicial: string; fechaApertura: string; usuarioId: string } | null;
  /** Last count over the threshold still waiting for an authorization (additive field). */
  arqueoPendiente?: { id: string; diferencia: string } | null;
  /** Alerts about the shifts (never about people, D-CASH-20). Additive field. */
  alertas?: Array<{ codigo: string; mensaje: string }>;
  /** BR-CASH-045: the open shift's transfer and QR payments, information only (additive field). */
  cobrosNoEfectivo?: NonCashSummaryData | null;
}
interface Movement {
  id: string;
  tipo: string;
  monto: string;
  descripcion: string | null;
  createdAt: string;
  /** D-CASH-08: set when this movement reverses another one. */
  revierteMovimientoId?: string | null;
}
/** D-CASH-15: one row of GET /caja/turnos (the API already filters by role). */
export interface ShiftRow {
  id: string;
  /** D-CASH-21: the business day the shift belongs to (YYYY-MM-DD). */
  diaNegocio?: string;
  abiertoPor: string | null;
  montoInicial: string;
  fechaApertura: string;
  fechaCierre: string | null;
  montoFinal: string | null;
  ultimoArqueo: {
    efectivoEsperado: string;
    efectivoContado: string;
    diferencia: string;
    /** BR-CASH-041: the last count was done by one person alone. */
    sinRelevo?: boolean;
  } | null;
  movimientos: number;
}
interface StaffUser {
  id: string;
  nombre: string;
  /** D-CASH-05: whether the person already created their cash PIN. */
  tienePin?: boolean;
  /** BR-CASH-041: whether the person may open the register, so they can relieve whoever counts. */
  puedeAbrirCaja?: boolean;
}
interface CashCount {
  id: string;
  efectivoEsperado: string;
  efectivoContado: string;
  diferencia: string;
}
/** POST /caja/arqueo answers the stored count plus whether the difference needs an authorization. */
interface CashCountAnswer {
  arqueo: CashCount;
  requiereAutorizacion: boolean;
}

/**
 * After a shift count the API leaves the register EN_ARQUEO (the opening is still current) and
 * only accepts closing it; it is neither open for movements nor closed for a new opening.
 */
export function cashState(estado: string | undefined) {
  if (estado === 'ABIERTA') return { key: 'open', label: 'Abierta', tone: 'ws-chip--success' } as const;
  if (estado === 'EN_ARQUEO') return { key: 'counted', label: 'En arqueo', tone: 'ws-chip--warning' } as const;
  return { key: 'closed', label: 'Cerrada', tone: 'ws-chip--muted' } as const;
}

/** Manual movement types accepted by POST /caja/movimientos (RegisterMovementDto). */
export const MOVEMENT_TYPES = [
  { value: 'Ingreso', label: 'Ingreso de efectivo' },
  { value: 'Egreso', label: 'Egreso' },
  { value: 'Gasto', label: 'Gasto' },
  { value: 'Retiro', label: 'Retiro' },
];
/** D-CASH-08: manual movements can be reversed once; a reversal is not reversed again. */
export function canReverse(movement: Movement, movements: ReadonlyArray<Movement>): boolean {
  if (!MOVEMENT_TYPES.some((type) => type.value === movement.tipo)) return false;
  if (movement.revierteMovimientoId) return false;
  return !movements.some((other) => other.revierteMovimientoId === movement.id);
}

/** D-CASH-11: Argentine bills offered for the optional count by denomination. */
export const BILL_DENOMINATIONS = [20000, 10000, 2000, 1000, 500, 200, 100, 50, 20, 10] as const;

/** Lines of the optional count by denomination (fields `billete_<value>`), and their total. */
export function billsFromForm(form: { get(name: string): FormDataEntryValue | null }) {
  const lines: Array<{ denominacion: number; cantidad: number }> = [];
  for (const denominacion of BILL_DENOMINATIONS) {
    const raw = String(form.get(`billete_${denominacion}`) ?? '').trim();
    if (!raw) continue;
    const cantidad = Number(raw);
    if (!Number.isInteger(cantidad) || cantidad < 0) return { error: true as const, lines: [], total: 0 };
    if (cantidad > 0) lines.push({ denominacion, cantidad });
  }
  const total = lines.reduce((sum, line) => sum + line.denominacion * line.cantidad, 0);
  return { error: false as const, lines, total };
}
/**
 * Cash that leaves the drawer; a cash refund (Devolucion) and a supplier paid in cash
 * (PagoProveedor, D-CASH-23) are also outflows, as the API counts them.
 */
const OUTFLOWS = new Set(['Egreso', 'Gasto', 'Retiro', 'Devolucion', 'PagoProveedor']);
const REASON_REQUIRED = new Set(['Egreso', 'Gasto', 'Retiro']);

/** The shift's numbers for the cards: what came in, what went out, and the cash the drawer should hold. */
export function shiftTotals(initial: number, movements: ReadonlyArray<{ tipo: string; monto: string }>) {
  let inflow = 0;
  let outflow = 0;
  for (const movement of movements) {
    const value = Number(movement.monto) || 0;
    if (OUTFLOWS.has(movement.tipo)) outflow += value;
    else inflow += value;
  }
  return { inflow, outflow, expected: initial + inflow - outflow };
}

/** The count still waiting for an authorization, from the last action answer (the API does not list it yet). */
export function pendingAuthorization(result: { requiereAutorizacion?: boolean; count?: { id?: string }; pendingCountId?: string } | undefined) {
  if (!result) return undefined;
  if (result.pendingCountId) return result.pendingCountId;
  return result.requiereAutorizacion ? result.count?.id : undefined;
}

function cashLead(stateKey: string, opening: CashStatus['aperturaVigente']): string {
  if (stateKey === 'open' && opening) {
    return `Abierta desde ${formatDateTime(opening.fechaApertura)} con ${formatMoney(opening.montoInicial)}. Registrá gastos y retiros, y hacé el arqueo al cambiar de turno.`;
  }
  if (stateKey === 'counted') return 'El arqueo del turno ya está registrado. Falta cerrar la caja.';
  return 'La caja está cerrada. Abrila con el efectivo inicial para empezar a cobrar en efectivo.';
}

/**
 * BR-CASH-041 (D-CASH-22): with nobody else in the team who may open the register, whoever counts
 * does it alone, without someone receiving the shift nor a PIN.
 */
export function countsAlone(candidates: StaffUser[]): boolean {
  return candidates.every((user) => user.puedeAbrirCaja === false);
}

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const status = await settle(apiRequest<CashStatus>(token, '/caja/estado'));
  const open = status?.caja.estado === 'ABIERTA';
  const [movements, staff, shifts] = await Promise.all([
    open ? settle(apiRequest<Movement[]>(token, '/caja/movimientos')) : Promise.resolve([] as Movement[]),
    open ? settle(apiRequest<StaffUser[]>(token, '/caja/turno/candidatos')) : Promise.resolve([] as StaffUser[]),
    status ? settle(apiRequest<ShiftRow[]>(token, '/caja/turnos')) : Promise.resolve([] as ShiftRow[]),
  ]);
  return data({ status, movements: movements ?? [], staff: staff ?? [], shifts: shifts ?? [] });
}

type ActionData = {
  ok: boolean;
  message: string;
  count?: CashCount;
  requiereAutorizacion?: boolean;
  /** Count whose difference still waits for an authorization (kept so a failed attempt can be retried). */
  pendingCountId?: string;
};

const amount = (value: FormDataEntryValue | null) => parseArsNumber(value) ?? Number.NaN;

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const form = await request.formData();
  const intent = form.get('intent');
  try {
    switch (intent) {
      case 'open': {
        const montoInicial = amount(form.get('montoInicial'));
        if (!(montoInicial >= 0)) return data<ActionData>({ ok: false, message: 'Ingresá el monto inicial (puede ser 0).' }, { status: 400 });
        await apiRequest(token, '/caja/apertura', { method: 'POST', body: JSON.stringify({ montoInicial }) });
        return data<ActionData>({ ok: true, message: 'Caja abierta.' });
      }
      case 'movement': {
        const monto = amount(form.get('monto'));
        const tipo = String(form.get('tipo') ?? '');
        const descripcion = String(form.get('descripcion') ?? '').trim();
        if (!(monto > 0)) return data<ActionData>({ ok: false, message: 'Ingresa un monto mayor a cero.' }, { status: 400 });
        // VAL-CASH-05: the API asks the same; checking here saves the round trip.
        if (REASON_REQUIRED.has(tipo) && descripcion.length < 3) {
          return data<ActionData>(
            { ok: false, message: 'La descripción es obligatoria en Gasto, Egreso y Retiro (al menos 3 caracteres).' },
            { status: 400 },
          );
        }
        await apiRequest(token, '/caja/movimientos', {
          method: 'POST',
          body: JSON.stringify({ tipo, monto, ...(descripcion ? { descripcion } : {}) }),
        });
        return data<ActionData>({ ok: true, message: 'Movimiento registrado.' });
      }
      case 'count': {
        const bills = billsFromForm(form);
        if (bills.error) return data<ActionData>({ ok: false, message: 'Las cantidades de billetes tienen que ser números enteros.' }, { status: 400 });
        const typed = String(form.get('efectivoContado') ?? '').trim();
        // D-CASH-11: with a count by bill the total may be left empty; if both are typed they must match.
        const efectivoContado = typed ? amount(typed) : bills.lines.length ? bills.total : Number.NaN;
        if (bills.lines.length && efectivoContado !== bills.total) {
          return data<ActionData>({ ok: false, message: `El detalle por billete suma ${formatMoney(bills.total)} y no coincide con el efectivo contado.` }, { status: 400 });
        }
        if (form.get('sinRelevo') === 'true') {
          if (!(efectivoContado >= 0)) {
            return data<ActionData>({ ok: false, message: 'Ingresa el efectivo contado.' }, { status: 400 });
          }
          const motivoSinRelevo = String(form.get('motivoSinRelevo') ?? '').trim();
          if (motivoSinRelevo && motivoSinRelevo.length < 3) {
            return data<ActionData>({ ok: false, message: 'El motivo tiene que tener al menos 3 caracteres.' }, { status: 400 });
          }
          const answer = await apiRequest<CashCountAnswer>(token, '/caja/arqueo', {
            method: 'POST',
            body: JSON.stringify({
              sinRelevo: true,
              efectivoContado,
              ...(motivoSinRelevo ? { motivoSinRelevo } : {}),
              ...(bills.lines.length ? { detalleBilletes: bills.lines } : {}),
            }),
          });
          return data<ActionData>({
            ok: true,
            message: 'Arqueo registrado sin relevo. Ya podés cerrar la caja.',
            count: answer.arqueo,
            requiereAutorizacion: answer.requiereAutorizacion,
          });
        }
        const usuarioEntranteId = String(form.get('usuarioEntranteId') ?? '');
        // D-CASH-05: typed by whoever receives the cash.
        const pinEntrante = String(form.get('pinEntrante') ?? '');
        if (!/^\d{4}$/.test(pinEntrante)) {
          return data<ActionData>({ ok: false, message: 'Quien recibe la caja tiene que escribir su PIN de 4 números.' }, { status: 400 });
        }
        if (!(efectivoContado >= 0) || !usuarioEntranteId) {
          return data<ActionData>({ ok: false, message: 'Elige quién recibe el turno e ingresa el efectivo contado.' }, { status: 400 });
        }
        const answer = await apiRequest<CashCountAnswer>(token, '/caja/arqueo', {
          method: 'POST',
          body: JSON.stringify({ usuarioEntranteId, efectivoContado, pinEntrante, ...(bills.lines.length ? { detalleBilletes: bills.lines } : {}) }),
        });
        return data<ActionData>({
          ok: true,
          message: 'Arqueo registrado.',
          count: answer.arqueo,
          requiereAutorizacion: answer.requiereAutorizacion,
        });
      }
      case 'authorize': {
        // D-06: the person who authorizes types their own credentials; they are sent once and never echoed back.
        const arqueoId = String(form.get('arqueoId') ?? '');
        const email = String(form.get('email') ?? '').trim();
        const password = String(form.get('password') ?? '');
        const motivo = String(form.get('motivo') ?? '').trim();
        // D-CASH-04: the same person may authorize the difference or reject it (with a reason).
        const reject = form.get('decision') === 'reject';
        if (reject && motivo.length < 3) {
          return data<ActionData>(
            { ok: false, message: 'Para rechazar la diferencia escribí el motivo.', pendingCountId: arqueoId || undefined },
            { status: 400 },
          );
        }
        if (!arqueoId || !email || !password) {
          return data<ActionData>(
            { ok: false, message: 'Ingresá el email y la contraseña de quien autoriza.', pendingCountId: arqueoId || undefined },
            { status: 400 },
          );
        }
        try {
          await apiRequest(token, `/caja/arqueo/${encodeURIComponent(arqueoId)}/${reject ? 'rechazar' : 'autorizar'}`, {
            method: 'PATCH',
            body: JSON.stringify({ email, password, ...(motivo ? { motivo } : {}) }),
          });
        } catch (error) {
          if (error instanceof ApiError) {
            return data<ActionData>({ ok: false, message: error.message, pendingCountId: arqueoId }, { status: error.status });
          }
          throw error;
        }
        return data<ActionData>({
          ok: true,
          message: reject
            ? 'Diferencia rechazada. La caja vuelve a estar abierta: revisá y volvé a contar.'
            : 'Diferencia autorizada. Ya podés cerrar la caja.',
        });
      }
      case 'reverse': {
        const movementId = String(form.get('movimientoId') ?? '');
        const motivo = String(form.get('motivo') ?? '').trim();
        if (!movementId || motivo.length < 3) {
          return data<ActionData>({ ok: false, message: 'Para revertir un movimiento escribí el motivo.' }, { status: 400 });
        }
        await apiRequest(token, `/caja/movimientos/${encodeURIComponent(movementId)}/revertir`, {
          method: 'POST',
          body: JSON.stringify({ motivo }),
        });
        return data<ActionData>({ ok: true, message: 'Movimiento revertido.' });
      }
      case 'settings': {
        const umbralDiferencia = amount(form.get('umbralDiferencia'));
        const inicioDiaHora = Number(form.get('inicioDiaHora') ?? 0);
        const fondoFijo = amount(form.get('fondoFijo'));
        if (!(fondoFijo >= 0)) {
          return data<ActionData>({ ok: false, message: 'Ingresá un fondo fijo válido (puede ser 0).' }, { status: 400 });
        }
        if (!(umbralDiferencia >= 0)) {
          return data<ActionData>({ ok: false, message: 'Ingresá un tope válido (puede ser 0).' }, { status: 400 });
        }
        if (!Number.isInteger(inicioDiaHora) || inicioDiaHora < 0 || inicioDiaHora > 23) {
          return data<ActionData>({ ok: false, message: 'Elegí la hora en que empieza el día.' }, { status: 400 });
        }
        await apiRequest(token, '/caja/configuracion', { method: 'PUT', body: JSON.stringify({ umbralDiferencia, inicioDiaHora, fondoFijo }) });
        return data<ActionData>({ ok: true, message: 'Configuración de caja guardada.' });
      }
      case 'close':
        await apiRequest(token, '/caja/cierre', { method: 'POST' });
        return data<ActionData>({ ok: true, message: 'Caja cerrada.' });
      default:
        return data<ActionData>({ ok: false, message: 'Acción desconocida.' }, { status: 400 });
    }
  } catch (error) {
    if (error instanceof ApiError) return data<ActionData>({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
}

/** Cash register: open → manual movements → shift count (arqueo) → close (GET/POST /caja/*). */
export default function CashPage() {
  const { status, movements, staff, shifts } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const busy = navigation.state === 'submitting';

  if (!status) {
    return (
      <div className="ws-page ws-page--wide">
        <PageHeader eyebrow="Caja" title="Caja" />
        <p className="ws-alert" role="alert">No pudimos cargar la caja. Puede que tu rol no tenga acceso.</p>
      </div>
    );
  }

  const state = cashState(status.caja.estado);
  const open = state.key === 'open';
  const opening = status.aperturaVigente;
  const outgoing = opening?.usuarioId;
  const candidates = staff.filter((user) => user.id !== outgoing);
  const alone = countsAlone(candidates);
  const totals = shiftTotals(Number(opening?.montoInicial ?? 0), movements);
  const total = totals.inflow - totals.outflow;
  const pendingCountId = pendingAuthorization(result) ?? status.arqueoPendiente?.id ?? undefined;

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow={status.caja.nombre}
        title="Caja"
        lead={cashLead(state.key, opening)}
        action={<span className={`ws-chip ${state.tone} ws-chip--lg`}>{state.label}</span>}
      />

      {open && opening ? (
        <KpiCards
          label="El turno"
          items={[
            { icon: Wallet, tone: 'blue', value: formatMoney(opening.montoInicial), label: 'Monto inicial' },
            { icon: ArrowDownCircle, tone: 'green', value: formatMoney(totals.inflow), label: 'Ingresos', note: 'ventas en efectivo e ingresos' },
            { icon: ArrowUpCircle, tone: 'red', value: formatMoney(totals.outflow), label: 'Egresos', note: 'gastos, retiros, egresos y devoluciones' },
            // D-CASH-17 (Owner, 2026-12-15): blind count — the expected cash shows only after counting.
            { icon: Banknote, tone: 'yellow', value: '—', label: 'Efectivo esperado', note: 'se ve después de contar' },
            { icon: ListChecks, tone: 'neutral', value: movements.length, label: 'Movimientos' },
          ]}
        />
      ) : null}

      {(status.alertas ?? []).map((alert) => (
        <p key={alert.codigo} className="ws-alert" role="status">
          {alert.mensaje}
        </p>
      ))}

      {result && (
        <p className={result.ok ? 'ws-success-note' : 'ws-alert'} role={result.ok ? 'status' : 'alert'}>
          {result.message}
          {result.count &&
            ` Esperado ${formatMoney(result.count.efectivoEsperado)}, contado ${formatMoney(result.count.efectivoContado)}, diferencia ${formatMoney(result.count.diferencia)}.`}
          {result.requiereAutorizacion && ' La diferencia supera el límite: hace falta una autorización para cerrar la caja.'}
        </p>
      )}

      {opening && status.cobrosNoEfectivo ? (
        <NonCashSummary summary={status.cobrosNoEfectivo} titleId="non-cash-title" />
      ) : null}

      {state.key === 'counted' && pendingCountId && (
        <section className="ws-card" aria-labelledby="authorize-title">
          <h2 id="authorize-title" className="ws-card__title">Autorizar o rechazar la diferencia</h2>
          <p className="ws-page__lead">
            La diferencia supera el tope del negocio. Otra persona con permiso (no quien contó) la autoriza o la rechaza con su propio email y contraseña. Si la rechaza, hay que volver a contar.
          </p>
          <Form method="post" className="ws-form" autoComplete="off">
            <input type="hidden" name="intent" value="authorize" />
            <input type="hidden" name="arqueoId" value={pendingCountId} />
            <label className="ws-field">
              <span className="ws-field__label">Email de quien autoriza</span>
              <span className="ws-field__control"><input name="email" type="email" required autoComplete="off" /></span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Contraseña de quien autoriza</span>
              <span className="ws-field__control"><input name="password" type="password" required autoComplete="new-password" /></span>
            </label>
            <label className="ws-field">
              <span className="ws-field__label">Motivo (obligatorio para rechazar)</span>
              <span className="ws-field__control"><input name="motivo" maxLength={200} /></span>
            </label>
            <div className="ws-row">
              <button name="decision" value="authorize" className="ws-button ws-button--primary ws-button--auto" disabled={busy}>Autorizar</button>
              <button name="decision" value="reject" className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Rechazar</button>
            </div>
          </Form>
        </section>
      )}

      {state.key === 'counted' && (
        <section className="ws-card" aria-labelledby="close-title">
          <h2 id="close-title" className="ws-card__title">Cerrar caja</h2>
          <p className="ws-page__lead">Cerrá la caja para terminar el día. Después se puede volver a abrir con un monto inicial nuevo.</p>
          <Form method="post">
            <input type="hidden" name="intent" value="close" />
            <button className="ws-button ws-button--primary ws-button--auto" disabled={busy}>Cerrar caja</button>
          </Form>
        </section>
      )}

      {state.key === 'closed' && (
        <section className="ws-card" aria-labelledby="open-title">
          <h2 id="open-title" className="ws-card__title">Abrir caja</h2>
          <Form method="post" className="ws-form ws-form--inline">
            <input type="hidden" name="intent" value="open" />
            <label className="ws-field">
              <span className="ws-field__label">Monto inicial</span>
              <span className="ws-field__control">
                <input name="montoInicial" inputMode="decimal" required placeholder={String(Number(status.caja.fondoFijo) || '')} />
              </span>
            </label>
            <button className="ws-button ws-button--primary" disabled={busy}>Abrir caja</button>
          </Form>
        </section>
      )}

      {open && (
        <div className="ws-columns">
          <section className="ws-card" aria-labelledby="movements-title">
            <div className="ws-card__head">
              <h2 id="movements-title" className="ws-card__title">Movimientos del turno</h2>
              <span className="ws-chip ws-chip--muted">Neto {formatMoney(total)}</span>
            </div>
            {movements.length === 0 ? (
              <div className="ws-empty"><b>Sin movimientos todavía.</b> Las ventas en efectivo y los movimientos manuales aparecen acá.</div>
            ) : (
              <div className="ws-table-wrap">
                <table className="ws-table ws-table--list">
                  <thead>
                    <tr>
                      <th>Hora</th>
                      <th>Tipo</th>
                      <th>Descripción</th>
                      <th className="is-num">Monto</th>
                      <th><span className="ws-sr-only">Acciones</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {movements.map((movement) => {
                      const out = OUTFLOWS.has(movement.tipo);
                      return (
                        <tr key={movement.id}>
                          <td>{formatDateTime(movement.createdAt)}</td>
                          <td>
                            <StatusPill tone={out ? 'danger' : 'success'}>{movement.tipo}</StatusPill>
                          </td>
                          <td>{movement.descripcion ?? '—'}</td>
                          <td className="is-num ws-table__strong">
                            {out ? '−' : '+'}
                            {formatMoney(movement.monto)}
                          </td>
                          <td>
                            {canReverse(movement, movements) && (
                              <details>
                                <summary>Revertir</summary>
                                <Form method="post" className="ws-form">
                                  <input type="hidden" name="intent" value="reverse" />
                                  <input type="hidden" name="movimientoId" value={movement.id} />
                                  <label className="ws-field">
                                    <span className="ws-field__label">Motivo</span>
                                    <span className="ws-field__control"><input name="motivo" required minLength={3} maxLength={200} /></span>
                                  </label>
                                  <button className="ws-button ws-button--outline ws-button--auto" disabled={busy}>Revertir movimiento</button>
                                </Form>
                              </details>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <aside className="ws-stack">
            <section className="ws-card" aria-labelledby="movement-title">
              <h2 id="movement-title" className="ws-card__title">Registrar movimiento</h2>
              {/* Re-keyed after each new movement so the fields start empty again. */}
              <Form key={movements.length} method="post" className="ws-form">
                <input type="hidden" name="intent" value="movement" />
                <label className="ws-field">
                  <span className="ws-field__label">Tipo</span>
                  <span className="ws-field__control">
                    <select name="tipo" defaultValue="Gasto">
                      {MOVEMENT_TYPES.map((type) => <option key={type.value} value={type.value}>{type.label}</option>)}
                    </select>
                  </span>
                </label>
                <label className="ws-field">
                  <span className="ws-field__label">Monto</span>
                  <span className="ws-field__control"><input name="monto" inputMode="decimal" required /></span>
                </label>
                <label className="ws-field">
                  <span className="ws-field__label">Descripción (obligatoria en Gasto, Egreso y Retiro)</span>
                  <span className="ws-field__control"><input name="descripcion" maxLength={200} /></span>
                </label>
                <button className="ws-button ws-button--primary" disabled={busy}>Registrar</button>
              </Form>
            </section>

            <section className="ws-card" aria-labelledby="count-title">
              <h2 id="count-title" className="ws-card__title">Arqueo y cambio de turno</h2>
              <Form method="post" className="ws-form">
                <input type="hidden" name="intent" value="count" />
                {alone ? (
                  <>
                    <input type="hidden" name="sinRelevo" value="true" />
                    <p className="ws-page__lead">
                      No hay otra persona del equipo que pueda recibir la caja, así que contás y cerrás vos. El arqueo queda marcado «sin relevo».
                    </p>
                  </>
                ) : (
                  <label className="ws-field">
                    <span className="ws-field__label">Recibe el turno</span>
                    <span className="ws-field__control">
                      <select name="usuarioEntranteId" required>
                        {candidates.map((user) => (
                          <option key={user.id} value={user.id} disabled={user.tienePin === false}>
                            {user.nombre}{user.tienePin === false ? ' (sin PIN de caja)' : ''}
                          </option>
                        ))}
                      </select>
                    </span>
                  </label>
                )}
                <label className="ws-field">
                  <span className="ws-field__label">Efectivo contado</span>
                  <span className="ws-field__control"><input name="efectivoContado" inputMode="decimal" /></span>
                </label>
                {alone ? (
                  <label className="ws-field">
                    <span className="ws-field__label">Motivo de la diferencia</span>
                    <span className="ws-field__control"><input name="motivoSinRelevo" maxLength={200} /></span>
                    <span className="ws-field__hint">Obligatorio si la diferencia supera el tope de la caja.</span>
                  </label>
                ) : (
                  <label className="ws-field">
                    <span className="ws-field__label">PIN de quien recibe (lo escribe esa persona)</span>
                    <span className="ws-field__control">
                      <input name="pinEntrante" type="password" inputMode="numeric" pattern="[0-9]{4}" maxLength={4} required autoComplete="off" />
                    </span>
                  </label>
                )}
                <details>
                  <summary>Contar por billete (opcional)</summary>
                  <p className="ws-field__hint">Si completás los billetes podés dejar vacío el total: se calcula solo.</p>
                  {BILL_DENOMINATIONS.map((value) => (
                    <label key={value} className="ws-field">
                      <span className="ws-field__label">Billetes de {formatMoney(value)}</span>
                      <span className="ws-field__control"><input name={`billete_${value}`} inputMode="numeric" /></span>
                    </label>
                  ))}
                </details>
                <p className="ws-field__hint">Contá el efectivo sin mirar el esperado: lo vas a ver después de registrar el arqueo.</p>
                <button className="ws-button ws-button--outline" disabled={busy}>Registrar arqueo</button>
              </Form>
            </section>
          </aside>
        </div>
      )}
      <section className="ws-card" aria-labelledby="history-title">
        <h2 id="history-title" className="ws-card__title">Turnos anteriores</h2>
        {shifts.length === 0 ? (
          <div className="ws-empty"><b>Todavía no hay turnos para mostrar.</b></div>
        ) : (
          <div className="ws-table-wrap">
            <table className="ws-table ws-table--list">
              <thead>
                <tr>
                  <th>Día</th>
                  <th>Apertura</th>
                  <th>Cierre</th>
                  <th>Abrió</th>
                  <th className="is-num">Inicial</th>
                  <th className="is-num">Contado</th>
                  <th className="is-num">Diferencia</th>
                  <th className="is-num">Movimientos</th>
                </tr>
              </thead>
              <tbody>
                {shifts.map((shift) => (
                  <tr key={shift.id}>
                    <td>{shift.diaNegocio ?? '—'}</td>
                    <td><Link className="ws-link" to={`/panel/caja/turnos/${shift.id}`}>{formatDateTime(shift.fechaApertura)}</Link></td>
                    <td>{shift.fechaCierre ? formatDateTime(shift.fechaCierre) : <StatusPill tone="success">En curso</StatusPill>}</td>
                    <td>{shift.abiertoPor ?? '—'}</td>
                    <td className="is-num">{formatMoney(shift.montoInicial)}</td>
                    <td className="is-num">{shift.ultimoArqueo ? formatMoney(shift.ultimoArqueo.efectivoContado) : '—'}</td>
                    <td className="is-num">
                      {shift.ultimoArqueo ? formatMoney(shift.ultimoArqueo.diferencia) : '—'}
                      {shift.ultimoArqueo?.sinRelevo ? <> <StatusPill tone="secondary">Sin relevo</StatusPill></> : null}
                    </td>
                    <td className="is-num">{shift.movimientos}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <details className="ws-card">
        <summary className="ws-card__title">Configuración de caja</summary>
        <p className="ws-page__lead">
          Tope de diferencia: si al contar la caja la diferencia supera este monto, alguien con permiso tiene que autorizarla o rechazarla. Fondo fijo: el monto que se sugiere al abrir la caja.
          Esta configuración la cambian el dueño y el administrador.
        </p>
        <Form method="post" className="ws-form ws-form--inline">
          <input type="hidden" name="intent" value="settings" />
          <label className="ws-field">
            <span className="ws-field__label">Tope en pesos</span>
            <span className="ws-field__control">
              <input name="umbralDiferencia" inputMode="decimal" required defaultValue={String(Number(status.caja.umbralDiferencia ?? 5000))} />
            </span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">Fondo fijo (monto sugerido al abrir)</span>
            <span className="ws-field__control">
              <input name="fondoFijo" inputMode="decimal" required defaultValue={String(Number(status.caja.fondoFijo) || 0)} />
            </span>
          </label>
          <label className="ws-field">
            <span className="ws-field__label">El día del negocio empieza a las</span>
            <span className="ws-field__control">
              <select name="inicioDiaHora" defaultValue={String(status.caja.inicioDiaHora ?? 0)}>
                {Array.from({ length: 24 }, (_, hour) => (
                  <option key={hour} value={hour}>{String(hour).padStart(2, '0')}:00</option>
                ))}
              </select>
            </span>
          </label>
          <button className="ws-button ws-button--outline" disabled={busy}>Guardar</button>
        </Form>
      </details>
    </div>
  );
}
