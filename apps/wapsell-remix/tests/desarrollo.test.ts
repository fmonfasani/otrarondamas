import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, ok, sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import {
  action as listAction,
  loader as listLoader,
} from '../app/routes/_platform.$lang.platform-admin.desarrollo';
import {
  action as canvasAction,
  loader as canvasLoader,
} from '../app/routes/_platform.$lang.platform-admin.desarrollo_.$id';
import { loader as pedidosLoader } from '../app/routes/_platform.$lang.platform-admin.pedidos';
import { describeEvent, moveNeeds, ticketCode } from '../app/utils/desarrollo';

const ID = '11111111-2222-3333-4444-555555555555';
const SUMMARY = { porEstado: {}, porOrigen: {}, porNaturaleza: {}, vencidos: 0 };

describe('Gestión de Desarrollo helpers', () => {
  it('names tickets and tells what a move needs', () => {
    expect(ticketCode(7)).toBe('TCK-007');
    expect(moveNeeds({ origen: 'INTERNO', pedidoWapsellId: null }, 'RESUELTO')).toEqual({
      motivo: false,
      resolucion: true,
      respuestaCliente: false,
    });
    expect(moveNeeds({ origen: 'CLIENTE', pedidoWapsellId: 'p' }, 'RECHAZADO')).toEqual({
      motivo: true,
      resolucion: false,
      respuestaCliente: true,
    });
  });

  it('reads the history in words', () => {
    const base = { id: 'e', motivo: null, autorNombre: 'Ana', createdAt: '2026-12-08T00:00:00Z' };
    expect(
      describeEvent({ ...base, accion: 'CAMBIO_ESTADO', antes: { estado: 'NUEVO' }, despues: { estado: 'PRIORIZADO' } }),
    ).toBe('Cambió el estado: Nuevo → Priorizado');
    expect(describeEvent({ ...base, accion: 'EDITADO', antes: {}, despues: { prioridad: 'P1' } })).toBe(
      'Editó: prioridad',
    );
  });
});

describe('Gestión de Desarrollo routes', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  const get = async (path: string, params: Record<string, string> = {}) => ({
    request: new Request(`http://app.test${path}`, { headers: { Cookie: await sessionCookie() } }),
    params: { lang: 'es', ...params },
    context: {},
  });
  const post = async (path: string, pairs: Array<[string, string]>, params: Record<string, string> = {}) => ({
    request: new Request(`http://app.test${path}`, {
      method: 'POST',
      body: formBody(pairs),
      headers: { Cookie: await sessionCookie() },
    }),
    params: { lang: 'es', ...params },
    context: {},
  });

  it('asks the API only for valid filters', async () => {
    api.mockResolvedValueOnce(ok([])).mockResolvedValueOnce(ok(SUMMARY));
    await runRoute(listLoader, await get('/es/platform-admin/desarrollo?origen=CLIENTE&estado=XX&q=caja&vista=kanban'));
    expect(api.mock.calls[0][0]).toBe('http://api.test/platform-admin/desarrollo/tickets?origen=CLIENTE&q=caja');
    expect(api.mock.calls[1][0]).toBe('http://api.test/platform-admin/desarrollo/resumen');
  });

  it('a non-admin is refused as «reserved»', async () => {
    api.mockResolvedValue(new Response(JSON.stringify({ message: 'No' }), { status: 403 }));
    await expect(runRoute(listLoader, await get('/es/platform-admin/desarrollo'))).rejects.toMatchObject({
      status: 403,
    });
  });

  it('creating a ticket opens its Canvas', async () => {
    api.mockResolvedValueOnce(ok({ id: ID }));
    const response = toResponse(
      await runRoute(
        listAction,
        await post('/es/platform-admin/desarrollo', [
          ['titulo', 'Arreglar el arqueo'],
          ['naturaleza', 'CORRECTIVO'],
          ['alcance', 'HORIZONTAL'],
        ]),
      ),
    );
    expect(response.headers.get('Location')).toBe(`/es/platform-admin/desarrollo/${ID}`);
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toMatchObject({
      titulo: 'Arreglar el arqueo',
      naturaleza: 'CORRECTIVO',
      alcance: 'HORIZONTAL',
    });
  });

  it('the Canvas rejects a malformed id without calling the API', async () => {
    await expect(
      runRoute(canvasLoader, await get('/es/platform-admin/desarrollo/x', { id: 'x' })),
    ).rejects.toMatchObject({ status: 404 });
    expect(api).not.toHaveBeenCalled();
  });

  it('moving a ticket sends the state and its answer for the Owner', async () => {
    api.mockResolvedValueOnce(ok({}));
    const response = toResponse(
      await runRoute(
        canvasAction,
        await post(
          `/es/platform-admin/desarrollo/${ID}`,
          [
            ['intent', 'move'],
            ['estado', 'RESUELTO'],
            ['resolucion', 'Rol creado'],
            ['respuestaCliente', 'Listo'],
          ],
          { id: ID },
        ),
      ),
    );
    await expect(response.json()).resolves.toMatchObject({ ok: true });
    expect(api.mock.calls[0][0]).toBe(`http://api.test/platform-admin/desarrollo/tickets/${ID}/estado`);
    expect(JSON.parse(String(api.mock.calls[0][1]?.body))).toEqual({
      estado: 'RESUELTO',
      resolucion: 'Rol creado',
      respuestaCliente: 'Listo',
    });
  });

  it("shows the API's refusal as a message, not an error page", async () => {
    api.mockResolvedValueOnce(new Response(JSON.stringify({ message: 'Escribí el motivo' }), { status: 400 }));
    const response = toResponse(
      await runRoute(
        canvasAction,
        await post(`/es/platform-admin/desarrollo/${ID}`, [['intent', 'move'], ['estado', 'BLOQUEADO']], { id: ID }),
      ),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({ ok: false, message: 'Escribí el motivo' });
  });

  it('the old «Pedidos» page lands on the client tickets', async () => {
    const response = toResponse(await runRoute(pedidosLoader, await get('/es/platform-admin/pedidos')));
    expect(response.headers.get('Location')).toBe('/es/platform-admin/desarrollo?origen=CLIENTE');
  });
});
