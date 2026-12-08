import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, ok, sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import { action as procesoAction } from '../app/routes/_platform.$lang.platform-admin.desarrollo_.procesos_.$id';
import { action as procesosAction } from '../app/routes/_platform.$lang.platform-admin.desarrollo_.procesos';
import { action as arquitecturaAction } from '../app/routes/_platform.$lang.platform-admin.desarrollo_.arquitectura';
import { loader as versionLoader } from '../app/routes/_platform.$lang.platform-admin.desarrollo_.versiones.$id';

const ID = '11111111-2222-3333-4444-555555555555';
const XML = '<bpmn:definitions xmlns:bpmn="http://www.omg.org/spec/BPMN/20100524/MODEL"><bpmn:process id="p"/></bpmn:definitions>';

describe('process and architecture routes', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const post = async (path: string, pairs: Array<[string, string]>, params: Record<string, string> = {}) => ({
    request: new Request(`http://app.test${path}`, { method: 'POST', body: formBody(pairs), headers: { Cookie: await sessionCookie() } }),
    params: { lang: 'es', ...params },
    context: {},
  });
  const body = (i = 0) => JSON.parse(String(api.mock.calls[i][1]?.body));

  it('a new process code goes uppercase and opens its Canvas', async () => {
    api.mockResolvedValueOnce(ok({ id: ID }));
    const res = toResponse(await runRoute(procesosAction, await post('/es/platform-admin/desarrollo/procesos', [['codigo', 'pr-11'], ['nombre', 'Inventario cíclico']])));
    expect(body()).toMatchObject({ codigo: 'PR-11', nombre: 'Inventario cíclico' });
    expect(res.headers.get('Location')).toBe(`/es/platform-admin/desarrollo/procesos/${ID}`);
  });

  it('a pasted BPMN becomes a new version', async () => {
    api.mockResolvedValueOnce(ok({ version: 1 }));
    await runRoute(procesoAction, await post(`/es/platform-admin/desarrollo/procesos/${ID}`, [['intent', 'version'], ['tipo', 'ASIS'], ['bpmnXml', XML]], { id: ID }));
    expect(api.mock.calls[0][0]).toBe(`http://api.test/platform-admin/desarrollo/procesos/${ID}/versiones`);
    expect(body()).toEqual({ tipo: 'ASIS', bpmnXml: XML });
  });

  it('refuses an empty or oversized BPMN before calling the API', async () => {
    const empty = toResponse(await runRoute(procesoAction, await post(`/es/x/${ID}`, [['intent', 'version'], ['tipo', 'ASIS']], { id: ID })));
    expect(empty.status).toBe(400);
    const big = toResponse(await runRoute(procesoAction, await post(`/es/x/${ID}`, [['intent', 'version'], ['tipo', 'ASIS'], ['bpmnXml', 'x'.repeat(95_001)]], { id: ID })));
    expect(big.status).toBe(400);
    expect(api).not.toHaveBeenCalled();
  });

  it('records technical debt of a component', async () => {
    api.mockResolvedValueOnce(ok({}));
    await runRoute(arquitecturaAction, await post('/es/platform-admin/desarrollo/arquitectura', [['intent', 'deuda'], ['id', ID], ['descripcion', 'Falta índice'], ['impacto', 'ALTO']]));
    expect(api.mock.calls[0][0]).toBe(`http://api.test/platform-admin/desarrollo/componentes/${ID}/deuda`);
    expect(body()).toEqual({ descripcion: 'Falta índice', impacto: 'ALTO' });
  });

  it('downloads a version as a .bpmn file', async () => {
    api.mockResolvedValueOnce(ok({ version: 2, tipo: 'TOBE', bpmnXml: XML, proceso: { codigo: 'PR-01' } }));
    const res = (await runRoute(versionLoader, {
      request: new Request(`http://app.test/es/platform-admin/desarrollo/versiones/${ID}`, { headers: { Cookie: await sessionCookie() } }),
      params: { lang: 'es', id: ID },
      context: {},
    })) as Response;
    expect(res.headers.get('Content-Disposition')).toBe('attachment; filename="PR-01-v2-TO-BE.bpmn"');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    await expect(res.text()).resolves.toBe(XML);
  });
});
