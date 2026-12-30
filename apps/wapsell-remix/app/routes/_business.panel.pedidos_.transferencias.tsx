import { useEffect } from 'react';
import { data, type ActionFunctionArgs, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Form, Link, useActionData, useLoaderData, useNavigation, useRevalidator } from 'react-router';
import { PageHeader, ResultNote } from '~/components/panel/PageParts';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { formatDateTime, formatMoney } from '~/utils/format';
import { isCheckoutId, minutesLeft, type PendingTransfer } from '~/utils/transferencia';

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
  const form = await request.formData();
  const id = String(form.get('id') ?? '');
  const intent = String(form.get('intent') ?? '');
  if (!isCheckoutId(id) || !['confirmar', 'rechazar'].includes(intent)) {
    return data({ ok: false, message: 'Transferencia no encontrada.' }, { status: 400 });
  }
  try {
    if (intent === 'rechazar') {
      await apiRequest(token, `/cobros/transferencias/${id}/rechazar`, { method: 'POST' });
      return data({ ok: true, message: 'Listo: quedó cerrada sin pedido y los productos volvieron al stock.' });
    }
    const done = await apiRequest<{ pedidoId: string; numero: number | null; aceptado: boolean; motivo?: string }>(
      token,
      `/cobros/transferencias/${id}/confirmar`,
      { method: 'POST', body: JSON.stringify({}) },
    );
    const name = done.numero ? `El pedido N° ${done.numero}` : 'El pedido';
    return data({
      ok: true,
      message: done.aceptado ? `Listo: ${name} entró pagado y aceptado.` : (done.motivo ?? `${name} entró pagado: aceptalo desde Pedidos.`),
      pedidoId: done.pedidoId,
    });
  } catch (error) {
    if (error instanceof ApiError) return data({ ok: false, message: error.message }, { status: error.status });
    throw error;
  }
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
          <ul className="ws-transfers">
            {transfers.map((t) => {
              const minutes = minutesLeft(t.confirmarAntes, now);
              return (
                <li key={t.id} className="ws-transfers__item">
                  <div className="ws-transfers__body">
                    <strong>{t.cliente} · {formatMoney(t.monto)}</strong>
                    <p className="ws-transfers__detail">
                      {t.productos.map((p) => `${p.cantidad} × ${p.nombre}`).join(' · ')}
                      {t.tipoEntrega === 'ENVIO' ? ' · Envío' : ' · Retira'}
                    </p>
                    <p className="ws-transfers__detail">
                      Avisó {formatDateTime(t.avisadaAt)}
                      {t.referencia ? ` · Operación ${t.referencia}` : ' · Sin número de operación'}
                      {' · '}Quedan {minutes === 1 ? '1 minuto' : `${minutes} minutos`}
                    </p>
                    {t.conComprobante ? (
                      <a href={`/panel/pedidos/transferencias/${t.id}/comprobante`} target="_blank" rel="noreferrer">
                        Ver comprobante
                      </a>
                    ) : (
                      <span className="ws-transfers__detail">Sin comprobante</span>
                    )}
                  </div>
                  <div className="ws-transfers__actions">
                    <Form method="post">
                      <input type="hidden" name="id" value={t.id} />
                      <button className="ws-button ws-button--primary ws-button--auto" name="intent" value="confirmar" type="submit" disabled={busy}>
                        Me llegó
                      </button>
                    </Form>
                    <Form
                      method="post"
                      onSubmit={(event) => {
                        if (!window.confirm(`¿Seguro que no te llegó la transferencia de ${t.cliente}? Se cierra sin pedido.`)) event.preventDefault();
                      }}
                    >
                      <input type="hidden" name="id" value={t.id} />
                      <button className="ws-button ws-button--outline ws-button--auto" name="intent" value="rechazar" type="submit" disabled={busy}>
                        No me llegó
                      </button>
                    </Form>
                  </div>
                </li>
              );
            })}
          </ul>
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
