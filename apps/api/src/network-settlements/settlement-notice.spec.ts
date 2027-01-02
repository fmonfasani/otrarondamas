import { accountNotice, dueNotice } from './settlement-notice';
import { isDaytime } from './settlement-rules';

describe('settlement notices (SSD-STL-001 §25)', () => {
  const base = { month: 'diciembre de 2026', businessId: 'b', id: 's', site: 'https://x.test' };

  it('tells the creator in their app and the business in its panel, with the text escaped', () => {
    const paid = accountNotice({ ...base, event: 'PAGO_INFORMADO', who: 'Kiosco <3' });
    expect(paid.push).toEqual({
      title: 'Kiosco <3 informó que te pagó',
      body: 'Cuenta de diciembre de 2026. Fijate si te llegó y confirmalo.',
      url: '/cuenta/red/cobros/b/s',
      tag: 'liquidacion-s',
    });
    const html = paid.email.htmlFor('Juana <b>');
    expect(html).toContain('Kiosco &lt;3');
    expect(html).toContain('Juana &lt;b&gt;');
    expect(html).toContain('https://x.test/cuenta/red/cobros/b/s"');
    expect(html).toContain('Wapsell no cobra ni paga');
    const missing = accountNotice({ ...base, event: 'NO_RECIBIDO', who: '@juana' });
    expect(missing.push).toMatchObject({
      title: '@juana avisó que no le llegó el pago',
      url: '/panel/liquidaciones/s',
    });
  });

  it('one message for every account: to the only one, or to the list', () => {
    expect(dueNotice('A_PAGAR', ['s'], '').push).toMatchObject({
      title: 'Tenés una cuenta con creadores para pagar',
      url: '/panel/liquidaciones/s',
    });
    expect(dueNotice('RECORDATORIO', ['s', 't'], '').push).toMatchObject({
      title: 'Hace más de 30 días que tenés 2 cuentas con creadores sin pagar',
      url: '/panel/liquidaciones?estado=A_PAGAR',
    });
  });

  it('what can wait is told from 9 to 21 in Argentina', () => {
    const at = (time: string) => isDaytime(new Date(`2027-01-01T${time}-03:00`));
    expect(['01:05:00', '08:59:59', '09:00:00', '20:59:59', '21:00:00'].map(at)).toEqual([
      false,
      false,
      true,
      true,
      false,
    ]);
  });
});
