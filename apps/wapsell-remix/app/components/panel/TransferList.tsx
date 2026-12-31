import { Form } from 'react-router';
import { formatDateTime, formatMoney } from '~/utils/format';
import { minutesLeft, type PendingTransfer } from '~/utils/transferencia';

/**
 * D-PAY-24/27 — the transfers customers said they made, each within its 30 minutes, with «Me
 * llegó» and «No me llegó». The page that shows it answers them with `answerTransfer`.
 */
export function TransferList({ transfers, now, busy }: Readonly<{ transfers: PendingTransfer[]; now: number; busy: boolean }>) {
  return (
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
  );
}
