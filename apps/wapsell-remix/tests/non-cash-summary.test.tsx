import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NonCashSummary } from '../app/components/panel/NonCashSummary';

// D-CASH-27 / D-CASH-28 / BR-CASH-045: the shift's transfer, QR and card payments, for information only.
describe('NonCashSummary', () => {
  it('lists each method with its count and amount, and the total', () => {
    const html = renderToStaticMarkup(
      <NonCashSummary
        titleId="t"
        summary={{
          medios: [
            { medio: 'QR', cantidad: 1, monto: '250.00' },
            { medio: 'transferencia', cantidad: 2, monto: '1500.00' },
            { medio: 'tarjeta_debito', cantidad: 1, monto: '400.00' },
            { medio: 'tarjeta_credito', cantidad: 1, monto: '600.00' },
          ],
          total: '2750.00',
        }}
      />,
    );
    expect(html).toContain('Cobros no efectivo');
    expect(html).toContain('QR / billetera');
    expect(html).toContain('Transferencia');
    expect(html).toContain('Tarjeta de débito');
    expect(html).toContain('Tarjeta de crédito');
    expect(html).toMatch(/2\.750/);
    expect(html).toContain('no entra en la caja ni en el esperado');
  });

  it('says so when the shift has none', () => {
    const html = renderToStaticMarkup(<NonCashSummary titleId="t" summary={{ medios: [], total: '0.00' }} />);
    expect(html).toContain('Sin cobros por transferencia, QR ni tarjeta en este turno.');
  });
});
