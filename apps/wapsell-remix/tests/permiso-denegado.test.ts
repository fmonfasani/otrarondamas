import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import { loader as auditLoader } from '../app/routes/_business.panel.auditoria';
import { loader as historyLoader } from '../app/routes/_business.panel.ventas_.historial';

const forbidden = () => new Response(JSON.stringify({ message: 'Forbidden' }), { status: 403 });

describe('Pantallas sin permiso: aviso en vez de página de error', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('VENDEDOR');
  });
  afterEach(() => vi.unstubAllGlobals());

  const load = async (loader: typeof auditLoader | typeof historyLoader, path: string) =>
    toResponse(await runRoute(loader, {
      request: new Request(`http://app.test${path}`, { headers: { Cookie: await sessionCookie() } }),
      params: {},
      context: {},
    }));

  it('auditoría muestra el aviso cuando la API responde 403', async () => {
    api.mockResolvedValue(forbidden());
    const response = await load(auditLoader, '/panel/auditoria');
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ list: null, error: expect.stringContaining('permiso') });
  });

  it('historial de ventas muestra el aviso cuando la API responde 403', async () => {
    api.mockResolvedValue(forbidden());
    const response = await load(historyLoader, '/panel/ventas/historial');
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ denied: true, sales: { data: [], total: 0 } });
  });

  it('historial sigue propagando otros errores de la API', async () => {
    api.mockResolvedValue(new Response(JSON.stringify({ message: 'boom' }), { status: 500 }));
    await expect(load(historyLoader, '/panel/ventas/historial')).rejects.toBeDefined();
  });
});
