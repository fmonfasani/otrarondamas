import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useActionData, useLoaderData, useNavigation } from 'react-router';
import { PageHeader } from '~/components/panel/PageParts';
import { NonCashSummary } from '~/components/panel/NonCashSummary';
import {
  CashAlerts,
  CashResult,
  CashSettings,
  MovementsTable,
  OpenCard,
  ShiftKpis,
  ShiftStatusCard,
  ShiftSummaryCard,
} from '~/components/panel/CashParts';
import { requireAuth } from '~/services/auth.server';
import { cashAction, loadCash } from '~/services/cash.server';
import { cashState, currentShiftOwner, latestMovements, shiftTotals, type CashStatus } from '~/utils/cash';
import { formatDateTime, formatMoney } from '~/utils/format';

// The helpers stay importable from here (tests and other screens used this route as their home).
export {
  billsFromForm,
  canReverse,
  cashState,
  countsAlone,
  MOVEMENT_TYPES,
  BILL_DENOMINATIONS,
  pendingAuthorization,
  shiftTotals,
  type ShiftRow,
} from '~/utils/cash';

export const meta: MetaFunction = () => [{ title: 'Caja · Wapsell' }];
export const handle = { pageHeader: true };

/** Rows of «Movimientos del turno» on the summary; the tab Movimientos lists them all. */
const PREVIEW_ROWS = 6;

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return data(await loadCash(token, { movements: true, shifts: true }));
}

export async function action(args: ActionFunctionArgs) {
  return cashAction(args);
}

export function cashLead(stateKey: string, opening: CashStatus['aperturaVigente']): string {
  if (stateKey === 'open' && opening) {
    return `Abierta desde ${formatDateTime(opening.fechaApertura)} con ${formatMoney(opening.montoInicial)}. Registrá gastos y retiros, y hacé el arqueo al cambiar de turno.`;
  }
  if (stateKey === 'counted') return 'El arqueo del turno ya está registrado. Falta cerrar la caja.';
  return 'La caja está cerrada. Abrila con el efectivo inicial para empezar a cobrar en efectivo.';
}

/** Caja · summary tab (marco estándar): the shift's state, KPIs, last movements and the next step. */
export default function CashPage() {
  const { status, movements, shifts } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state === 'submitting';

  if (!status) {
    return (
      <div className="ws-page ws-page--wide">
        <PageHeader eyebrow="Caja" title="Caja" />
        <p className="ws-alert" role="alert">No pudimos cargar la caja. Puede que tu rol no tenga acceso.</p>
      </div>
    );
  }

  const state = cashState(status.caja.estado);
  const opening = status.aperturaVigente;
  const totals = shiftTotals(Number(opening?.montoInicial ?? 0), movements);

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow={status.caja.nombre}
        title="Caja"
        lead={cashLead(state.key, opening)}
        action={<span className={`ws-chip ${state.tone} ws-chip--lg`}>{state.label}</span>}
      />

      {opening ? <ShiftKpis opening={opening} totals={totals} movements={movements.length} ventas={status.ventasTurno} /> : null}
      <CashAlerts status={status} />
      <CashResult result={result} />

      {state.key === 'closed' ? <OpenCard fondoFijo={status.caja.fondoFijo} busy={busy} montoSugerido={status.montoSugerido} /> : null}

      {opening ? (
        <>
          <ShiftStatusCard status={status} owner={currentShiftOwner(shifts)} />
          <div className="ws-workspace">
            <section className="ws-card" aria-labelledby="movements-title">
              <div className="ws-card__head">
                <h2 id="movements-title" className="ws-card__title">Movimientos del turno</h2>
                <Link className="ws-link" to="/panel/caja/movimientos">Ver todos</Link>
              </div>
              <MovementsTable movements={latestMovements(movements, PREVIEW_ROWS)} all={movements} canAct={false} busy={busy} />
            </section>
            <aside className="ws-stack">
              <ShiftSummaryCard stateKey={state.key} totals={totals} />
              {status.cobrosNoEfectivo ? <NonCashSummary summary={status.cobrosNoEfectivo} titleId="non-cash-title" /> : null}
            </aside>
          </div>
        </>
      ) : null}

      <CashSettings status={status} busy={busy} />
    </div>
  );
}
