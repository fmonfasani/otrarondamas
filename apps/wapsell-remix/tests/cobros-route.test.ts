import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, postTo, sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import {
  action,
  loader,
  CALLBACK_NOTICES,
  CUIT_STATES,
  cbuText,
  cuitOutcome,
  transferOutcome,
  type CuitStatus,
} from '../app/routes/_business.panel.cobros';

describe('Cobros (Mercado Pago account, OR-B4-032/033)', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const load = async () =>
    toResponse(await runRoute(loader, {
      request: new Request('http://app.test/panel/cobros', { headers: { Cookie: await sessionCookie() } }),
      params: { lang: 'es' },
      context: {},
    }));

  it('shows the connection status', async () => {
    api.mockResolvedValueOnce(ok({ available: true, connected: true, mercadoPagoUserId: '123', liveMode: true, connectedAt: null }));
    const data = await (await load()).json();
    expect(data.status.connected).toBe(true);
    expect(api.mock.calls[0][0]).toBe('http://api.test/cobros/mercadopago');
  });

  it('tells a non-Owner it is Owner-only', async () => {
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 }));
    await expect((await load()).json()).resolves.toMatchObject({ status: null, denied: true });
  });

  it('sends the Owner to the Mercado Pago authorization the API returns', async () => {
    api.mockResolvedValueOnce(ok({ url: 'https://auth.mercadopago.com/authorization?client_id=1&state=s' }));
    const response = await postTo(action, 'cobros', [['intent', 'connect']]);
    expect(response.status).toBe(302);
    expect(response.headers.get('Location')).toBe('https://auth.mercadopago.com/authorization?client_id=1&state=s');
    expect(api.mock.calls[0]).toEqual(['http://api.test/cobros/mercadopago/conectar', expect.objectContaining({ method: 'POST' })]);
  });

  it('disconnects', async () => {
    api.mockResolvedValueOnce(new Response(null, { status: 204 }));
    const response = await postTo(action, 'cobros', [['intent', 'disconnect']]);
    await expect(response.json()).resolves.toMatchObject({ ok: true });
    expect(api.mock.calls[0]).toEqual(['http://api.test/cobros/mercadopago', expect.objectContaining({ method: 'DELETE' })]);
  });

  it('has a message for every outcome the API redirects with', () => {
    expect(Object.keys(CALLBACK_NOTICES).sort((a, b) => a.localeCompare(b))).toEqual(['cancelado', 'conectado', 'error', 'otra-cuenta']);
  });
});

describe('CUIT del negocio (OR-B4-058)', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const cuit = (estado: string | null, extra: Record<string, unknown> = {}) => ({
    disponible: true,
    cuit: '30500010912',
    cuitFormateado: '30-50001091-2',
    estado,
    razonSocial: null,
    motivo: null,
    avisos: [],
    verificadoAt: null,
    exento: false,
    vence: null,
    diasRestantes: null,
    limitado: false,
    ...extra,
  });

  it('loads the CUIT next to the Mercado Pago account', async () => {
    api.mockResolvedValueOnce(ok({ available: true, connected: false, mercadoPagoUserId: null, liveMode: null, connectedAt: null }));
    api.mockResolvedValueOnce(ok(cuit('VALIDADO')));
    const response = toResponse(await runRoute(loader, {
      request: new Request('http://app.test/panel/cobros', { headers: { Cookie: await sessionCookie() } }),
      params: {},
      context: {},
    }));
    const data = await response.json();
    expect(data.cuit.estado).toBe('VALIDADO');
    expect(api.mock.calls[1][0]).toBe('http://api.test/negocio/cuit');
  });

  it('saves the CUIT and tells the outcome', async () => {
    api.mockResolvedValueOnce(ok(cuit('FALTA_MP')));
    const response = await postTo(action, 'cobros', [['intent', 'cuit'], ['cuit', '30-50001091-2']]);
    await expect(response.json()).resolves.toEqual({ ok: true, message: cuitOutcome(cuit('FALTA_MP') as CuitStatus) });
    expect(api.mock.calls[0]).toEqual(['http://api.test/negocio/cuit', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ cuit: '30-50001091-2' }) })]);
  });

  it('a rejected CUIT shows ARCA’s reason', async () => {
    api.mockResolvedValueOnce(ok(cuit('RECHAZADO', { motivo: 'ARCA no tiene registrado ese CUIT.' })));
    const response = await postTo(action, 'cobros', [['intent', 'cuit-verify']]);
    await expect(response.json()).resolves.toEqual({ ok: false, message: 'ARCA no tiene registrado ese CUIT.' });
    expect(api.mock.calls[0]).toEqual(['http://api.test/negocio/cuit/verificar', expect.objectContaining({ method: 'POST' })]);
  });

  it('has a word for every state', () => {
    expect(Object.keys(CUIT_STATES).sort((a, b) => a.localeCompare(b))).toEqual(['FALTA_MP', 'PENDIENTE', 'RECHAZADO', 'VALIDADO']);
  });
});

describe('Transferencia (D-PAY-21)', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const account = { activo: true, alias: 'tienda.ana', cbu: '2850590940090418135201', titular: 'Ana Gómez' };
  const refusal = 'El CBU o CVU tiene 22 números y no coincide: revisalo en tu banco o billetera.';

  it('loads the transfer account after Mercado Pago and the CUIT', async () => {
    api.mockResolvedValueOnce(ok({ available: true, connected: false, mercadoPagoUserId: null, liveMode: null, connectedAt: null }));
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 }));
    api.mockResolvedValueOnce(ok({ transferencia: account }));
    const response = toResponse(await runRoute(loader, {
      request: new Request('http://app.test/panel/cobros', { headers: { Cookie: await sessionCookie() } }),
      params: {},
      context: {},
    }));
    await expect(response.json()).resolves.toMatchObject({ transfer: account });
    expect(api.mock.calls[2][0]).toBe('http://api.test/negocio/transferencia');
  });

  it('sends what the Owner typed, with the switch', async () => {
    api.mockResolvedValueOnce(ok({ transferencia: account }));
    const response = await postTo(action, 'cobros', [
      ['intent', 'transferencia'],
      ['alias', 'tienda.ana'],
      ['cbu', '28505909 40090418135201'],
      ['titular', 'Ana Gómez'],
      ['activo', 'true'],
    ]);
    await expect(response.json()).resolves.toEqual({ ok: true, message: transferOutcome(account) });
    const [url, init] = api.mock.calls[0];
    expect(url).toBe('http://api.test/negocio/transferencia');
    expect(init).toMatchObject({ method: 'PUT' });
    expect(JSON.parse(String(init?.body))).toEqual({
      activo: true,
      alias: 'tienda.ana',
      cbu: '28505909 40090418135201',
      titular: 'Ana Gómez',
    });
  });

  it('turns it off when the box is not checked, and shows the API reason', async () => {
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: refusal }), { status: 400 }));
    const response = await postTo(action, 'cobros', [['intent', 'transferencia'], ['cbu', '1']]);
    expect(JSON.parse(String(api.mock.calls[0][1]?.body)).activo).toBe(false);
    await expect(response.json()).resolves.toEqual({ ok: false, message: refusal });
  });

  it('says whether the store now offers transfers, and splits the CBU in its two blocks', () => {
    expect(transferOutcome(account)).toContain('tu tienda ofrece pagar por transferencia');
    expect(transferOutcome({ ...account, activo: false })).toContain('hasta que la actives');
    expect(cbuText('2850590940090418135201')).toBe('28505909 40090418135201');
  });
});
