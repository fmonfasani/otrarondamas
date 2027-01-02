import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createMemoryRouter, RouterProvider } from 'react-router';

vi.mock('~/services/auth.server', async (original) => ({
  ...(await original<typeof import('~/services/auth.server')>()),
  requireAuth: vi.fn(async () => 'token'),
}));

import TransferPage, { action as take } from '~/routes/_business.panel.inventario_.transferencias_.$transferenciaId';
import { action as ask } from '~/routes/_business.panel.inventario_.transferencias_.nueva';
import {
  ageOf,
  quantityOf,
  receptionText,
  requestBodyFrom,
  stepBodyFrom,
  type SentLot,
  type Transfer,
  type TransferStep,
} from '~/utils/stock-transfers';

/** SSD-SUC-001 E3 (SUC-V06, V07) — what the panel sends of a transfer, and what it offers. */
const form = (fields: Array<[string, string]>) => {
  const body = new FormData();
  for (const [name, value] of fields) body.append(name, value);
  return body;
};
const lot = (rest: Partial<SentLot> = {}): SentLot => ({
  id: 'l1',
  numeroLote: 'A-1',
  vencimiento: '2031-05-01T00:00:00.000Z',
  cantidad: 100,
  recibido: 0,
  daniado: 0,
  faltante: 0,
  perdido: 0,
  aparecido: 0,
  devuelto: 0,
  ...rest,
});
const transfer = (pasos: TransferStep[], rest: Partial<Transfer> = {}, sent = lot()): Transfer => ({
  id: 't1',
  numero: 7,
  estado: 'EN_TRANSITO',
  version: 4,
  nota: null,
  motivo: null,
  createdAt: '2027-01-02T10:00:00.000Z',
  origen: { id: 'n', nombre: 'Norte' },
  destino: { id: 'c', nombre: 'Centro' },
  pasos,
  items: [
    {
      id: 'i1',
      productoId: 'p1',
      nombre: 'Yerba',
      codigoInterno: 'YER-1',
      unidadBase: 'UNIDAD',
      solicitado: 100,
      aprobado: 100,
      despachado: 100,
      recibido: sent.recibido,
      daniado: sent.daniado,
      faltante: sent.faltante,
      lotes: [sent],
    },
  ],
  historial: [{ id: 'e1', hacia: 'SOLICITADA', detalle: { paso: 'pedir' }, createdAt: '2027-01-02T10:00:00.000Z', usuario: { nombre: 'Ana' } }],
  ...rest,
});

describe('quantities as people write them', () => {
  it('takes a comma or a point, and nothing that is not a quantity', () => {
    expect(['1,5', '1.5', ' 20 ', ''].map(quantityOf)).toEqual([1.5, 1.5, 20, 0]);
    for (const odd of ['-1', '1,2345', 'dos', '1e3']) expect(quantityOf(odd)).toBeNaN();
  });

  it('says how old it is', () => {
    const now = Date.parse('2027-01-10T10:00:00Z');
    expect([ageOf('2027-01-10T09:00:00Z', now), ageOf('2027-01-09T09:00:00Z', now), ageOf('2027-01-02T10:00:00Z', now)]).toEqual([
      'hoy',
      'hace 1 día',
      'hace 8 días',
    ]);
  });
});

describe('asking for goods', () => {
  const base: Array<[string, string]> = [
    ['origen', 'n'],
    ['destino', 'c'],
    ['clave', 'k1'],
  ];

  it('pairs each product with its quantity', () => {
    const parsed = requestBodyFrom(form([...base, ['producto', 'p1'], ['cantidad', '2,5'], ['producto', 'p2'], ['cantidad', '3'], ['nota', ' finde ']]));
    expect(parsed).toEqual({
      ok: true,
      body: {
        origenSucursalId: 'n',
        destinoSucursalId: 'c',
        nota: 'finde',
        items: [
          { productoId: 'p1', cantidad: 2.5 },
          { productoId: 'p2', cantidad: 3 },
        ],
        idempotencyKey: 'k1',
      },
    });
  });

  it('asks again for what is missing before calling the API', () => {
    expect(requestBodyFrom(form([['origen', 'n'], ['destino', 'n']]))).toMatchObject({ ok: false, message: /distintas/ });
    expect(requestBodyFrom(form(base))).toMatchObject({ ok: false, message: /al menos un producto/ });
    expect(requestBodyFrom(form([...base, ['producto', 'p1'], ['cantidad', '0']]))).toMatchObject({ ok: false, message: /mayor a cero/ });
  });
});

describe('each step', () => {
  const base: Array<[string, string]> = [
    ['version', '4'],
    ['clave', 'k2'],
  ];

  it('sends the version that was read, its key and only its own quantities', () => {
    expect(stepBodyFrom('despachar', form([...base, ['aprobado:i1', '5']]))).toEqual({ ok: true, body: { version: 4, idempotencyKey: 'k2' } });
    expect(stepBodyFrom('aprobar', form([...base, ['aprobado:i1', '80'], ['motivo', 'x']]))).toEqual({
      ok: true,
      body: { version: 4, idempotencyKey: 'k2', items: [{ itemId: 'i1', aprobado: 80 }] },
    });
    const received = form([...base, ['recibido:l1', '95'], ['daniado:l1', ''], ['faltante:l1', '5'], ['motivo', 'Faltó una caja']]);
    expect(stepBodyFrom('recibir', received)).toEqual({
      ok: true,
      body: { version: 4, idempotencyKey: 'k2', motivo: 'Faltó una caja', lotes: [{ loteId: 'l1', recibido: 95, daniado: 0, faltante: 5 }] },
    });
  });

  it('needs the reason where the rules ask for it', () => {
    const received = (missing: string) => stepBodyFrom('recibir', form([...base, ['recibido:l1', '95'], ['faltante:l1', missing]]));
    expect(received('5')).toMatchObject({ ok: false });
    expect(received('')).toMatchObject({ ok: true });
    expect(stepBodyFrom('rechazar', form(base))).toMatchObject({ ok: false });
    expect(stepBodyFrom('resolver', form([...base, ['perdido:l1', '5']]))).toMatchObject({ ok: false });
    expect(stepBodyFrom('cancelar', form(base))).toMatchObject({ ok: true });
  });
});

describe('what is being received adds up before saving (SUC-V07)', () => {
  it('95 of 100 and 5 missing', () => {
    const typed = { 'recibido:l1': '95', 'faltante:l1': '5' };
    expect(receptionText([lot()], typed)).toEqual({ ok: true, text: 'Entran 95, 5 quedan como diferencia, no queda nada en camino.' });
    expect(receptionText([lot()], { 'recibido:l1': '60' }).text).toMatch(/40 siguen en camino/);
    expect(receptionText([lot({ recibido: 60 })], {}).text).toBe('Entran 40, no queda nada en camino.');
  });

  it('never more than what was on the way', () => {
    expect(receptionText([lot()], { 'faltante:l1': '5' })).toMatchObject({ ok: false });
    expect(receptionText([lot()], { 'recibido:l1': 'x' })).toMatchObject({ ok: false });
  });
});

describe('the screen', () => {
  const draw = (value: Transfer) => {
    const router = createMemoryRouter([{ id: 'page', path: '/', element: <TransferPage /> }], {
      hydrationData: { loaderData: { page: { transfer: value, clave: 'k3' } } },
    });
    return renderToStaticMarkup(<RouterProvider router={router} />);
  };

  it('offers only the steps of this person', () => {
    const receiving = draw(transfer(['recibir']));
    expect(receiving).toContain('Guardar lo recibido');
    expect(receiving).toContain('name="version" value="4"');
    expect(receiving).not.toContain('Cancelar la transferencia');
    expect(draw(transfer([]))).toContain('El paso que sigue es de otra persona.');
    expect(draw(transfer([], { estado: 'CERRADA' }))).not.toContain('otra persona');
  });

  it('asks how each difference ended', () => {
    const html = draw(transfer(['resolver'], { estado: 'CON_DIFERENCIA' }, lot({ recibido: 95, faltante: 5 })));
    expect(html).toContain('Apareció en Centro');
    expect(html).toContain('Volvió a Norte');
    expect(html).toMatch(/name="perdido:l1"[^>]*value="5"/);
  });
});

describe('the routes', () => {
  const fetchMock = vi.fn();
  const post = (fields: Array<[string, string]>, params = {}) =>
    ({ request: new Request('http://panel.test/x', { method: 'POST', body: form(fields) }), params, context: {} }) as never;
  beforeEach(() => {
    vi.stubEnv('API_BASE_URL', 'http://api.test');
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset().mockImplementation(
      async () => new Response(JSON.stringify({ id: 't1' }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('take the step on this transfer, and none that does not exist', async () => {
    await take(post([['paso', 'despachar'], ['version', '3'], ['clave', 'k']], { transferenciaId: 't1' }));
    expect(new URL(String(fetchMock.mock.calls[0][0])).pathname).toBe('/inventario/transferencias/t1/despachar');
    fetchMock.mockClear();
    const odd = (await take(post([['paso', '../otra']], { transferenciaId: 't1' }))) as { init: { status: number } };
    expect(odd.init.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('open the transfer that was just asked for', async () => {
    const answer = (await ask(post([['origen', 'n'], ['destino', 'c'], ['producto', 'p1'], ['cantidad', '1'], ['clave', 'k']]))) as Response;
    expect(answer.headers.get('Location')).toBe('/panel/inventario/transferencias/t1');
  });
});
