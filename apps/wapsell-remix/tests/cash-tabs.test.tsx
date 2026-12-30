import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MovementsTable, salesNote, ShiftKpis, ShiftStatusCard, ShiftSummaryCard } from '../app/components/panel/CashParts';
import { loader as summaryLoader } from '../app/routes/_business.panel.caja';
import { loader as countLoader } from '../app/routes/_business.panel.caja_.arqueo';
import { loader as closingsLoader } from '../app/routes/_business.panel.caja_.cierres';
import { loader as movementsLoader } from '../app/routes/_business.panel.caja_.movimientos';
import {
  currentShiftOwner,
  filterMovements,
  latestMovements,
  movementFilterOptions,
  movementFilters,
  openingNeedsReason,
  originChannel,
  originDocument,
  shiftDateFilter,
  type CashStatus,
  type Movement,
  type ShiftRow,
} from '../app/utils/cash';
import { ok, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';

// Caja on the marco estándar: tabs Caja, Movimientos, Arqueo and Cierres, each asking the API
// only for what it shows. D-CASH-17: blind count, no expected cash before counting.

const opening = { montoInicial: '5000.00', fechaApertura: '2026-12-17T12:00:00.000Z', usuarioId: 'u-1' };
const status = (estado: CashStatus['caja']['estado'], withOpening = estado !== 'CERRADA'): CashStatus => ({
  caja: { nombre: 'Caja principal', estado, fondoFijo: '0' },
  aperturaVigente: withOpening ? opening : null,
});
const shift = (over: Partial<ShiftRow>): ShiftRow => ({
  id: 't-1',
  abiertoPor: 'Ana',
  montoInicial: '5000.00',
  fechaApertura: opening.fechaApertura,
  fechaCierre: null,
  montoFinal: null,
  ultimoArqueo: null,
  movimientos: 0,
  ...over,
});

async function load(loader: typeof summaryLoader, path: string, estado: CashStatus['caja']['estado']) {
  const api = stubApi();
  api.mockImplementation(async (url) => (url.endsWith('/caja/estado') ? ok(status(estado)) : ok([])));
  const request = new Request(`http://app.test/panel/${path}`, { headers: { Cookie: await sessionCookie() } });
  const response = toResponse(await runRoute(loader, { request, params: { lang: 'es' }, context: {} }));
  const screens = api.mock.calls.map(([, init]) => new Headers(init?.headers).get('X-Wapsell-Pantalla'));
  return { body: await response.json(), urls: api.mock.calls.map(([url]) => url.replace('http://api.test', '')), screens };
}

describe('Caja tab loaders', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('Caja asks for the shift movements and the shifts while open', async () => {
    const { urls } = await load(summaryLoader, 'caja', 'ABIERTA');
    expect(urls).toEqual(['/caja/estado', '/caja/movimientos', '/caja/turnos']);
  });

  it('Caja does not ask for movements while the register is closed', async () => {
    const { urls, body } = await load(summaryLoader, 'caja', 'CERRADA');
    expect(urls).toEqual(['/caja/estado', '/caja/turnos']);
    expect(body.movements).toEqual([]);
  });

  it('Movimientos lists the counted shift too (EN_ARQUEO)', async () => {
    const { urls } = await load(movementsLoader, 'caja/movimientos', 'EN_ARQUEO');
    expect(urls).toEqual(['/caja/estado', '/caja/movimientos']);
  });

  it('Arqueo asks for who can receive the shift only while open', async () => {
    expect((await load(countLoader, 'caja/arqueo', 'ABIERTA')).urls).toEqual(['/caja/estado', '/caja/turno/candidatos']);
    expect((await load(countLoader, 'caja/arqueo', 'EN_ARQUEO')).urls).toEqual(['/caja/estado']);
  });

  it('Cierres asks only for the shifts', async () => {
    expect((await load(closingsLoader, 'caja/cierres', 'CERRADA')).urls).toEqual(['/caja/estado', '/caja/turnos']);
  });

  it('Cierres tells the API it is the Cierres screen, once, and the other tabs do not (usage map)', async () => {
    expect((await load(closingsLoader, 'caja/cierres', 'CERRADA')).screens).toEqual(['/caja/cierres', null]);
    expect((await load(summaryLoader, 'caja', 'ABIERTA')).screens).toEqual([null, null, null]);
  });

  it('Cierres sends the business-day range to the shift list', async () => {
    const { urls, body } = await load(closingsLoader, 'caja/cierres?desde=2026-12-01&hasta=2026-12-17', 'CERRADA');
    expect(urls).toEqual(['/caja/estado', '/caja/turnos?desde=2026-12-01&hasta=2026-12-17']);
    expect(body.filter).toMatchObject({ desde: '2026-12-01', hasta: '2026-12-17', error: null });
  });

  it('Cierres does not ask for the shifts with a bad range and says why', async () => {
    const { urls, body } = await load(closingsLoader, 'caja/cierres?desde=2026-12-17&hasta=2026-12-01', 'CERRADA');
    expect(urls).toEqual(['/caja/estado']);
    expect(body.filter.error).toMatch(/posterior/);
    expect(body.shifts).toEqual([]);
  });

  it('Movimientos keeps the filters from the URL and asks for the whole shift', async () => {
    const { urls, body } = await load(movementsLoader, 'caja/movimientos?tipo=Gasto&usuario=u-2', 'ABIERTA');
    expect(urls).toEqual(['/caja/estado', '/caja/movimientos']);
    expect(body.filters).toEqual({ tipo: 'Gasto', usuario: 'u-2' });
  });
});

describe('Caja tab parts', () => {
  const totals = { inflow: 1200, outflow: 300 };

  it('keeps the expected cash hidden in the KPIs until the count (D-CASH-17)', () => {
    const html = renderToStaticMarkup(<ShiftKpis opening={opening} totals={totals} movements={4} />);
    expect(html).toContain('Efectivo esperado');
    expect(html).toContain('se ve después de contar');
    expect(html).not.toMatch(/5\.900/);
  });

  it('shows the shift state, who opened it and the initial cash, without the expected cash', () => {
    const html = renderToStaticMarkup(<ShiftStatusCard status={status('ABIERTA')} owner="Ana" />);
    expect(html).toContain('Caja abierta');
    expect(html).toContain('Abrió: Ana');
    expect(html).toContain('Monto inicial');
    expect(html).not.toMatch(/esperado/i);
    expect(renderToStaticMarkup(<ShiftStatusCard status={status('EN_ARQUEO')} owner={null} />)).toContain('Caja en arqueo');
    expect(renderToStaticMarkup(<ShiftStatusCard status={status('CERRADA')} owner={null} />)).toBe('');
  });

  it('sends to Arqueo to count while open and to close once counted', () => {
    const render = (stateKey: 'open' | 'counted') =>
      renderToStaticMarkup(
        <MemoryRouter>
          <ShiftSummaryCard stateKey={stateKey} totals={totals} />
        </MemoryRouter>,
      );
    expect(render('open')).toMatch(/href="\/panel\/caja\/arqueo"[^>]*>Hacer arqueo/);
    expect(render('counted')).toMatch(/href="\/panel\/caja\/arqueo"[^>]*>Cerrar caja/);
    expect(render('open')).toContain('Neto del turno');
    expect(render('open')).toMatch(/900/);
  });

  it('asks for a reason only when the opening amount differs from the last closing (D-CASH-25)', () => {
    expect(openingNeedsReason(null, 500)).toBe(false);
    expect(openingNeedsReason(undefined, 500)).toBe(false);
    expect(openingNeedsReason(1500.5, 1500.5)).toBe(false);
    expect(openingNeedsReason(0.1 + 0.2, 0.3)).toBe(false);
    expect(openingNeedsReason(1500, 1000)).toBe(true);
    expect(openingNeedsReason(0, 200)).toBe(true);
  });

  it('shows the shift sales, in-person and online, when the API sends them', () => {
    const ventas = {
      cantidad: 3,
      total: '4000.50',
      canales: [
        { canal: 'online', cantidad: 1, total: '2500.50' },
        { canal: 'presencial', cantidad: 2, total: '1500.00' },
      ],
    };
    const html = renderToStaticMarkup(<ShiftKpis opening={opening} totals={totals} movements={4} ventas={ventas} />);
    expect(html).toContain('Ventas del turno');
    expect(html).toMatch(/4\.000,5/);
    expect(html).toContain('3 ventas: 1 online, 2 presencial');
    expect(renderToStaticMarkup(<ShiftKpis opening={opening} totals={totals} movements={4} />)).not.toContain('Ventas del turno');
    expect(salesNote({ cantidad: 0, total: '0.00', canales: [] })).toBe('sin ventas todavía, presencial ni online');
    expect(salesNote({ cantidad: 1, total: '10.00', canales: [{ canal: 'presencial', cantidad: 1, total: '10.00' }] })).toBe(
      '1 venta: 1 presencial',
    );
  });

  it('filters the movements by type and person, keeping the options of the whole shift', () => {
    const movement = (id: string, tipo: string, usuarioId: string, nombre: string): Movement => ({
      id,
      tipo,
      monto: '100.00',
      descripcion: null,
      createdAt: opening.fechaApertura,
      usuarioId,
      Usuario: { nombre },
    });
    const all = [movement('m1', 'Venta', 'u-1', 'Ana'), movement('m2', 'Gasto', 'u-2', 'Bruno'), movement('m3', 'Venta', 'u-2', 'Bruno')];
    expect(movementFilters(new URLSearchParams('tipo=Venta'))).toEqual({ tipo: 'Venta', usuario: '' });
    expect(filterMovements(all, { tipo: '', usuario: '' })).toHaveLength(3);
    expect(filterMovements(all, { tipo: 'Venta', usuario: '' }).map((m) => m.id)).toEqual(['m1', 'm3']);
    expect(filterMovements(all, { tipo: 'Venta', usuario: 'u-2' }).map((m) => m.id)).toEqual(['m3']);
    const options = movementFilterOptions(all);
    expect(options.types.map((o) => o.value)).toEqual(['', 'Gasto', 'Venta']);
    expect(options.people).toEqual([
      { value: '', label: 'Todas las personas' },
      { value: 'u-1', label: 'Ana' },
      { value: 'u-2', label: 'Bruno' },
    ]);
  });

  it('shows the channel and the document each movement came from', () => {
    const sale = { canal: 'online', ventaId: 'v-13', ventaNumero: 13, devolucionNumero: null, facturaProveedor: null };
    expect(originChannel(sale)).toBe('Online');
    expect(originChannel({ ...sale, canal: 'presencial' })).toBe('Presencial');
    expect(originChannel(null)).toBe('—');
    expect(originDocument(sale)).toBe('Venta #13');
    expect(originDocument({ ...sale, ventaNumero: null })).toBe('Venta');
    expect(originDocument({ ...sale, devolucionNumero: 4 })).toBe('Devolución #4 · Venta #13');
    const supplier = { canal: null, ventaId: null, ventaNumero: null, devolucionNumero: null, facturaProveedor: 'A-0001-00000123' };
    expect(originDocument(supplier)).toBe('Factura A-0001-00000123');
    expect(originDocument(null)).toBeNull();

    const movements: Movement[] = [
      { id: 'm1', tipo: 'Venta', monto: '300.00', descripcion: null, createdAt: opening.fechaApertura, origen: sale },
      { id: 'm2', tipo: 'Gasto', monto: '50.00', descripcion: 'Limpieza', createdAt: opening.fechaApertura, origen: null },
    ];
    const render = (showUser: boolean) =>
      renderToStaticMarkup(
        <MemoryRouter>
          <MovementsTable movements={movements} all={movements} canAct={false} busy={false} showUser={showUser} />
        </MemoryRouter>,
      );
    const html = render(true);
    expect(html).toContain('<th>Canal</th><th>Comprobante</th>');
    expect(html).toMatch(/href="\/panel\/ventas\/v-13"[^>]*>Venta #13/);
    expect(html).toContain('<td>Online</td>');
    expect(render(false)).not.toContain('Comprobante');
  });

  it('checks the Cierres date range before asking the API', () => {
    expect(shiftDateFilter(new URLSearchParams())).toEqual({ desde: '', hasta: '', query: '', error: null });
    expect(shiftDateFilter(new URLSearchParams('desde=2026-12-01')).query).toBe('desde=2026-12-01');
    expect(shiftDateFilter(new URLSearchParams('desde=2026-12-17&hasta=2026-12-17')).error).toBeNull();
    expect(shiftDateFilter(new URLSearchParams('desde=17-12-2026')).error).toMatch(/AAAA-MM-DD/);
    expect(shiftDateFilter(new URLSearchParams('desde=2026-12-17&hasta=2026-12-01'))).toMatchObject({ query: '', error: expect.stringMatching(/posterior/) });
  });

  it('previews the newest movements first and finds who opened the current shift', () => {
    expect(latestMovements([1, 2, 3, 4], 2)).toEqual([4, 3]);
    expect(currentShiftOwner([shift({ id: 'old', abiertoPor: 'Bruno', fechaCierre: '2026-12-16T20:00:00.000Z' }), shift({})])).toBe('Ana');
    expect(currentShiftOwner([shift({ fechaCierre: '2026-12-16T20:00:00.000Z' })])).toBeNull();
  });
});
