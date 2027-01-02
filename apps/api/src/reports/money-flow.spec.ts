import { Prisma } from '@prisma/client';
import { moneyFlow } from './money-flow';

const $ = (n: number) => new Prisma.Decimal(n);

describe('moneyFlow (OR-B4-083)', () => {
  it('adds what came in and went out, by day and by concept', () => {
    const flow = moneyFlow(
      [
        { dia: '2027-01-02', concepto: 'VENTAS', monto: $(1000) },
        { dia: '2027-01-02', concepto: 'DEUDAS', monto: $(300) },
        { dia: '2027-01-03', concepto: 'DEVOLUCIONES', monto: $(-100) },
      ],
      [],
      [
        { id: 'a', dia: '2027-01-02', concepto: 'PROVEEDORES', detalle: 'X', monto: $(400) },
        { id: 'b', dia: '2027-01-04', concepto: 'ALQUILER', detalle: null, monto: $(500.5) },
      ],
    );
    expect(flow).toMatchObject({ ingresos: 1200, gastos: 900.5, diferencia: 299.5 });
    expect(flow.porDia).toEqual([
      { dia: '2027-01-02', ingresos: 1300, gastos: 400 },
      { dia: '2027-01-03', ingresos: -100, gastos: 0 },
      { dia: '2027-01-04', ingresos: 0, gastos: 500.5 },
    ]);
    expect(flow.gastosPor).toEqual([
      { concepto: 'ALQUILER', monto: 500.5 },
      { concepto: 'PROVEEDORES', monto: 400 },
    ]);
    expect(flow.salidas.map((s) => s.id)).toEqual(['b', 'a']);
  });

  it('on a day kept on paper counts only the paper as income, and still the expenses', () => {
    const flow = moneyFlow(
      [
        { dia: '2026-12-01', concepto: 'VENTAS', monto: $(50) },
        { dia: '2026-12-02', concepto: 'VENTAS', monto: $(70) },
      ],
      [
        { dia: '2026-12-01', rubro: 'Cigarrillos', monto: $(200) },
        { dia: '2026-12-01', rubro: 'Varios', monto: $(800) },
      ],
      [{ id: 'a', dia: '2026-12-01', concepto: 'CAJA', detalle: 'Bolsas', monto: $(30) }],
    );
    expect(flow).toMatchObject({ ingresos: 1070, gastos: 30, diferencia: 1040, diasDePlanilla: 1 });
    expect(flow.ingresosPor).toEqual([
      { concepto: 'PLANILLA:Varios', monto: 800 },
      { concepto: 'PLANILLA:Cigarrillos', monto: 200 },
      { concepto: 'VENTAS', monto: 70 },
    ]);
  });

  it('an exchange leaves nothing: its credit takes off the return', () => {
    const flow = moneyFlow(
      [
        { dia: '2027-01-02', concepto: 'DEVOLUCIONES', monto: $(-900) },
        { dia: '2027-01-02', concepto: 'DEVOLUCIONES', monto: $(900) },
      ],
      [],
      [],
    );
    expect(flow).toMatchObject({ ingresos: 0, diferencia: 0, ingresosPor: [] });
  });
});
