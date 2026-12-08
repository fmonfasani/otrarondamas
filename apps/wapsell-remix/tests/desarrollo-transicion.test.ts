import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, ok, sessionCookie, stubApi, runRoute } from './helpers/route';
import { action as evolucionAction } from '../app/routes/_platform.$lang.platform-admin.desarrollo_.evolucion';
import { action as releasesAction } from '../app/routes/_platform.$lang.platform-admin.desarrollo_.releases';

const ID = '11111111-2222-3333-4444-555555555555';

describe('transition and release routes', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const post = async (path: string, pairs: Array<[string, string]>) => ({
    request: new Request(`http://app.test${path}`, { method: 'POST', body: formBody(pairs), headers: { Cookie: await sessionCookie() } }),
    params: { lang: 'es' },
    context: {},
  });
  const body = (i = 0) => JSON.parse(String(api.mock.calls[i][1]?.body));

  it('saves every field of the transition', async () => {
    api.mockImplementation(async () => ok({}));
    await runRoute(evolucionAction, await post('/es/platform-admin/desarrollo/evolucion', [['intent', 'transition'], ['id', ID], ['alcanzados', 'Prod al día'], ['aprendizajes', 'Proxy']]));
    expect(api.mock.calls[0][0]).toBe(`http://api.test/platform-admin/desarrollo/ciclos/${ID}/transicion`);
    expect(api.mock.calls[0][1]?.method).toBe('PUT');
    expect(body()).toMatchObject({ alcanzados: 'Prod al día', aprendizajes: 'Proxy', pendientes: '', propuestas: '' });
  });

  it('opens the next cycle from the closed one', async () => {
    api.mockImplementation(async () => ok({}));
    await runRoute(evolucionAction, await post('/es/platform-admin/desarrollo/evolucion', [['intent', 'next-cycle'], ['id', ID], ['nombre', 'Ciclo del motor'], ['cierrePrevisto', '2027-03-31']]));
    expect(api.mock.calls[0][0]).toBe(`http://api.test/platform-admin/desarrollo/ciclos/${ID}/siguiente`);
    expect(body()).toEqual({ nombre: 'Ciclo del motor', cierrePrevisto: '2027-03-31T12:00:00-03:00' });
  });

  it('includes a ticket in a release and publishes it', async () => {
    api.mockImplementation(async () => ok({}));
    await runRoute(releasesAction, await post('/es/platform-admin/desarrollo/releases', [['intent', 'link-ticket'], ['id', ID], ['ticketId', ID]]));
    expect(api.mock.calls[0][1]?.method).toBe('PUT');
    expect(body()).toEqual({ tipo: 'TICKET', id: ID });
    await runRoute(releasesAction, await post('/es/platform-admin/desarrollo/releases', [['intent', 'publish'], ['id', ID]]));
    expect(api.mock.calls[1][0]).toBe(`http://api.test/platform-admin/desarrollo/releases/${ID}/publicar`);
  });
});
