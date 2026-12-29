import { randomUUID } from 'node:crypto';
import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { useActionData, useLoaderData, useNavigation, useSearchParams } from 'react-router';
import { Tag, UserRound } from 'lucide-react';
import { FilterBar, PageHeader, Pagination } from '~/components/panel/PageParts';
import { CashNotice, CashResult, MovementForm, MovementsTable } from '~/components/panel/CashParts';
import { requireAuth } from '~/services/auth.server';
import { cashAction, loadCash } from '~/services/cash.server';
import { cashState, filterMovements, movementFilterOptions, movementFilters, shiftTotals } from '~/utils/cash';
import { formatMoney } from '~/utils/format';
import { paginate } from '~/utils/panel-list';

export const meta: MetaFunction = () => [{ title: 'Movimientos · Caja · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  const filters = movementFilters(new URL(request.url).searchParams);
  // BR-CASH-031: one key per form shown, so a retried or double submit records the movement once.
  return data({ ...(await loadCash(token, { movements: true })), filters, movementKey: randomUUID() });
}

export async function action(args: ActionFunctionArgs) {
  return cashAction(args);
}

/** Caja · Movimientos: every movement of the current shift, manual movements and reversals (D-CASH-08). */
export default function CashMovementsPage() {
  const { status, movements, filters, movementKey } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state === 'submitting';
  const [params] = useSearchParams();
  const state = cashState(status?.caja.estado);
  const open = state.key === 'open';
  // The net and the reversal checks use the whole shift; the filters only choose the rows shown.
  const totals = shiftTotals(Number(status?.aperturaVigente?.montoInicial ?? 0), movements);
  const shown = filterMovements(movements, filters);
  const options = movementFilterOptions(movements);
  const page = paginate(shown, params.get('pagina'));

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
        <div className="ws-workspace">
          <section className="ws-card" aria-labelledby="movements-title">
            <div className="ws-card__head">
              <h2 id="movements-title" className="ws-card__title">Movimientos del turno</h2>
              <span className="ws-chip ws-chip--muted">Neto {formatMoney(totals.inflow - totals.outflow)}</span>
            </div>
            {movements.length > 0 ? (
              <FilterBar
                selects={[
                  { name: 'tipo', label: 'Tipo', icon: Tag, value: filters.tipo, options: options.types },
                  { name: 'usuario', label: 'Persona', icon: UserRound, value: filters.usuario, options: options.people },
                ]}
              />
            ) : null}
            {shown.length < movements.length ? (
              <p className="ws-field__hint">Coinciden {shown.length} de {movements.length} movimientos.</p>
            ) : null}
            <MovementsTable movements={page.rows} all={movements} canAct={open} busy={busy} showUser />
            <Pagination page={page} noun={page.total === 1 ? 'movimiento' : 'movimientos'} />
          </section>
          {open ? (
            <aside className="ws-stack">
              <MovementForm formKey={movements.length} idempotencyKey={movementKey} busy={busy} />
            </aside>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
