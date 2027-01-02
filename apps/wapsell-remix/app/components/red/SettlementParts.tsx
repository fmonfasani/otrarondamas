import type { ReactNode } from 'react';
import { formatDay } from '~/utils/colaboraciones';
import { formatMoney } from '~/utils/format';
import { type Line, lineNote, lineText, type Payment, paymentText } from '~/utils/liquidaciones';

/** SSD-STL-001 — the lines of an account, the same for the business and the creator. */
export function SettlementLines({ lines, total, actionOf }: Readonly<{ lines: Line[]; total: string; actionOf?: (line: Line) => ReactNode }>) {
  return (
    <ul className="ws-account">
      {lines.map((l) => {
        const note = lineNote(l);
        return (
          <li key={l.id ?? `${l.tipo}-${l.acuerdoId}-${l.fecha}`}>
            <div className="ws-account__row">
              <span>
                <b>{lineText(l)}</b>
                <small>{[formatDay(l.fecha), note].filter(Boolean).join(' · ')}</small>
              </span>
              {l.anulada ? (
                <span><s>{formatMoney(l.monto)}</s> <small>Anulado</small></span>
              ) : (
                <span className="ws-account__amount">{l.monto === null ? 'A convenir' : formatMoney(l.monto)}</span>
              )}
            </div>
            {actionOf?.(l)}
          </li>
        );
      })}
      <li className="ws-account__row ws-account__total">
        <b>Total</b>
        <b>{formatMoney(total)}</b>
      </li>
    </ul>
  );
}

export function SettlementPayments({ payments, viewer }: Readonly<{ payments: Payment[]; viewer: 'COMERCIO' | 'CREADOR' }>) {
  return (
    <ul className="ws-account">
      {payments.map((p) => (
        <li key={p.id} className="ws-account__row">
          <span>
            <b>{formatDay(p.fecha)}</b>
            <small>{paymentText(p, viewer)}</small>
            {p.referencia && <small>Referencia: {p.referencia}</small>}
            {p.comprobanteCreador && <small>Comprobante del creador: {p.comprobanteCreador}</small>}
          </span>
          <span className="ws-account__amount">{formatMoney(p.monto)}</span>
        </li>
      ))}
    </ul>
  );
}
