import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, ok, sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import {
  action as proyectosAction,
  loader as proyectosLoader,
} from '../app/routes/_platform.$lang.platform-admin.desarrollo_.proyectos';
import { action as proyectoAction } from '../app/routes/_platform.$lang.platform-admin.desarrollo_.proyectos_.$id';
import { action as evolucionAction } from '../app/routes/_platform.$lang.platform-admin.desarrollo_.evolucion';
import { loader as roadmapLoader } from '../app/routes/_platform.$lang.platform-admin.desarrollo_.roadmap';
import { describeEvolutionEvent, proyectoCode, proyectoMoveNeedsMotivo } from '../app/utils/desarrollo';

const ID = '11111111-2222-3333-4444-555555555555';

describe('evolution helpers', () => {
  it('names projects and tells which moves need a reason', () => {
    expect(proyectoCode(3)).toBe('PRY-003');
    expect(proyectoMoveNeedsMotivo('SUSPENDIDO')).toBe(true);
    expect(proyectoMoveNeedsMotivo('APROBADO')).toBe(false);
  });

  it('reads project history in words', () => {
    const base = { id: 'e', motivo: null, autorNombre: 'Ana', createdAt: '2026-12-08T00:00:00Z' };
    expect(
      describeEvolutionEvent({ ...base, accion: 'REANUDADO', antes: { estado: 'SUSPENDIDO' }, despues: { estado: 'EN_EJECUCION' } }),
    ).toBe('Reanudó el proyecto: Suspendido → En ejecución');
    expect(describeEvolutionEvent({ ...base, accion: 'CREADO', antes: null, despues: {} })).toBe('Creó el proyecto');
    expect(describeEvolutionEvent({ ...base, accion: 'CICLO', antes: null, despues: { ciclo: 1 } })).toBe(
      'Lo sumó a un ciclo: ciclo 1',
    );
  });
});

describe('evolution routes', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const get = async (path: string) => ({
    request: new Request(`http://app.test${path}`, { headers: { Cookie: await sessionCookie() } }),
    params: { lang: 'es' },
    context: {},
  });
  const post = async (path: string, pairs: Array<[string, string]>, params: Record<string, string> = {}) => ({
    request: new Request(`http://app.test${path}`, { method: 'POST', body: formBody(pairs), headers: { Cookie: await sessionCookie() } }),
    params: { lang: 'es', ...params },
    context: {},
  });

  it('lists projects with valid filters only', async () => {
    api.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok([]));
    await runRoute(proyectosLoader, await get('/es/platform-admin/desarrollo/proyectos?tipo=HORIZONTAL&estado=NADA'));
    expect(api.mock.calls[0][0]).toBe('http://api.test/platform-admin/desarrollo/proyectos?tipo=HORIZONTAL');
  });

  it('creating a project opens its Canvas', async () => {
    api.mockResolvedValueOnce(ok({ id: ID }));
    const response = toResponse(
      await runRoute(proyectosAction, await post('/es/platform-admin/desarrollo/proyectos', [['nombre', 'Caja que avisa'], ['tipo', 'HORIZONTAL']])),
    );
    expect(response.headers.get('Location')).toBe(`/es/platform-admin/desarrollo/proyectos/${ID}`);
  });

  it('suspending a project sends its reason', async () => {
    api.mockResolvedValueOnce(ok({}));
    await runRoute(
      proyectoAction,
      await post(`/es/platform-admin/desarrollo/proyectos/${ID}`, [['intent', 'move'], ['estado', 'SUSPENDIDO'], ['motivo', 'Espera D1']], { id: ID }),
    );
    expect(api.mock.calls[0][0]).toBe(`http://api.test/platform-admin/desarrollo/proyectos/${ID}/estado`);
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({ estado: 'SUSPENDIDO', motivo: 'Espera D1' });
  });

  it("a second active cycle shows the API's refusal as a message", async () => {
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Ya hay un ciclo activo' }), { status: 409 }));
    const response = toResponse(
      await runRoute(evolucionAction, await post('/es/platform-admin/desarrollo/evolucion', [['intent', 'cycle-move'], ['id', ID], ['estado', 'ACTIVO']])),
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ ok: false, message: 'Ya hay un ciclo activo' });
  });

  it('program codes go uppercase', async () => {
    api.mockResolvedValueOnce(ok({}));
    await runRoute(evolucionAction, await post('/es/platform-admin/desarrollo/evolucion', [['intent', 'program-create'], ['codigo', 'prg-bpmn'], ['nombre', 'BPMN']]));
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toMatchObject({ codigo: 'PRG-BPMN', nombre: 'BPMN' });
  });

  it('the roadmap comes from the API', async () => {
    api.mockResolvedValueOnce(ok({ ciclos: [], sinCiclo: [] }));
    const result = toResponse(await runRoute(roadmapLoader, await get('/es/platform-admin/desarrollo/roadmap')));
    await expect(result.json()).resolves.toEqual({ ciclos: [], sinCiclo: [] });
  });
});
