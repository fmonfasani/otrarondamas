import { useEffect } from 'react';
import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useActionData, useLoaderData, useNavigation, useRevalidator } from 'react-router';
import { PageHeader, ResultNote } from '~/components/panel/PageParts';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { TransferList } from '~/components/panel/TransferList';
import { answerTransfer } from '~/services/transfers.server';
import type { PendingTransfer } from '~/utils/transferencia';

export const meta: MetaFunction = () => [{ title: 'Transferencias · Wapsell' }];
export const handle = { pageHeader: true };

/**
 * D-PAY-24/27 (SPEC-PAY-001 §37.5) — the transfers customers said they made, each within its 30
 * minutes. The team checks the business's bank account and answers: «Me llegó» makes the order,
 * paid and accepted; «No me llegó» closes it without an order. Seeing them is seeing orders;
 * answering is accepting them (the API checks both).
 */
export async function loader({ request }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  try {
    const transfers = await apiRequest<PendingTransfer[]>(token, '/cobros/transferencias');
    return data({ transfers, denied: false, error: null as string | null, now: Date.now() });
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    return data({
      transfers: [] as PendingTransfer[],
      denied: error.status === 403,
      error: error.status === 403 ? null : 'No pudimos cargar las transferencias. Probá de nuevo.',
      now: Date.now(),
    });
  }
}

export async function action({ request }: ActionFunctionArgs) {
  const token = await requireAuth(request);
  const result = await answerTransfer(token, await request.formData());
  return data(result, { status: result.status });
}

export default function TransfersPage() {
  const { transfers, denied, error, now } = useLoaderData<typeof loader>();
  const result = useActionData<typeof action>();
  const navigation = useNavigation();
  const busy = navigation.state !== 'idle';
  useRefresh();

  return (
    <div className="ws-page ws-page--wide">
      <PageHeader
        eyebrow="Pedidos"
        title="Transferencias"
        lead="Clientes que dicen que te transfirieron. Revisá tu cuenta del banco y confirmá cada una antes de que pasen sus 30 minutos."
      />

      {denied ? <p className="ws-alert" role="alert">Tu rol no puede ver los pedidos.</p> : null}
      {error ? <p className="ws-alert" role="alert">{error}</p> : null}
      {result?.message ? <ResultNote ok={result.ok} message={result.message} /> : null}
      {result?.ok && 'pedidoId' in result && result.pedidoId ? (
        <p><Link to={`/panel/pedidos/${result.pedidoId}`}>Ver el pedido</Link></p>
      ) : null}

      <section className="ws-card" aria-labelledby="transfers-title">
        <h2 id="transfers-title" className="ws-card__title">Para confirmar</h2>
        {transfers.length === 0 ? (
          <p className="ws-empty">No hay transferencias esperando. Esta página se actualiza sola.</p>
        ) : (
          <TransferList transfers={transfers} now={now} busy={busy} />
        )}
      </section>
    </div>
  );
}

/** New transfers come in on their own: read the list again every 20 seconds while it is open. */
function useRefresh() {
  const { revalidate, state } = useRevalidator();
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (state === 'idle' && document.visibilityState === 'visible') void revalidate();
    }, 20_000);
    return () => window.clearInterval(timer);
  }, [revalidate, state]);
}
