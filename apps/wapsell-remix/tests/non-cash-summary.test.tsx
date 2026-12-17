import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { NonCashSummary } from '../app/components/panel/NonCashSummary';

// D-CASH-27 / BR-CASH-045: the shift's transfer and QR payments, shown for information only.
describe('NonCashSummary', () => {
  it('lists each method with its count and amount, and the total', () => {
    const html = renderToStaticMarkup(
      <NonCashSummary
        titleId="t"
        summary={{
          medios: [
            { medio: 'QR', cantidad: 1, monto: '250.00' },
            { medio: 'transferencia', cantidad: 2, monto: '1500.00' },
          ],
          total: '1750.00',
        }}
      />,
    );
    expect(html).toContain('Cobros por transferencia y QR');
    expect(html).toContain('QR / billetera');
    expect(html).toContain('Transferencia');
    expect(html).toMatch(/1\.750/);
    expect(html).toContain('no entra en la caja ni en el esperado');
  });

  it('says so when the shift has none', () => {
    const html = renderToStaticMarkup(<NonCashSummary titleId="t" summary={{ medios: [], total: '0.00' }} />);
    expect(html).toContain('Sin cobros por transferencia ni QR en este turno.');
  });
});
