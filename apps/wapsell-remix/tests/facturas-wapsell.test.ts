import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ok, sessionCookie, stubApi, runRoute, toResponse } from './helpers/route';
import { action } from '../app/routes/_platform.$lang.platform-admin.negocios_.$id';

describe('uploading Wapsell invoices (OR-B4-086)', () => {
  let api: ReturnType<typeof stubApi>;
  beforeEach(() => {
    api = stubApi('OWNER');
  });
  afterEach(() => vi.unstubAllGlobals());

  async function send(fields: Record<string, string>, file?: File) {
    const body = new FormData();
    for (const [name, value] of Object.entries(fields)) body.set(name, value);
    if (file) body.set('archivo', file);
    return toResponse(await runRoute(action, {
      request: new Request('http://app.test/es/platform-admin/negocios/b1', { method: 'POST', body, headers: { Cookie: await sessionCookie() } }),
      params: { lang: 'es', id: 'b1' },
      context: {},
    }));
  }
  const fields = { intent: 'factura', numero: ' C 00001-00000012 ', fecha: '2026-12-30', monto: '39.000,50' };
  const pdf = new File(['%PDF-1.4'], 'lo que sea.pdf', { type: 'application/pdf' });

  it('sends the PDF with its number, day and the amount as the API reads it', async () => {
    api.mockResolvedValueOnce(ok({ id: 'f1' }));
    const response = await send(fields, pdf);
    expect(await response.json()).toMatchObject({ ok: true, intent: 'factura' });
    const [url, init] = api.mock.calls[0];
    expect(url).toMatch(/\/platform-admin\/businesses\/b1\/facturas$/);
    const sent = init?.body as FormData;
    expect(sent.get('numero')).toBe('C 00001-00000012');
    expect(sent.get('monto')).toBe('39000.50');
    expect((sent.get('archivo') as File).size).toBe(8);
  });

  it('asks for the file and a readable amount before calling the API', async () => {
    expect((await send(fields)).status).toBe(400);
    expect((await send({ ...fields, monto: 'mil' }, pdf)).status).toBe(400);
    expect(api).not.toHaveBeenCalled();
  });

  it('a file over 10 MB is refused with its reason', async () => {
    const response = await send(fields, new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'x.pdf'));
    expect(response.status).toBe(413);
    expect((await response.json()).message).toContain('10 MB');
  });

  it('takes one back', async () => {
    api.mockResolvedValueOnce(ok({ id: 'f1' }));
    expect(await (await send({ intent: 'factura-quitar', factura: 'f1' })).json()).toMatchObject({ ok: true });
    expect(api.mock.calls[0][0]).toMatch(/\/facturas\/f1\/quitar$/);
  });
});
