import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runRoute, toResponse } from './helpers/route';
import { commitSession, getSession } from '../app/services/auth.server';
import { action } from '../app/routes/_business.panel.creadores';
import {
  authorOf,
  conversationSubtitle,
  conversationTitle,
  creatorOf,
  isOwnSide,
  type Conversation,
} from '../app/utils/messaging';

const lucia = { id: 'p-l', userId: 'u-l', customerId: null, kind: 'STAFF' as const, name: 'Lucía Pérez', role: 'OWNER', isAdmin: true, isViewer: true };
const diego = { id: 'p-d', userId: 'u-d', customerId: null, kind: 'STAFF' as const, name: 'Diego Paz', role: 'VENDEDOR', isAdmin: false, isViewer: false };
const juana = { id: 'p-j', userId: null, customerId: null, externalUserId: 'x-j', kind: 'CREATOR' as const, alias: 'juana', name: 'Juana Reels', role: null, isAdmin: false, isViewer: false };

const chat = (participants = [lucia, diego, juana]): Conversation => ({
  id: 'conv-c',
  type: 'DIRECT',
  createdAt: '2026-12-18T12:00:00Z',
  updatedAt: '2026-12-18T12:00:00Z',
  viewerAccess: { canSend: true, mode: 'PARTICIPANT' },
  participants,
  lastMessage: null,
});
const msg = (over: Record<string, string | null>) => ({ id: 'm', content: 'hola', createdAt: '', authorUserId: null, authorCustomerId: null, ...over });

describe('SSD-CRE-001 PR 5 — el creador en el chat del panel', () => {
  it('titles the chat with the creator and says it is a creator, with the team in it', () => {
    expect(creatorOf(chat())?.alias).toBe('juana');
    expect(conversationTitle(chat())).toBe('Juana Reels');
    expect(conversationSubtitle(chat())).toBe('Creador · @juana · Con vos, Diego');
  });

  it("finds the creator's message by its external author; an automatic message has no author", () => {
    expect(authorOf(chat(), msg({ authorExternalUserId: 'x-j' }))?.name).toBe('Juana Reels');
    expect(authorOf(chat(), msg({ authorUserId: 'u-d' }))?.name).toBe('Diego Paz');
    expect(authorOf(chat(), msg({}))).toBeUndefined();
  });

  it('the business answers on the right, the creator on the left', () => {
    expect(isOwnSide(chat(), msg({ authorUserId: 'u-d' }))).toBe(true);
    expect(isOwnSide(chat(), msg({ authorExternalUserId: 'x-j' }))).toBe(false);
  });
});

describe('SSD-CRE-001 PR 5 — «Contactar» en Red › Creadores', () => {
  // requireAuth validates the session against /auth/me first; every other call goes to `api`.
  const api = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api.test';
    api.mockReset();
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
        String(input).endsWith('/auth/me') ? new Response(JSON.stringify({ id: 'u-legacy' }), { status: 200 }) : api(String(input), init),
      ),
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  async function contact(response: Response) {
    api.mockResolvedValueOnce(response);
    const session = await getSession();
    session.set('jwt', 'jwt-token');
    const cookie = (await commitSession(session)).split(';')[0];
    return toResponse(
      await runRoute(action, {
        request: new Request('http://app.test/panel/creadores?c=juana', {
          method: 'POST',
          body: new URLSearchParams([['alias', 'juana'], ['intent', 'contactar']]),
          headers: { Cookie: cookie },
        }),
        params: {},
        context: {},
      }),
    );
  }

  it('opens the chat and goes to Mensajes with it selected', async () => {
    const result = await contact(new Response(JSON.stringify({ conversationId: 'conv-9', nueva: true }), { status: 201 }));
    const [url, init] = api.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://api.test/red/creadores/juana/contactar');
    expect(init.method).toBe('POST');
    expect(result.status).toBe(302);
    expect(result.headers.get('Location')).toBe('/panel/mensajes?c=conv-9');
  });

  it("shows the API's reason when the creator does not take proposals or the daily limit is reached", async () => {
    const result = await contact(new Response(JSON.stringify({ message: 'No está tomando propuestas por ahora.', code: 'NO_ACEPTA_PROPUESTAS' }), { status: 409 }));
    expect(result.status).toBe(409);
    expect(await result.json()).toEqual({ ok: false, message: 'No está tomando propuestas por ahora.' });
  });
});
