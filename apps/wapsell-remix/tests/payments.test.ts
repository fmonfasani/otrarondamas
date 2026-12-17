import { describe, expect, it } from 'vitest';
import { approvedTotal, paymentOrigin, paymentState, paymentsQuery } from '../app/utils/payments';
import { activeNav, navGroups } from '../app/components/panel/AppShell';

describe('Cobros (D-PAY-11)', () => {
  it('passes only known filters and a sane page to the API', () => {
    const q = paymentsQuery(new URLSearchParams('medio=QR&estado=RECHAZADO&pagina=3'), '2026-12-01', '2026-12-17', 25);
    expect(Object.fromEntries(q)).toEqual({ desde: '2026-12-01', hasta: '2026-12-17', pageSize: '25', medio: 'QR', estado: 'RECHAZADO', page: '3' });
    const bad = paymentsQuery(new URLSearchParams('medio=cheque&estado=x&pagina=-2'), '2026-12-17', '2026-12-17', 25);
    expect(Object.fromEntries(bad)).toEqual({ desde: '2026-12-17', hasta: '2026-12-17', pageSize: '25', page: '1' });
  });

  it('says what each payment was for', () => {
    const base = { ventaId: null, ventaNumero: null, pedidoId: null, pedidoNumero: null, deudaId: null };
    expect(paymentOrigin({ ...base, ventaId: 'v1', ventaNumero: 12 })).toEqual({ label: 'Venta N.º 12', to: '/panel/ventas/v1' });
    expect(paymentOrigin({ ...base, pedidoId: 'p1', pedidoNumero: 4 })).toEqual({ label: 'Pedido N.º 4', to: '/panel/pedidos/p1' });
    expect(paymentOrigin({ ...base, deudaId: 'd1' })).toEqual({ label: 'Cuenta corriente', to: null });
  });

  it('labels states and adds up the approved totals', () => {
    expect(paymentState('APROBADO')).toEqual({ label: 'Aprobado', tone: 'success' });
    expect(paymentState('RARO')).toEqual({ label: 'RARO', tone: 'muted' });
    expect(approvedTotal([{ medio: 'efectivo', cantidad: 2, monto: '0.10' }, { medio: 'QR', cantidad: 1, monto: '0.20' }])).toBe(0.3);
  });

  it('marks Cobros, not the Mercado Pago tab, as the open screen', () => {
    const groups = navGroups('es', 'OWNER');
    expect(activeNav(groups, '/panel/cobros/movimientos/abc').tab?.label).toBe('Cobros');
    expect(activeNav(groups, '/panel/cobros').tab?.label).toBe('Configuración · Mercado Pago y CUIT');
  });
});
