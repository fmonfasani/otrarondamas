import { describe, expect, it } from 'vitest';
import { barHeights, dayLabel, methodName, periodFrom, todayAR, variationText, busyHours, hourLabel, summaryCsv, type ReportSummary } from '../app/utils/reports';

/** OR-B4-036 — Reportes helpers. */
describe('reports helpers', () => {
  const now = new Date('2026-11-13T15:00:00Z'); // 12:00 in Argentina
  const at = (query: string) => periodFrom(new URLSearchParams(query), now);

  it('uses Argentina days', () => {
    expect(todayAR(new Date('2026-11-14T02:00:00Z'))).toBe('2026-11-13'); // 23:00 in Argentina
  });

  it('reads the period presets', () => {
    expect(at('')).toEqual({ desde: '2026-11-07', hasta: '2026-11-13', periodo: '7d' });
    expect(at('periodo=hoy')).toEqual({ desde: '2026-11-13', hasta: '2026-11-13', periodo: 'hoy' });
    expect(at('periodo=mes')).toEqual({ desde: '2026-11-01', hasta: '2026-11-13', periodo: 'mes' });
    expect(at('periodo=mes-pasado')).toEqual({ desde: '2026-10-01', hasta: '2026-10-31', periodo: 'mes-pasado' });
    expect(at('periodo=30d')).toEqual({ desde: '2026-10-15', hasta: '2026-11-13', periodo: '30d' });
    expect(at('periodo=cualquiera').periodo).toBe('7d');
  });

  it('takes explicit dates only when they make a valid range', () => {
    expect(at('desde=2026-11-01&hasta=2026-11-05')).toEqual({ desde: '2026-11-01', hasta: '2026-11-05', periodo: 'custom' });
    expect(at('desde=2026-11-05&hasta=2026-11-01').periodo).toBe('7d');
    expect(at('desde=ayer&hasta=hoy').periodo).toBe('7d');
  });

  it('formats the comparison, the days and the bars', () => {
    expect(variationText(12.4)).toBe('+12 %');
    expect(variationText(-5.6)).toBe('−6 %');
    expect(variationText(0)).toBe('0 %');
    expect(variationText(null)).toBeNull();
    expect(dayLabel('2026-11-03')).toBe('03/11');
    expect(barHeights([{ vendido: 50 }, { vendido: 100 }, { vendido: 0 }])).toEqual([50, 100, 0]);
    expect(barHeights([{ vendido: 0 }])).toEqual([0]);
    expect(methodName('QR')).toBe('QR / billetera');
    expect(methodName('otro')).toBe('otro');
  });
});

describe('sale process by hour (D-SAL-14)', () => {
  const hour = (hora: number, operaciones: number) => ({ hora, operaciones, vendido: operaciones * 10 });
  it('keeps the stretch from the first to the last hour with sales', () => {
    const day = Array.from({ length: 24 }, (_, h) => hour(h, [9, 12].includes(h) ? 1 : 0));
    expect(busyHours(day).map((h) => h.hora)).toEqual([9, 10, 11, 12]);
    expect(busyHours(undefined)).toEqual([]);
    expect(busyHours([hour(3, 0)])).toEqual([]);
    expect(hourLabel(9)).toBe('09 h');
  });
});

describe('summary as CSV (D-RPT-04)', () => {
  const report: ReportSummary = {
    desde: '2026-12-01',
    hasta: '2026-12-07',
    vendido: 15000.5,
    devoluciones: 500,
    neto: 14500.5,
    operaciones: 12,
    ticketPromedio: 1208.38,
    anterior: { neto: 10000, operaciones: 10, variacion: 45 },
    porDia: [{ dia: '2026-12-01', vendido: 15000.5, devoluciones: 500, neto: 14500.5 }],
    porCanal: [{ canal: 'Mostrador', operaciones: 12, vendido: 15000.5 }],
    porMedio: [{ medio: 'efectivo', monto: 15000.5 }],
    productos: [{ productoId: 'p1', nombre: '=Coca "grande"', cantidad: 3, vendido: 4500 }],
  };

  it('opens as columns in Excel in Spanish: BOM, «;», decimal comma', () => {
    const csv = summaryCsv(report);
    expect(csv.startsWith('\uFEFF"Resumen";"2026-12-01 a 2026-12-07"\r\n')).toBe(true);
    expect(csv).toContain('"Vendido";"15000,50"');
    expect(csv).toContain('"Operaciones";"12"');
    expect(csv).toContain(`"${methodName('efectivo')}";"15000,50"`);
  });

  it('never lets a product name run as a formula and escapes its quotes', () => {
    expect(summaryCsv(report)).toContain(`"'=Coca ""grande""";"3";"4500"`);
  });
});
