import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { formatDay, type PriorDebt, type SaleDebt } from '~/utils/cuenta-corriente';
import { formatDateTime, formatMoney } from '~/utils/format';

/** What a customer owes, line by line: the debts from before Wapsell and the unpaid sales. */
export function DebtList({
  ventas,
  anteriores,
  actionFor,
}: Readonly<{ ventas: SaleDebt[]; anteriores: PriorDebt[]; actionFor?: (debt: PriorDebt) => ReactNode }>) {
  return (
    <ul className="ws-batches">
      {anteriores.map((debt) => (
        <li key={debt.id}>
          <span>
            <b>Deuda anterior</b>
            <small>
              {formatDay(debt.fecha)}
              {debt.nota ? ` · ${debt.nota}` : ''}
            </small>
            {actionFor?.(debt)}
          </span>
          <span>{formatMoney(debt.saldo)}</span>
        </li>
      ))}
      {ventas.map((sale) => (
        <li key={sale.id}>
          <span>
            <Link className="ws-catalog__name" to={`/panel/ventas/${sale.id}`}>
              {sale.numero ? `Venta N.º ${sale.numero}` : 'Venta'}
            </Link>
            <small>{formatDateTime(sale.fecha)}</small>
          </span>
          <span>{formatMoney(sale.saldo)}</span>
        </li>
      ))}
    </ul>
  );
}
