import { data, type LoaderFunctionArgs, type MetaFunction } from 'react-router';
import { Link, useLoaderData } from 'react-router';
import { ArrowLeft } from 'lucide-react';
import { PageHeader, StatusPill } from '~/components/panel/PageParts';
import { requireAuth } from '~/services/auth.server';
import { ApiError, apiRequest } from '~/services/api.server';
import { formatDateTime, formatMoney } from '~/utils/format';
import { methodName } from '~/utils/reports';
import { paymentOrigin, paymentState, type PaymentDetail } from '~/utils/payments';

export const meta: MetaFunction = () => [{ title: 'Cobro · Wapsell' }];
export const handle = { pageHeader: true };

const REFUND_STATES: Record<string, string> = { PENDIENTE: 'Pendiente', REALIZADO: 'Hecho', FALLIDO: 'Falló' };

/** D-PAY-11 — one payment, read only: what it was for, its state and its refunds. */
export async function loader({ request, params }: LoaderFunctionArgs) {
  const token = await requireAuth(request);
  try {
    const payment = await apiRequest<PaymentDetail>(token, `/cobros/movimientos/${encodeURIComponent(params.id ?? '')}`);
    return data({ payment });
  } catch (error) {
    if (error instanceof ApiError) {
      throw new Response(error.status === 404 ? 'Ese cobro no existe.' : error.message, { status: error.status });
    }
    throw error;
  }
}

export default function PaymentDetailPage() {
  const { payment } = useLoaderData<typeof loader>();
  const state = paymentState(payment.estado);
  const origin = paymentOrigin(payment);
  return (
    <div className="ws-page">
      <PageHeader
        eyebrow="Cobros"
        title={`${formatMoney(payment.monto)} · ${methodName(payment.medio)}`}
        action={
          <Link className="ws-button ws-button--auto" to="/panel/cobros/movimientos">
            <ArrowLeft size={16} aria-hidden="true" /> Volver a cobros
          </Link>
        }
      />
      <section className="ws-card" aria-labelledby="payment-title">
        <h2 id="payment-title" className="ws-card__title">Datos del cobro</h2>
        <dl className="ws-audit-facts">
          <dt>Estado</dt>
          <dd><StatusPill tone={state.tone}>{state.label}</StatusPill></dd>
          <dt>Fecha</dt>
          <dd>{formatDateTime(payment.createdAt)}</dd>
          <dt>De qué es</dt>
          <dd>{origin.to ? <Link to={origin.to}>{origin.label}</Link> : origin.label}</dd>
          <dt>N.º de operación o cupón</dt>
          <dd>{payment.referencia ?? '—'}</dd>
          {payment.montoRecibido && (
            <>
              <dt>Entregó</dt>
              <dd>{formatMoney(payment.montoRecibido)} · vuelto {formatMoney(payment.vuelto ?? 0)}</dd>
            </>
          )}
        </dl>
      </section>
      <section className="ws-card" aria-labelledby="refunds-title">
        <h2 id="refunds-title" className="ws-card__title">Reembolsos</h2>
        {payment.reembolsos.length === 0 ? (
          <p className="ws-meta">Este cobro no tiene reembolsos.</p>
        ) : (
          <ul className="ws-list">
            {payment.reembolsos.map((r) => (
              <li key={r.id}>
                {formatMoney(r.monto)} · {REFUND_STATES[r.estado] ?? r.estado} · {formatDateTime(r.createdAt)}
                {r.motivo ? ` · ${r.motivo}` : ''}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
