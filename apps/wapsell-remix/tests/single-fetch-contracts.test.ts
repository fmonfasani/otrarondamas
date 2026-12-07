import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouterContextProvider, type LoaderFunctionArgs } from 'react-router';
import { commitSession, getSession } from '../app/services/auth.server';
import { signInCookie } from '../app/services/customer-session.server';
import { loader as previousMessagesLoader } from '../app/routes/_business.panel.mensajes_.anteriores';
import { loader as pushSettingsLoader } from '../app/routes/_business.panel.mensajes_.avisos';
import { loader as unreadLoader } from '../app/routes/_business.panel.mensajes_.no-leidos';
import { loader as explorerSuggestionsLoader } from '../app/routes/_customer.explorar_.sugerencias';
import { loader as customerPushSettingsLoader } from '../app/routes/_customer.tienda_.$slug_.chat_.avisos';
import { loader as streamLoader } from '../app/routes/api.stream';
import {
  loader as deliveryQuoteLoader,
  shouldRevalidate as deliveryQuoteShouldRevalidate,
} from '../app/routes/_customer.tienda_.$slug_.envio';
import { shouldRevalidate as storeShouldRevalidate } from '../app/routes/_customer.tienda_.$slug';
import { mergeRouteHeaders } from '../app/utils/route-headers.server';
import { toResponse } from './helpers/route';

type Loader = (args: LoaderFunctionArgs<Readonly<RouterContextProvider>>) => unknown;

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

async function staffCookie() {
  const session = await getSession();
  session.set('jwt', 'staff-jwt');
  return (await commitSession(session)).split(';')[0];
}

async function customerCookie() {
  return (
    await signInCookie(new Request('http://app.test/'), 'demo', {
      accessToken: 'customer-jwt',
      cliente: { nombre: 'Ana', email: 'ana@example.test' },
    })
  ).split(';')[0];
}

async function invoke(
  loader: Loader,
  path: string,
  params: Record<string, string> = {},
  cookie?: string,
) {
  const request = new Request(`http://app.test${path}`, {
    headers: cookie ? { Cookie: cookie } : {},
  });
  const url = new URL(request.url);
  return toResponse(await loader({
    request,
    params,
    context: new RouterContextProvider(),
    url,
    pattern: url.pathname,
  }));
}

describe('Single Fetch header merging', () => {
  it('preserves parent, loader and action headers including multiple Set-Cookie values', () => {
    const parentHeaders = new Headers({
      'X-Parent-Route': 'business',
      'Cache-Control': 'private, max-age=30',
    });
    parentHeaders.append('Set-Cookie', 'parent-session=one; Path=/; HttpOnly');

    const loaderHeaders = new Headers({
      'Cache-Control': 'no-store',
      'X-Loader-Route': 'messages',
    });
    loaderHeaders.append('Set-Cookie', 'loader-session=two; Path=/; HttpOnly');

    const actionHeaders = new Headers({ 'X-Action-Route': 'messages-action' });
    actionHeaders.append('Set-Cookie', 'device=three; Path=/; Secure');

    const merged = mergeRouteHeaders({
      parentHeaders,
      loaderHeaders,
      actionHeaders,
      errorHeaders: new Headers(),
    } as Parameters<typeof mergeRouteHeaders>[0]);

    const mergedHeaders = new Headers(merged);
    expect(mergedHeaders.get('X-Parent-Route')).toBe('business');
    expect(mergedHeaders.get('X-Loader-Route')).toBe('messages');
    expect(mergedHeaders.get('X-Action-Route')).toBe('messages-action');
    expect(mergedHeaders.get('Cache-Control')).toBe('no-store');
    expect((mergedHeaders as Headers & { getSetCookie: () => string[] }).getSetCookie()).toEqual([
      'parent-session=one; Path=/; HttpOnly',
      'loader-session=two; Path=/; HttpOnly',
      'device=three; Path=/; Secure',
    ]);
  });
});

describe('Single Fetch response contracts', () => {
  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api.test';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/me')) return reply({ id: 'staff-1' });
        if (url.endsWith('/messaging/conversations/conv-1/messages?antes=10')) return reply([]);
        if (url.endsWith('/messaging/conversations/push')) return reply({ enabled: false, publicKey: null });
        if (url.endsWith('/messaging/conversations/unread')) return reply({ total: 0 });
        if (url.endsWith('/explorar/sugerencias?q=mate')) return reply({ productos: [], negocios: [], marcas: [] });
        if (url.endsWith('/demo/tienda/chat/avisos')) return reply({ enabled: false, publicKey: null });
        if (url.endsWith('/demo/tienda/envio?lat=-34.6&lng=-58.4')) return reply({ answer: { fee: 1200 }, problem: '' });
        return reply({}, 404);
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('preserves no-store headers on business messaging resource loaders', async () => {
    const cookie = await staffCookie();
    const previous = await invoke(previousMessagesLoader, '/panel/mensajes/anteriores?c=conv-1&antes=10', {}, cookie);
    const push = await invoke(pushSettingsLoader, '/panel/mensajes/avisos', {}, cookie);
    const unread = await invoke(unreadLoader, '/panel/mensajes/no-leidos', {}, cookie);

    expect(previous.headers.get('Cache-Control')).toBe('no-store');
    expect(push.headers.get('Cache-Control')).toBe('no-store');
    expect(unread.headers.get('Cache-Control')).toBe('no-store');
  });

  it('preserves private cache policies on marketplace suggestions and delivery quotes', async () => {
    const suggestions = await invoke(explorerSuggestionsLoader, '/explorar/sugerencias?q=mate');
    const quote = await invoke(deliveryQuoteLoader, '/tienda/demo/envio?lat=-34.6&lng=-58.4', { slug: 'demo' });

    expect(suggestions.headers.get('Cache-Control')).toBe('private, max-age=30');
    expect(quote.headers.get('Cache-Control')).toBe('private, max-age=60');
  });

  it('preserves no-store headers on customer chat push settings', async () => {
    const response = await invoke(
      customerPushSettingsLoader,
      '/tienda/demo/chat/avisos',
      { slug: 'demo' },
      await customerCookie(),
    );

    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it('preserves the external SSE resource response under Single Fetch', async () => {
    const abort = new AbortController();
    const request = new Request('http://app.test/api/stream', { signal: abort.signal });
    const url = new URL(request.url);
    const response = toResponse(await streamLoader({
      request,
      params: {},
      context: new RouterContextProvider(),
      url,
      pattern: url.pathname,
    }));

    expect(response.headers.get('Content-Type')).toBe('text/event-stream');
    expect(response.headers.get('Cache-Control')).toBe('no-cache');
    const reader = response.body?.getReader();
    const first = await reader?.read();
    expect(first?.done).toBe(false);
    expect(String(first?.value)).toContain('"type":"connected"');
    abort.abort();
    await reader?.cancel().catch(() => undefined);
  });

  it('keeps cart sync and delivery quote revalidation opt-outs explicit', () => {
    const sync = new FormData();
    sync.set('intent', 'sync');
    const order = new FormData();
    order.set('intent', 'order');

    expect(storeShouldRevalidate({ formData: sync, defaultShouldRevalidate: true } as Parameters<typeof storeShouldRevalidate>[0])).toBe(false);
    expect(storeShouldRevalidate({ formData: order, defaultShouldRevalidate: true } as Parameters<typeof storeShouldRevalidate>[0])).toBe(true);
    expect(deliveryQuoteShouldRevalidate()).toBe(false);
  });
});
