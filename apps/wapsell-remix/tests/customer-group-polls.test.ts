import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, toResponse } from './helpers/route';
import { action } from '../app/routes/_customer.tienda_.$slug_.chat_.grupos_.$id';
import { signInCookie } from '../app/services/customer-session.server';

const GROUP = '6f1c2b3a-4d5e-4f60-8a1b-2c3d4e5f6a7b';
const POLL = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
const SABADO = '1b2c3d4e-5f6a-4b7c-8d9e-0f1a2b3c4d5e';

// Owner 2026-12-27 — in a customers' group any member posts a poll, and everyone votes.
describe('polls in a customers group', () => {
  const blank = new Request('http://app.test/');
  let cookie: string;
  let calls: Array<{ method: string; path: string; body: unknown }>;

  beforeEach(async () => {
    process.env.API_BASE_URL = 'http://api.test';
    cookie = (await signInCookie(blank, 'demo', { accessToken: 'store-jwt', cliente: { nombre: 'Ana', email: 'ana@test' } })).split(';')[0];
    calls = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const { pathname } = new URL(String(input));
        calls.push({ method: init?.method ?? 'GET', path: pathname, body: init?.body ? JSON.parse(String(init.body)) : null });
        if (pathname.endsWith('/encuestas') && init?.body && JSON.parse(String(init.body)).options.length < 2) {
          return new Response(JSON.stringify({ message: 'La encuesta lleva de 2 a 10 opciones.' }), { status: 400 });
        }
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  const post = async (pairs: Array<[string, string]>) => {
    const request = new Request(`http://app.test/tienda/demo/chat/grupos/${GROUP}`, {
      method: 'POST',
      body: formBody(pairs),
      headers: { Cookie: cookie },
    });
    return toResponse(await action({ request, params: { slug: 'demo', id: GROUP }, context: {} } as never));
  };

  it('posts the question and its filled options to the group', async () => {
    const sent = await post([
      ['intent', 'poll'],
      ['clientMessageId', 'p-1'],
      ['question', ' ¿Qué día retiramos? '],
      ['option', 'Viernes'],
      ['option', ' '],
      ['option', 'Sábado'],
      ['multiple', '1'],
    ]);
    expect(await sent.json()).toEqual({ ok: true, message: '' });
    expect(calls).toEqual([
      {
        method: 'POST',
        path: `/demo/tienda/chat/grupos/${GROUP}/encuestas`,
        body: { clientMessageId: 'p-1', question: '¿Qué día retiramos?', options: ['Viernes', 'Sábado'], multiple: true },
      },
    ]);
  });

  it('says why when the API refuses it', async () => {
    const sent = await post([
      ['intent', 'poll'],
      ['question', '¿Qué día?'],
      ['option', 'Viernes'],
    ]);
    expect(sent.status).toBe(400);
    expect(await sent.json()).toEqual({ ok: false, message: 'La encuesta lleva de 2 a 10 opciones.' });
  });

  it('votes in a poll of the group (an empty choice takes the vote back)', async () => {
    await post([
      ['intent', 'vote'],
      ['pollId', POLL],
      ['optionId', SABADO],
    ]);
    await post([
      ['intent', 'vote'],
      ['pollId', POLL],
    ]);
    expect(calls).toEqual([
      { method: 'PUT', path: `/demo/tienda/chat/grupos/${GROUP}/encuestas/${POLL}/voto`, body: { optionIds: [SABADO] } },
      { method: 'PUT', path: `/demo/tienda/chat/grupos/${GROUP}/encuestas/${POLL}/voto`, body: { optionIds: [] } },
    ]);
  });
});
