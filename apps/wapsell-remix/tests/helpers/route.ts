import { vi } from 'vitest';
import { RouterContextProvider, type ActionFunctionArgs, type LoaderFunctionArgs } from 'react-router';
import { commitSession, getSession } from '../../app/services/auth.server';
import { placeOf } from '../../app/utils/request-place';

export const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });

export async function sessionCookie() {
  const session = await getSession();
  session.set('jwt', 'jwt-token');
  return (await commitSession(session)).split(';')[0];
}

export function formBody(pairs: Array<[string, string]>) {
  const body = new URLSearchParams();
  for (const [key, value] of pairs) body.append(key, value);
  return body;
}

type Handler = (args: ActionFunctionArgs | LoaderFunctionArgs) => unknown;

export type RouteValue = Response | { type: string; data: unknown; init: ResponseInit | null } | Record<string, unknown>;

export function toResponse(value: unknown): Response {
  if (value instanceof Response) return value;
  if (value && typeof value === 'object' && 'type' in value && value.type === 'DataWithResponseInit' && 'data' in value) {
    const wrapped = value as unknown as { data: unknown; init: ResponseInit | null };
    const init = wrapped.init ?? undefined;
    const status = init?.status ?? 200;
    if (status === 204 || status === 205 || status === 304) return new Response(null, init);
    return Response.json(wrapped.data, init);
  }
  return Response.json(value);
}

export type RouteResponse = Response;

export async function runRoute(handler: Handler, args: { request: Request; params: Record<string, string>; context: RouterContextProvider | Record<string, never> }): Promise<unknown> {
  // As the router does: `url` is the page's address, also when `request.url` asks for its data.
  const url = new URL(placeOf(args.request), args.request.url);
  const context = args.context instanceof RouterContextProvider ? args.context : new RouterContextProvider();
  const value: unknown = await handler({ request: args.request, params: args.params, context, url, pattern: url.pathname } as ActionFunctionArgs);
  return value;
}

export async function postTo(handler: Handler, path: string, pairs: Array<[string, string]>) {
  const request = new Request(`http://app.test/panel/${path}`, {
    method: 'POST',
    body: formBody(pairs),
    headers: { Cookie: await sessionCookie() },
  });
  return toResponse(await runRoute(handler, { request, params: { lang: 'es' }, context: {} }));
}

export function stubApi(role = 'OWNER') {
  process.env.API_BASE_URL = 'http://api.test';
  const api = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    String(input).endsWith('/auth/me') ? ok({ id: 'u-1', rol: role }) : api(String(input), init),
  ));
  return api;
}
