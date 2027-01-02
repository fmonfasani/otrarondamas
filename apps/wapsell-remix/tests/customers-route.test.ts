import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, postTo, sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import { action, customerAbilities, customerBody, customersQuery, loader, pageOf } from '../app/routes/_business.panel.clientes';

const formOf = (pairs: Array<[string, string]>) => {
  const form = new FormData();
  for (const [k, v] of pairs) form.append(k, v);
  return form;
};

describe('customer helpers', () => {
  it('mirrors the matrix: Gestor de stock does not manage customers', () => {
    expect(customerAbilities('VENDEDOR').manage).toBe(true);
    expect(customerAbilities('GESTOR_DE_STOCK').manage).toBe(false);
  });

  it('builds create and update bodies without sending an empty email', () => {
    expect(customerBody(formOf([['nombre', ' Ana '], ['email', ''], ['telefono', '11 5555'], ['direccion', '']]), false)).toEqual({
      ok: true,
      body: { nombre: 'Ana', telefono: '11 5555' },
    });
    expect(customerBody(formOf([['nombre', 'Ana'], ['email', ''], ['telefono', ''], ['direccion', '']]), true)).toEqual({
      ok: true,
      body: { nombre: 'Ana', telefono: '', direccion: '' },
    });
    expect(customerBody(formOf([['nombre', '']]), false)).toMatchObject({ ok: false });
    expect(customerBody(formOf([['nombre', 'Ana'], ['email', 'no-es-email']]), false)).toMatchObject({ ok: false });
  });

  it('sends the data to invoice (D-CUS-03): clean number, empty clears on edit', () => {
    const fiscal = (pairs: Array<[string, string]>) =>
      formOf(Object.entries({ nombre: 'Ana', tipoDocumento: '', numeroDocumento: '', condicionIvaReceptor: '', razonSocial: '', ...Object.fromEntries(pairs) }));
    expect(customerBody(fiscal([['tipoDocumento', 'CUIT'], ['numeroDocumento', '20-12345678-6'], ['condicionIvaReceptor', 'MONOTRIBUTO']]), false)).toEqual({
      ok: true,
      body: { nombre: 'Ana', tipoDocumento: 'CUIT', numeroDocumento: '20123456786', condicionIvaReceptor: 'MONOTRIBUTO' },
    });
    expect(customerBody(fiscal([['tipoDocumento', 'CUIT']]), true)).toMatchObject({
      ok: true,
      body: { tipoDocumento: null, numeroDocumento: null, condicionIvaReceptor: null, razonSocial: null },
    });
    expect(customerBody(fiscal([['numeroDocumento', '20123456786']]), false)).toMatchObject({ ok: false, message: 'Elegí el tipo de documento.' });
    expect(customerBody(fiscal([['tipoDocumento', 'DNI'], ['numeroDocumento', '12a45']]), false)).toMatchObject({ ok: false });
    // A form without the block (another screen) sends none of it.
    const without = customerBody(formOf([['nombre', 'Ana']]), true);
    expect(without.ok && Object.keys(without.body)).toEqual(['nombre', 'telefono', 'direccion']);
  });
});

describe('customers route', () => {
  let api: ReturnType<typeof stubApi>;
  const post = (pairs: Array<[string, string]>) => postTo(action, 'clientes', pairs);
  beforeEach(() => {
    api = stubApi('VENDEDOR');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('creates a customer and opens its card', async () => {
    api.mockResolvedValueOnce(ok({ id: 'c-9' }));
    const response = await post([['intent', 'create'], ['nombre', 'Ana López'], ['email', 'ana@ejemplo.com']]);
    expect(response.headers.get('Location')).toBe('/panel/clientes?c=c-9&guardado=1');
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({ nombre: 'Ana López', email: 'ana@ejemplo.com' });
  });

  it('gives a customer a low and brings them back (D-CUS-01)', async () => {
    api.mockResolvedValueOnce(ok({ id: 'c-1', activo: false }));
    const low = await post([['intent', 'active'], ['customerId', 'c-1'], ['activo', 'false']]);
    expect(api.mock.calls[0][0]).toContain('/clientes/c-1');
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({ activo: false });
    await expect(low.json()).resolves.toMatchObject({ ok: true, message: expect.stringContaining('Diste de baja') });
    api.mockResolvedValueOnce(ok({ id: 'c-1', activo: true }));
    await post([['intent', 'active'], ['customerId', 'c-1'], ['activo', 'true']]);
    expect(JSON.parse(String(api.mock.calls[1][1]?.body))).toEqual({ activo: true });
  });

  it('shows the API reason for a duplicate email', async () => {
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Ya existe un cliente con el email ana@ejemplo.com' }), { status: 400 }));
    const response = await post([['intent', 'create'], ['nombre', 'Ana'], ['email', 'ana@ejemplo.com']]);
    await expect(response.json()).resolves.toEqual({ ok: false, message: 'Ya existe un cliente con el email ana@ejemplo.com' });
  });

  it('reuses the direct conversation with the customer when there is one', async () => {
    api.mockResolvedValueOnce(
      ok([
        {
          id: 'conv-1',
          viewerAccess: { canSend: true, mode: 'PARTICIPANT' },
          participants: [
            { userId: 'u-1', customerId: null },
            { userId: null, customerId: 'c-1' },
          ],
        },
      ]),
    );
    const response = await post([['intent', 'message'], ['customerId', 'c-1']]);
    expect(response.headers.get('Location')).toBe('/panel/mensajes?c=conv-1');
    expect(api).toHaveBeenCalledTimes(1);
  });

  it('starts a direct conversation with the customer otherwise', async () => {
    api.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok({ id: 'conv-new' }));
    const response = await post([['intent', 'message'], ['customerId', 'c-1']]);
    expect(response.headers.get('Location')).toBe('/panel/mensajes?c=conv-new');
    expect(JSON.parse(String(api.mock.calls[1][1]?.body))).toEqual({ type: 'DIRECT', participantUserIds: [], participantCustomerIds: ['c-1'] });
  });

  it('shows only this customer orders in the card', async () => {
    api.mockImplementation(async (url) => {
      if (url.includes('/clientes?')) return ok({ clientes: [{ id: 'c-1', nombre: 'Ana' }], total: 1, pagina: 1, porPagina: 10 });
      if (url.endsWith('/clientes/c-1')) return ok({ id: 'c-1', nombre: 'Ana' });
      if (url.endsWith('/pedidos'))
        return ok([
          { id: 'o-1', clienteId: 'c-1', estado: 'RECIBIDO', total: '100', createdAt: '2026-11-11T10:00:00Z' },
          { id: 'o-2', clienteId: 'c-2', estado: 'RECIBIDO', total: '200', createdAt: '2026-11-11T10:00:00Z' },
        ]);
      return ok({});
    });
    const response = toResponse(await runRoute(loader, {
      request: new Request('http://app.test/panel/clientes?c=c-1', { headers: { Cookie: await sessionCookie() } }),
      params: { lang: 'es' },
      context: {},
    }));
    const data = await response.json();
    expect(data.orders.map((o: { id: string }) => o.id)).toEqual(['o-1']);
  });

  it('asks the API for one page and the cards, and shows the last page when asked past it (D-CUS-09)', async () => {
    api.mockImplementation(async (url) => {
      if (url.includes('/clientes/resumen')) return ok({ total: 12, recientes: 2, frecuentes: 3, vip: 1, mayoristas: 4 });
      if (url.includes('/clientes?')) {
        const pagina = Number(new URL(url, 'http://api.test').searchParams.get('pagina'));
        return ok({ clientes: pagina === 2 ? [{ id: 'c-11', nombre: 'Kiki' }] : [], total: 11, pagina, porPagina: 10 });
      }
      return ok({});
    });
    const response = toResponse(await runRoute(loader, {
      request: new Request('http://app.test/panel/clientes?q=ki&nivel=VIP&pagina=7', { headers: { Cookie: await sessionCookie() } }),
      params: { lang: 'es' },
      context: {},
    }));
    const data = await response.json();
    const asked = api.mock.calls.map((call) => String(call[0]));
    expect(asked.some((u) => u.includes('/clientes?pagina=7&porPagina=10&search=ki&nivel=VIP'))).toBe(true);
    expect(asked.some((u) => u.includes('/clientes?pagina=2&porPagina=10&search=ki&nivel=VIP'))).toBe(true);
    expect(data.page).toMatchObject({ page: 2, pages: 2, total: 11, from: 11, to: 11 });
    expect(data.kpis).toEqual({ total: 12, recent: 2, frequent: 3, vip: 1, wholesale: 4 });
  });

  it('builds the page query and shape', () => {
    expect(customersQuery('', '', 1)).toBe('/clientes?pagina=1&porPagina=10');
    expect(pageOf([], 0, 1)).toEqual({ rows: [], page: 1, pages: 1, total: 0, from: 0, to: 0 });
  });

  it('brings what the selected customer owes, and nothing when the role does not see it (D-ACC-04)', async () => {
    const debt = { deuda: '599.99', ventas: [{ id: 'v-1', numero: 1, fecha: '2026-12-01T10:00:00Z', total: '1200.00', saldo: '500.00' }] };
    const page = { clientes: [{ id: 'c-1', nombre: 'Ana' }], total: 1, pagina: 1, porPagina: 10 };
    api.mockImplementation(async (url) => {
      if (url.endsWith('/clientes/c-1/deuda')) return ok(debt);
      if (url.endsWith('/clientes/c-1')) return ok({ id: 'c-1', nombre: 'Ana' });
      if (url.includes('/clientes?')) return ok(page);
      return ok([]);
    });
    const load = async () => (await toResponse(await runRoute(loader, {
      request: new Request('http://app.test/panel/clientes?c=c-1', { headers: { Cookie: await sessionCookie() } }),
      params: { lang: 'es' },
      context: {},
    })).json());
    expect((await load()).debt).toEqual(debt);
    api.mockImplementation(async (url) => {
      if (url.endsWith('/deuda')) return new Response(JSON.stringify({ message: 'Tu rol no ve lo que deben los clientes' }), { status: 403 });
      if (url.endsWith('/clientes/c-1')) return ok({ id: 'c-1', nombre: 'Ana' });
      if (url.includes('/clientes?')) return ok(page);
      return ok([]);
    });
    expect((await load()).debt).toBeNull();
  });
});
