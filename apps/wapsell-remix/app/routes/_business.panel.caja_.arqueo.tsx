import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { useActionData, useLoaderData, useNavigation } from 'react-router';
import { PageHeader } from '~/components/panel/PageParts';
import { NonCashSummary } from '~/components/panel/NonCashSummary';
import { AuthorizeCard, CashNotice, CashResult, CloseCard, CountForm } from '~/components/panel/CashParts';
import { requireAuth } from '~/services/auth.server';
import { cashAction, loadCash } from '~/services/cash.server';
import { cashState, countsAlone, pendingAuthorization } from '~/utils/cash';

export const meta: MetaFunction = () => [{ title: 'Arqueo · Caja · Wapsell' }];
export const handle = { pageHeader: true };

export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  return data(await loadCash(token, { staff: true }));
}

export async function action(args: ActionFunctionArgs) {
  return cashAction(args);
}

/**
 * Caja · Arqueo: the blind count of the shift (D-CASH-17: the expected cash shows only after
 * counting), the authorization of a difference over the threshold, and the closing.
 */
export default function CashCountPage() {
  const { status, staff } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const busy = useNavigation().state === 'submitting';
  const state = cashState(status?.caja.estado);
  const candidates = staff.filter((user) => user.id !== status?.aperturaVigente?.usuarioId);
  const pendingCountId = pendingAuthorization(result) ?? status?.arqueoPendiente?.id ?? undefined;

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow={status?.caja.nombre ?? 'Caja'}
        title="Arqueo"
        lead="Contá el efectivo del cajón sin ver el esperado. Al registrar el arqueo se muestra la diferencia; después se cierra la caja."
        action={status ? <span className={`ws-chip ${state.tone} ws-chip--lg`}>{state.label}</span> : undefined}
      />
      {!status ? <p className="ws-alert" role="alert">No pudimos cargar la caja. Puede que tu rol no tenga acceso.</p> : null}
      <CashResult result={result} />

      {state.key === 'closed' && status ? (
        <CashNotice><b>La caja está cerrada.</b> El arqueo se hace con un turno abierto.</CashNotice>
      ) : null}

      {state.key === 'open' ? (
        <div className="ws-workspace">
          <CountForm candidates={candidates} alone={countsAlone(candidates)} busy={busy} />
          {status?.cobrosNoEfectivo ? (
            <aside className="ws-stack">
              <NonCashSummary summary={status.cobrosNoEfectivo} titleId="non-cash-title" />
            </aside>
          ) : null}
        </div>
      ) : null}

      {state.key === 'counted' ? (
        <>
          {pendingCountId ? <AuthorizeCard countId={pendingCountId} busy={busy} /> : null}
          <CloseCard busy={busy} />
          {status?.cobrosNoEfectivo ? <NonCashSummary summary={status.cobrosNoEfectivo} titleId="non-cash-title" /> : null}
        </>
      ) : null}
    </div>
  );
}
