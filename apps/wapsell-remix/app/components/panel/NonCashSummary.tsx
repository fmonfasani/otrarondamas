import { formatMoney } from '~/utils/format';
import { methodName } from '~/utils/reports';

/** BR-CASH-045: approved transfer, QR and card payments of a shift, as GET /caja/estado and /caja/turnos/:id send them. */
export interface NonCashSummaryData {
  medios: Array<{ medio: string; cantidad: number; monto: string }>;
  total: string;
}

/**
 * D-CASH-27 (Owner, 2026-12-17): what the shift collected by transfer and QR (and, D-CASH-28, by
 * debit and credit card, each on its own line), shown at the count,
 * the closing and in the shift's detail. Information only: the register holds only cash
 * (D-CASH-12), so it is not part of the expected cash or the difference.
 */
export function NonCashSummary({ summary, titleId }: { summary: NonCashSummaryData; titleId: string }) {
  return (
    <section className="ws-card" aria-labelledby={titleId}>
      <div className="ws-card__head">
        <h2 id={titleId} className="ws-card__title">Cobros no efectivo</h2>
        <span className="ws-chip ws-chip--muted">Total {formatMoney(summary.total)}</span>
      </div>
      <p className="ws-field__hint">Solo para que lo veas: no es efectivo, no entra en la caja ni en el esperado del arqueo.</p>
      {summary.medios.length === 0 ? (
        <div className="ws-empty"><b>Sin cobros por transferencia, QR ni tarjeta en este turno.</b></div>
      ) : (
        <div className="ws-table-wrap">
          <table className="ws-table ws-table--list">
            <thead>
              <tr>
                <th>Medio</th>
                <th className="is-num">Cobros</th>
                <th className="is-num">Monto</th>
              </tr>
            </thead>
            <tbody>
              {summary.medios.map((line) => (
                <tr key={line.medio}>
                  <td>{methodName(line.medio)}</td>
                  <td className="is-num">{line.cantidad}</td>
                  <td className="is-num ws-table__strong">{formatMoney(line.monto)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
