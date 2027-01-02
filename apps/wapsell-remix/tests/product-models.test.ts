import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createRoutesStub } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, runRoute, sessionCookie, stubApi, toResponse } from './helpers/route';
import StockByModelPage, { loader } from '../app/routes/_business.panel.inventario_.modelos';
import StockCountPage from '../app/routes/_business.panel.inventario_.conteo';
import { groupByColor, matchesModel, sizeLabel, stockModels } from '../app/utils/product-models';

const row = (productoId: string, modelo: string | null, color: string | null, talle: string | null, disponible = 1) => ({
  productoId,
  nombre: [modelo ?? 'Yerba', color, talle && `Talle ${talle}`].filter(Boolean).join(' - '),
  codigoInterno: `C-${productoId}`,
  unidadBase: 'UNIDAD',
  controlaVencimiento: false,
  lotes: [],
  variante: modelo ? { modelo, color, talle } : null,
  stockTotal: disponible,
  reservado: 0,
  disponible,
  stockMinimo: 0,
  stockBajo: false,
});
const rows = [
  row('1', 'Croc', 'negra', '40', 2),
  row('2', 'Croc', 'Negra', '9', 1),
  row('3', null, null, null, 5),
  row('4', 'Croc', 'gris', '36', 0),
  row('5', 'Cintos', null, null, 59),
];

describe('products by model and colour', () => {
  it('groups by colour whatever its case, with the sizes from small to large', () => {
    const groups = groupByColor(rows);
    expect(groups.map((g) => [g.title, g.rows.map((r) => r.productoId)])).toEqual([
      ['Croc · negra', ['2', '1']],
      [null, ['3']],
      ['Croc · gris', ['4']],
      [null, ['5']],
    ]);
    expect(sizeLabel(rows[0])).toBe('Talle 40');
    expect(sizeLabel(rows[2])).toBe('Yerba');
  });

  it('adds up each model and says how many of its sizes ran out', () => {
    const models = stockModels(rows);
    expect(models.map((m) => [m.modelo, m.total, m.agotados, m.colores.length])).toEqual([
      ['Cintos', 59, 0, 1],
      ['Croc', 3, 1, 2],
      ['Yerba', 5, 0, 1],
    ]);
    expect(matchesModel(models[1], 'croc GRIS')).toBe(true);
    expect(matchesModel(models[1], 'croc rosa')).toBe(false);
  });
});

describe('stock by model and count screens', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
    api.mockImplementation(async () => ok(rows));
  });
  afterEach(() => vi.unstubAllGlobals());

  const load = async (query = '') =>
    toResponse(
      await runRoute(loader, {
        request: new Request(`http://app.test/panel/inventario/modelos${query}`, { headers: { Cookie: await sessionCookie() } }),
        params: {},
        context: {},
      }),
    ).json();

  it('lists only what has a model, and filters the ones with sizes at zero', async () => {
    const all = await load();
    expect(all).toMatchObject({ available: true, units: 62, page: { total: 2 } });
    expect(api.mock.calls[0][0]).toBe('http://api.test/inventario/stock');
    const missing = await load('?falta=1');
    expect(missing.page.rows.map((m: { modelo: string }) => m.modelo)).toEqual(['Croc']);
  });

  const html = (Component: () => React.ReactNode, loaderData: unknown) => {
    const Stub = createRoutesStub([{ id: 'page', path: '/', Component }]);
    return renderToStaticMarkup(createElement(Stub, { hydrationData: { loaderData: { page: loaderData } } }));
  };

  it('draws each colour with its sizes side by side', async () => {
    const page = html(StockByModelPage, await load());
    expect(page).toContain('Croc gris, Talle 36: 0');
    expect(page).toContain('is-out');
    expect(page).toContain('62 unidades disponibles en 2 modelos');
  });

  it('counts size by size under the model and colour, with its total', () => {
    const page = html(StockCountPage, { sheet: { hayMas: false, productos: rows }, daily: [], families: [] });
    expect(page).toContain('Croc · negra');
    expect(page).toContain('<b>Talle 9</b>');
    expect(page).toContain('<b>Yerba</b>');
    // Every product still posts its own row.
    expect(page.match(/name="contado"/g)).toHaveLength(5);
  });
});
