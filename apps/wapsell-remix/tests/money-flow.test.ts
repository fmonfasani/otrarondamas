import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, postTo, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import { action, loader } from '../app/routes/_business.panel.reportes_.ingresos-y-gastos';
import { conceptName, expenseFrom, flowRows, moneyPeriodFrom, pairHeights, writtenByHand } from '../app/utils/money-flow';

const PATH = 'reportes/ingresos-y-gastos';
const formOf = (values: Record<string, string>) => {
  const form = new FormData();
  for (const [k, v] of Object.entries(values)) form.append(k, v);
  return form;
};
const period = (query: string, today = '2027-01-02') => moneyPeriodFrom(new URLSearchParams(query), today);

describe('money in and out helpers (OR-B4-083)', () => {
  it('reads the period in whole months, across the year', () => {
    expect(period('')).toEqual({ desde: '2026-07-01', hasta: '2027-01-02', periodo: '6m' });
    expect(period('periodo=mes')).toEqual({ desde: '2027-01-01', hasta: '2027-01-02', periodo: 'mes' });
    expect(period('periodo=mes-pasado')).toEqual({ desde: '2026-12-01', hasta: '2026-12-31', periodo: 'mes-pasado' });
    expect(period('periodo=12m').desde).toBe('2026-02-01');
    expect(period('desde=2026-08-01&hasta=2026-08-31').periodo).toBe('custom');
    expect(period('desde=2026-09-01&hasta=2026-08-31').periodo).toBe('6m');
  });

  it('groups by month when the period is long and by day when it is short', () => {
    const porDia = [
      { dia: '2026-11-30', ingresos: 100.1, gastos: 20 },
      { dia: '2026-12-01', ingresos: 50, gastos: 0 },
      { dia: '2026-12-02', ingresos: 50.2, gastos: 80 },
    ];
    const months = flowRows({ desde: '2026-07-01', hasta: '2026-12-31', porDia });
    expect(months.by).toBe('mes');
    expect(months.rows.map((r) => [r.label, r.ingresos, r.gastos, r.diferencia])).toEqual([
      ['Noviembre 2026', 100.1, 20, 80.1],
      ['Diciembre 2026', 100.2, 80, 20.2],
    ]);
    const days = flowRows({ desde: '2026-11-30', hasta: '2026-12-31', porDia });
    expect(days.by).toBe('dia');
    expect(days.rows[0].label).toBe('30/11');
    expect(pairHeights(months.rows)).toEqual([{ ingresos: 100, gastos: 20 }, { ingresos: 100, gastos: 80 }]);
    expect(pairHeights([])).toEqual([]);
  });

  it('names each concept, and only what was written by hand can be voided here', () => {
    expect(conceptName('PLANILLA:Cigarrillos')).toBe('Planillas: cigarrillos');
    expect(conceptName('PROVEEDORES')).toBe('Compras a proveedores');
    expect(writtenByHand('ALQUILER')).toBe(true);
    expect(writtenByHand('PROVEEDORES')).toBe(false);
  });

  it('reads an expense, and says what is missing', () => {
    expect(expenseFrom(formOf({ categoria: 'SERVICIOS', monto: '12.500,50', fecha: '2026-12-10', nota: ' luz ' }), '2027-01-02')).toEqual({
      ok: true,
      body: { categoria: 'SERVICIOS', monto: 12500.5, fecha: '2026-12-10', nota: 'luz' },
    });
    expect(expenseFrom(formOf({ categoria: 'toString', monto: '1' }))).toMatchObject({ ok: false });
    expect(expenseFrom(formOf({ categoria: 'OTROS', monto: '0' }))).toMatchObject({ ok: false });
    expect(expenseFrom(formOf({ categoria: 'OTROS', monto: '10', fecha: '2027-01-03' }), '2027-01-02')).toMatchObject({ ok: false });
  });
});

describe('Ingresos y gastos screen (OR-B4-083)', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const load = async (query = '') =>
    toResponse(await runRoute(loader, {
      request: new Request(`http://app.test/panel/${PATH}${query}`, { headers: { Cookie: await sessionCookie() } }),
      params: {},
      context: {},
    })).json();

  it('asks for the period and shows the expenses by pages', async () => {
    const salidas = Array.from({ length: 12 }, (_, i) => ({ id: `g${i}`, dia: '2026-12-01', concepto: 'CAJA', detalle: null, monto: 1 }));
    api.mockResolvedValue(ok({ ingresos: 5, gastos: 12, salidas }));
    const page = await load('?desde=2026-12-01&hasta=2026-12-31&pagina=2');
    expect(String(api.mock.calls[0][0])).toContain('/reportes/ingresos-y-gastos?desde=2026-12-01&hasta=2026-12-31');
    expect(page.flow).toEqual({ ingresos: 5, gastos: 12 });
    expect(page.outgoings).toMatchObject({ total: 12, page: 2, from: 11, to: 12 });
  });

  it('says whose screen it is when the role has no access', async () => {
    api.mockResolvedValue(new Response(JSON.stringify({ message: 'x' }), { status: 403 }));
    const page = await load();
    expect(page.flow).toBeNull();
    expect(page.error).toContain('solo para el dueño');
  });

  it('writes an expense once and goes back to the same period', async () => {
    api.mockResolvedValue(ok({ id: 'g1' }));
    const response = await postTo(action, `${PATH}?periodo=mes&anotar=1`, [
      ['intent', 'add'], ['idempotencyKey', 'clave-123'], ['categoria', 'ALQUILER'], ['monto', '300000'],
    ]);
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('/panel/reportes/ingresos-y-gastos?periodo=mes&anotado=1');
    expect(String(api.mock.calls[0][0])).toMatch(/\/reportes\/ingresos-y-gastos\/gastos$/);
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({ categoria: 'ALQUILER', monto: 300000, idempotencyKey: 'clave-123' });
  });

  it('asks why before voiding, and words the API answer', async () => {
    const short = await postTo(action, PATH, [['intent', 'void'], ['id', 'g1'], ['motivo', 'x']]);
    expect(short.status).toBe(400);
    expect(api).not.toHaveBeenCalled();
    api.mockResolvedValue(new Response(JSON.stringify({ message: 'GASTO_YA_ANULADO' }), { status: 409 }));
    const again = await postTo(action, PATH, [['intent', 'void'], ['id', 'g1'], ['motivo', 'repetido']]);
    expect(again.status).toBe(409);
    expect((await again.json()).message).toBe('Ese gasto ya estaba anulado.');
  });
});
