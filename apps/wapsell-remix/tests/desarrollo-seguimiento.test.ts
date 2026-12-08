import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, ok, sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import { action as seguimientoAction } from '../app/routes/_platform.$lang.platform-admin.desarrollo_.seguimiento';
import { loader as tableroLoader } from '../app/routes/_platform.$lang.platform-admin.desarrollo_.tablero';
import { criticidadTone, elementoPath, riesgoCode } from '../app/utils/desarrollo';

const ID = '11111111-2222-3333-4444-555555555555';
const OTHER = '66666666-7777-8888-9999-000000000000';

describe('tracking helpers', () => {
  it('codes, tones and paths', () => {
    expect(riesgoCode(4, 'BLOQUEO')).toBe('BLQ-004');
    expect(riesgoCode(4, 'RIESGO')).toBe('RSK-004');
    expect(criticidadTone(9)).toBe('danger');
    expect(criticidadTone(4)).toBe('warning');
    expect(criticidadTone(1)).toBe('info');
    expect(elementoPath('es', 'PROYECTO', ID)).toBe(`/es/platform-admin/desarrollo/proyectos/${ID}`);
    expect(elementoPath('es', 'CICLO', ID)).toBe('/es/platform-admin/desarrollo/evolucion');
  });
});

describe('tracking routes', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const post = async (pairs: Array<[string, string]>) => ({
    request: new Request('http://app.test/es/platform-admin/desarrollo/seguimiento', {
      method: 'POST',
      body: formBody(pairs),
      headers: { Cookie: await sessionCookie() },
    }),
    params: { lang: 'es' },
    context: {},
  });
  const body = (i = 0) => JSON.parse(String(api.mock.calls[i][1]?.body));

  it('a decision carries every element it affects', async () => {
    api.mockResolvedValueOnce(ok({}));
    await runRoute(
      seguimientoAction,
      await post([
        ['intent', 'decision-create'],
        ['titulo', 'D1: tablas del motor'],
        ['afecta', `PROYECTO:${ID}`],
        ['afecta', `TICKET:${OTHER}`],
      ]),
    );
    expect(api.mock.calls[0][0]).toBe('http://api.test/platform-admin/desarrollo/decisiones');
    expect(body().afecta).toEqual([
      { tipoEntidad: 'PROYECTO', entidadId: ID },
      { tipoEntidad: 'TICKET', entidadId: OTHER },
    ]);
  });

  it('a risk names its element by type and id', async () => {
    api.mockResolvedValueOnce(ok({}));
    await runRoute(
      seguimientoAction,
      await post([
        ['intent', 'risk-create'],
        ['tipo', 'BLOQUEO'],
        ['elemento', `PROYECTO:${ID}`],
        ['descripcion', 'Espera D1'],
        ['probabilidad', 'ALTO'],
        ['impacto', 'ALTO'],
      ]),
    );
    expect(body()).toMatchObject({ tipo: 'BLOQUEO', tipoEntidad: 'PROYECTO', entidadId: ID, probabilidad: 'ALTO' });
  });

  it('a dependency goes from origin to destination', async () => {
    api.mockResolvedValueOnce(ok({}));
    await runRoute(
      seguimientoAction,
      await post([['intent', 'dep-create'], ['origen', `TICKET:${OTHER}`], ['tipo', 'BLOQUEA'], ['destino', `PROYECTO:${ID}`]]),
    );
    expect(body()).toMatchObject({ tipoOrigen: 'TICKET', origenId: OTHER, tipoDestino: 'PROYECTO', destinoId: ID, tipo: 'BLOQUEA' });
  });

  it("shows the API's refusal as a message", async () => {
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Esa dependencia ya está registrada' }), { status: 409 }));
    const response = toResponse(
      await runRoute(seguimientoAction, await post([['intent', 'dep-create'], ['origen', `TICKET:${OTHER}`], ['tipo', 'BLOQUEA'], ['destino', `PROYECTO:${ID}`]])),
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ ok: false, message: 'Esa dependencia ya está registrada' });
  });

  it('the dashboard comes from the API', async () => {
    api.mockResolvedValueOnce(ok({ cicloActivo: null }));
    await runRoute(tableroLoader, {
      request: new Request('http://app.test/es/platform-admin/desarrollo/tablero', { headers: { Cookie: await sessionCookie() } }),
      params: { lang: 'es' },
      context: {},
    });
    expect(api.mock.calls[0][0]).toBe('http://api.test/platform-admin/desarrollo/tablero');
  });
});
