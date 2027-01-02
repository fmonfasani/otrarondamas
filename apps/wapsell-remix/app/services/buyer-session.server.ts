import { createCookieSessionStorage } from 'react-router';
import { getApiBaseUrl } from './api.server';

/**
 * ADR-IDN-001/008 — session of the universal buyer (Comprador): its own cookie, separate from
 * the staff `__session` and from each store's `__wapsell_customer`. The buyer token stays on the
 * Remix server (httpOnly); the browser never sees it.
 */
const buyerStorage = createCookieSessionStorage({
  cookie: {
    name: '__wapsell_buyer',
    httpOnly: true,
    maxAge: 60 * 60 * 24 * 30,
    path: '/',
    sameSite: 'lax',
    secrets: [process.env.SESSION_SECRET || 'dev-only-secret-do-not-use-in-production'],
    secure: process.env.NODE_ENV === 'production',
  },
});

export type Buyer = { jwt: string; nombre: string; email: string };
export type BuyerLogin = { accessToken: string; comprador: { nombre: string; email: string } };

const sessionOf = (request: Request) => buyerStorage.getSession(request.headers.get('Cookie'));

export async function getBuyer(request: Request): Promise<Buyer | null> {
  const session = await sessionOf(request);
  const jwt = session.get('jwt');
  return jwt
    ? { jwt, nombre: session.get('nombre') ?? '', email: session.get('email') ?? '' }
    : null;
}

export async function buyerSignInCookie(request: Request, login: BuyerLogin) {
  const session = await sessionOf(request);
  session.set('jwt', login.accessToken);
  session.set('nombre', login.comprador.nombre);
  session.set('email', login.comprador.email);
  return buyerStorage.commitSession(session);
}

export async function buyerSignOutCookie(request: Request) {
  return buyerStorage.destroySession(await sessionOf(request));
}

type Result<T> = { ok: true; data: T } | { ok: false; status: number; message: string };

type CallInit = {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  /** A form with files, sent as it is instead of `body`. */
  form?: FormData;
  jwt?: string;
};

/** A call to /auth/comprador…; messages are fit to show the buyer. */
export function buyerApi<T>(path: string, init: CallInit = {}): Promise<Result<T>> {
  return personCall<T>(`/auth/comprador${path}`, init);
}

/** SSD-PRF-001 — a call to /red… (Wapsell Red) with the buyer session; same result shape. */
export function redApi<T>(
  path: string,
  init: CallInit = {},
): Promise<Result<T> & { code?: string }> {
  return personCall<T>(`/red${path}`, init);
}

/** SSD-CRE-001 D-CRE-08 — adds a photo (multipart) to the creator's portfolio. */
export function addWorkPhoto(jwt: string, form: FormData) {
  return personCall<unknown>('/red/creador/portfolio/foto', { method: 'POST', jwt, form });
}

/** Any call to the API with the same result shape; without `jwt`, as a visitor. */
export async function personCall<T>(
  fullPath: string,
  init: CallInit,
): Promise<Result<T> & { code?: string }> {
  let response: Response;
  try {
    response = await fetch(`${getApiBaseUrl()}${fullPath}`, {
      method: init.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.jwt ? { Authorization: `Bearer ${init.jwt}` } : {}),
      },
      body: init.form ?? (init.body ? JSON.stringify(init.body) : undefined),
    });
  } catch {
    return {
      ok: false,
      status: 503,
      message: 'No pudimos conectarnos. Probá de nuevo en unos minutos.',
    };
  }
  const payload = (await response.json().catch(() => ({}))) as T & {
    message?: string | string[];
    code?: string;
  };
  if (response.ok) return { ok: true, data: payload };
  const message = Array.isArray(payload.message) ? payload.message.join(' ') : payload.message;
  return {
    ok: false,
    status: response.status,
    message: message || 'No pudimos completar la operación.',
    ...(payload.code ? { code: payload.code } : {}),
  };
}

/** A photo that only its owner sees through this link; the buyer token stays on this server. */
export async function ownPhoto(request: Request, path: string): Promise<Response> {
  const buyer = await getBuyer(request);
  if (!buyer) return new Response('No encontrado', { status: 404 });
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    headers: { Authorization: `Bearer ${buyer.jwt}` },
  }).catch(() => null);
  if (!response?.ok || !response.body) return new Response('No encontrado', { status: 404 });
  return new Response(response.body, {
    headers: {
      'Content-Type': response.headers.get('Content-Type') ?? 'image/jpeg',
      'Cache-Control': 'private, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/** Step 3b — the ♥ products of the signed-in buyer (empty when nobody is signed in or it fails). */
export async function favoriteIds(buyer: Buyer | null): Promise<string[]> {
  if (!buyer) return [];
  const result = await buyerApi<{ ids: string[] }>('/favoritos/ids', { jwt: buyer.jwt });
  return result.ok ? result.data.ids : [];
}
