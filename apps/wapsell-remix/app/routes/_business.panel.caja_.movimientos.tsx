import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { useActionData, useLoaderData, useNavigation } from 'react-router';
import { PageHeader } from '~/components/panel/PageParts';
import { CashNotice, CashResult, MovementForm, MovementsTable } from '~/components/panel/CashParts';
import { requireAuth } from '~/services/auth.server';
import { cashAction, loadCash } from '~/services/cash.server';
import { cashState, shiftTotals } from '~/utils/cash';
import { formatMoney } from '~/utils/format';

export const meta: MetaFunction = () => [{ title: 'Movimientos · Caja · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return data(await loadCash(token, { movements: true }));
}

export async function action(args: ActionFunctionArgs) {
  return cashAction(args);
}

/** Caja · Movimientos: every movement of the current shift, manual movements and reversals (D-CASH-08). */
export default function CashMovementsPage() {
  const { status, movements } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state === 'submitting';
  const state = cashState(status?.caja.estado);
  const open = state.key === 'open';
  const totals = shiftTotals(Number(status?.aperturaVigente?.montoInicial ?? 0), movements);

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow={status?.caja.nombre ?? 'Caja'}
        title="Movimientos"
        lead="Las ventas en efectivo, los ingresos, gastos, retiros y devoluciones del turno en curso."
        action={status ? <span className={`ws-chip ${state.tone} ws-chip--lg`}>{state.label}</span> : undefined}
      />
      {!status ? <p className="ws-alert" role="alert">No pudimos cargar la caja. Puede que tu rol no tenga acceso.</p> : null}
      <CashResult result={result} />

      {status && !status.aperturaVigente ? (
        <CashNotice><b>La caja está cerrada.</b> Los movimientos aparecen cuando se abre un turno.</CashNotice>
      ) : null}

      {status?.aperturaVigente ? (
        <div className="ws-columns">
          <section className="ws-card" aria-labelledby="movements-title">
            <div className="ws-card__head">
              <h2 id="movements-title" className="ws-card__title">Movimientos del turno</h2>
              <span className="ws-chip ws-chip--muted">Neto {formatMoney(totals.inflow - totals.outflow)}</span>
            </div>
            <MovementsTable movements={movements} all={movements} canAct={open} busy={busy} />
          </section>
          {open ? (
            <aside className="ws-stack">
              <MovementForm formKey={movements.length} busy={busy} />
            </aside>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
