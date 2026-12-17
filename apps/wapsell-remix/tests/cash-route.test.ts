import { runRoute, toResponse } from "./helpers/route";
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commitSession, getSession } from '../app/services/auth.server';
import { action, cashState } from '../app/routes/_business.panel.caja';

// Business panel "Caja", wired to POST /caja/apertura, /caja/movimientos, /caja/arqueo, /caja/cierre.
async function post(fields: Record<string, string>) {
  const session = await getSession();
  session.set('jwt', 'jwt-token');
  const cookie = (await commitSession(session)).split(';')[0];
  return toResponse(await runRoute(action, {
    request: new Request('http://app.test/panel/caja', {
      method: 'POST',
      body: new URLSearchParams(fields),
      headers: { Cookie: cookie },
    }),
    params: { lang: 'es' },
    context: {},
  }));
}
const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

describe('cash route', () => {
  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api.test';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(ok({ id: 'u-1' })));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('opens the register with a decimal-comma amount', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(ok({ id: 'a-1' }));
    const response = await post({ intent: 'open', montoInicial: '5000,50' });
    await expect(response.json()).resolves.toMatchObject({ ok: true });
    const [url, init] = vi.mocked(fetch).mock.calls[1] as [string, RequestInit];
    expect(url).toBe('http://api.test/caja/apertura');
    expect(init.body).toBe(JSON.stringify({ montoInicial: 5000.5 }));
  });

  it('asks why the opening amount differs from the last closing before calling the API (D-CASH-25)', async () => {
    const response = await post({ intent: 'open', montoInicial: '1000', montoSugerido: '1500.5', motivoMontoInicial: ' ab ' });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ ok: false, message: expect.stringMatching(/último cierre/) });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('opens with the last closing amount and no reason, or with another amount and its reason (D-CASH-25)', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(ok({ id: 'a-2' }));
    await post({ intent: 'open', montoInicial: '1500,50', montoSugerido: '1500.5', motivoMontoInicial: '' });
    expect((vi.mocked(fetch).mock.calls[1][1] as RequestInit).body).toBe(JSON.stringify({ montoInicial: 1500.5 }));
    vi.mocked(fetch).mockResolvedValueOnce(ok({ id: 'u-1' })).mockResolvedValueOnce(ok({ id: 'a-3' }));
    await post({ intent: 'open', montoInicial: '1000', montoSugerido: '1500.5', motivoMontoInicial: ' Cambio para el banco ' });
    expect((vi.mocked(fetch).mock.calls[3][1] as RequestInit).body).toBe(
      JSON.stringify({ montoInicial: 1000, motivoMontoInicial: 'Cambio para el banco' }),
    );
  });

  it('rejects a non-positive amount without calling the API', async () => {
    const response = await post({ intent: 'movement', tipo: 'Gasto', monto: '0' });
    expect(response.status).toBe(400);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('sends a manual movement and omits an empty description', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(ok({ id: 'm-1' }));
    await post({ intent: 'movement', tipo: 'Ingreso', monto: '300', descripcion: '  ' });
    expect((vi.mocked(fetch).mock.calls[1][1] as RequestInit).body).toBe(JSON.stringify({ tipo: 'Ingreso', monto: 300 }));
  });

  it.each(['Gasto', 'Egreso', 'Retiro'])('asks for a description on %s before calling the API (VAL-CASH-05)', async (tipo) => {
    const response = await post({ intent: 'movement', tipo, monto: '300', descripcion: ' ab ' });
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ ok: false, message: expect.stringMatching(/obligatoria/) });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('sends the trimmed description of an outflow', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(ok({ id: 'm-2' }));
    await post({ intent: 'movement', tipo: 'Retiro', monto: '300', descripcion: ' Depósito en el banco ' });
    expect((vi.mocked(fetch).mock.calls[1][1] as RequestInit).body).toBe(
      JSON.stringify({ tipo: 'Retiro', monto: 300, descripcion: 'Depósito en el banco' }),
    );
  });

  it('shows the API reason when the register cannot be closed', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'No se puede cerrar la caja sin un arqueo previo del turno' }), { status: 400 }),
    );
    const response = await post({ intent: 'close' });
    await expect(response.json()).resolves.toEqual({ ok: false, message: 'No se puede cerrar la caja sin un arqueo previo del turno' });
  });

  // POST /caja/arqueo answers { arqueo, requiereAutorizacion } (CashRegisterService.countCash).
  it('returns the expected, counted and difference figures of a shift count', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      ok({ arqueo: { efectivoEsperado: '5850', efectivoContado: '5800', diferencia: '-50' }, requiereAutorizacion: false }),
    );
    const response = await post({ intent: 'count', usuarioEntranteId: 'u-2', efectivoContado: '5800', pinEntrante: '1234' });
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      count: { efectivoEsperado: '5850', efectivoContado: '5800', diferencia: '-50' },
      requiereAutorizacion: false,
    });
  });

  it('says when the difference of a shift count needs an authorization', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      ok({ arqueo: { efectivoEsperado: '5850', efectivoContado: '3000', diferencia: '-2850' }, requiereAutorizacion: true }),
    );
    const response = await post({ intent: 'count', usuarioEntranteId: 'u-2', efectivoContado: '3000', pinEntrante: '1234' });
    await expect(response.json()).resolves.toMatchObject({ ok: true, requiereAutorizacion: true });
  });

  it('asks for the PIN of whoever receives the cash before calling the API (D-CASH-05)', async () => {
    const response = await post({ intent: 'count', usuarioEntranteId: 'u-2', efectivoContado: '3000', pinEntrante: '12' });
    expect(response.status).toBe(400);
    expect(fetch).toHaveBeenCalledTimes(1); // only the session check, never /caja/arqueo
  });

  it('counts alone without someone receiving the shift nor a PIN (BR-CASH-041)', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      ok({ arqueo: { efectivoEsperado: '5850', efectivoContado: '3000', diferencia: '-2850', sinRelevo: true }, requiereAutorizacion: false }),
    );
    const response = await post({ intent: 'count', sinRelevo: 'true', efectivoContado: '3000', motivoSinRelevo: ' Faltante del vuelto ' });
    await expect(response.json()).resolves.toMatchObject({ ok: true, requiereAutorizacion: false });
    const [url, init] = vi.mocked(fetch).mock.calls[1] as [string, RequestInit];
    expect(url).toBe('http://api.test/caja/arqueo');
    expect(init.body).toBe(JSON.stringify({ sinRelevo: true, efectivoContado: 3000, motivoSinRelevo: 'Faltante del vuelto' }));
  });

  it('leaves out an empty reason of a count done alone', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(ok({ arqueo: { diferencia: '0' }, requiereAutorizacion: false }));
    await post({ intent: 'count', sinRelevo: 'true', efectivoContado: '5850', motivoSinRelevo: ' ' });
    expect((vi.mocked(fetch).mock.calls[1][1] as RequestInit).body).toBe(JSON.stringify({ sinRelevo: true, efectivoContado: 5850 }));
  });

  it('asks for a reason of at least 3 characters before calling the API', async () => {
    const response = await post({ intent: 'count', sinRelevo: 'true', efectivoContado: '3000', motivoSinRelevo: 'ab' });
    expect(response.status).toBe(400);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('cash register state', () => {
  it('after a shift count the register is neither open nor closed: it only waits to be closed', () => {
    expect(cashState('ABIERTA').key).toBe('open');
    expect(cashState('EN_ARQUEO')).toMatchObject({ key: 'counted', label: 'En arqueo' });
    expect(cashState('CERRADA').key).toBe('closed');
  });
});
