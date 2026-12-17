import { assertNoPersonDimension, hourOf, processAlerts } from './process-indicators';

const facts = {
  ventas: 40,
  anuladas: 0,
  descuentosManuales: 0,
  descuentosAutorizados: 0,
  conSaldo: 0,
  conSaldoViejo: 0,
};

describe('sale process indicators (D-SAL-14)', () => {
  it('refuses any person dimension, at any depth', () => {
    expect(() => assertNoPersonDimension({ porVendedor: [] })).toThrow('D-SAL-14');
    expect(() => assertNoPersonDimension({ porHora: [{ hora: 9, usuarioId: 'u' }] })).toThrow(
      'reporte.porHora[0].usuarioId',
    );
    expect(() => assertNoPersonDimension({ x: { cajero: 'Ana' } })).toThrow();
    const ok = { porHora: [{ hora: 9, operaciones: 1 }], alertas: [], at: new Date(0) };
    expect(assertNoPersonDimension(ok)).toBe(ok);
  });

  it('alerts about the process only with enough volume, never naming anyone', () => {
    expect(processAlerts(facts)).toEqual([]);
    // Two voids are not a pattern; three of 40 (7,5 %) are.
    expect(processAlerts({ ...facts, anuladas: 2 })).toEqual([]);
    const alerts = processAlerts({
      ...facts,
      anuladas: 3,
      descuentosAutorizados: 5,
      conSaldoViejo: 1,
    });
    expect(alerts.map((a) => a.codigo)).toEqual([
      'ANULACIONES_ALTAS',
      'DESCUENTOS_AUTORIZADOS_ALTOS',
      'SALDOS_VIEJOS',
    ]);
    expect(alerts[2].mensaje).toBe('1 venta tiene saldo sin cobrar hace más de 7 días.');
    expect(() => assertNoPersonDimension(alerts)).not.toThrow();
  });

  it('reads the hour in Argentina', () => {
    expect(hourOf(new Date('2026-12-16T12:30:00Z'))).toBe(9);
    expect(hourOf(new Date('2026-12-17T02:59:00Z'))).toBe(23);
  });
});
