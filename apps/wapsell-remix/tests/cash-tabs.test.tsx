import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShiftKpis, ShiftStatusCard, ShiftSummaryCard } from '../app/components/panel/CashParts';
import { loader as summaryLoader } from '../app/routes/_business.panel.caja';
import { loader as countLoader } from '../app/routes/_business.panel.caja_.arqueo';
import { loader as closingsLoader } from '../app/routes/_business.panel.caja_.cierres';
import { loader as movementsLoader } from '../app/routes/_business.panel.caja_.movimientos';
import { currentShiftOwner, latestMovements, openingNeedsReason, type CashStatus, type ShiftRow } from '../app/utils/cash';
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
  return { body: await response.json(), urls: api.mock.calls.map(([url]) => url.replace('http://api.test', '')) };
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

  it('previews the newest movements first and finds who opened the current shift', () => {
    expect(latestMovements([1, 2, 3, 4], 2)).toEqual([4, 3]);
    expect(currentShiftOwner([shift({ id: 'old', abiertoPor: 'Bruno', fechaCierre: '2026-12-16T20:00:00.000Z' }), shift({})])).toBe('Ana');
    expect(currentShiftOwner([shift({ fechaCierre: '2026-12-16T20:00:00.000Z' })])).toBeNull();
  });
});
