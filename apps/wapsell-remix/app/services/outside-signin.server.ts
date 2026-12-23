import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createCookie, redirect } from 'react-router';
import { buyerApi, buyerSignInCookie } from './buyer-session.server';

const secure = process.env.NODE_ENV === 'production';

/**
 * For whoever leaves for another site and must come back in the same browser: a random value stays
 * here in an httpOnly cookie, travels there and must return unchanged, so a link that someone else
 * started (login CSRF) is refused.
 */
export function browserProof(name: string, path: string) {
  const cookie = createCookie(name, { httpOnly: true, sameSite: 'lax', path, maxAge: 600, secure });
  return {
    /** The value to send there; `headers` leave it in this browser. */
    async issue() {
      const value = randomBytes(24).toString('base64url');
      return { value, headers: new Headers({ 'Set-Cookie': await cookie.serialize(value) }) };
    },
    /** It serves once: `headers` forget it and go in the answer, whatever that is. */
    async check(request: Request, returned: string | null) {
      const expected = (await cookie.parse(request.headers.get('Cookie'))) as string | null;
      return {
        ok: Boolean(expected && returned && same(expected, returned)),
        headers: new Headers({ 'Set-Cookie': await cookie.serialize('', { maxAge: 0 }) }),
      };
    },
  };
}

/**
 * The buyer leaves for Google or Facebook and comes back (ADR-IDN-008, OR-B4-061); the browser's
 * proof travels inside the API's signed state.
 */
export function outsideSignIn(provider: 'google' | 'facebook') {
  const proof = browserProof(`__wapsell_buyer_${provider}`, '/registro');
  return {
    /** Hands the browser to the API, which talks to the provider. */
    async start() {
      const { value, headers } = await proof.issue();
      const api = withoutTrailingSlash(process.env.API_PUBLIC_URL || 'https://api.wapsell.com');
      const next = new URL(`${api}/auth/comprador/${provider}`);
      next.searchParams.set('web', value);
      return redirect(next.toString(), { headers });
    },

    /**
     * Back from the API: `open` answers only for the browser that started. Without an answer, the
     * sign-up says it failed.
     */
    async receive(request: Request, open: (headers: Headers) => Promise<Response | null>) {
      const { ok, headers } = await proof.check(request, new URL(request.url).searchParams.get('web'));
      const answer = ok ? await open(headers) : null;
      return answer ?? redirect(`/registro?error=${provider}`, { headers });
    },
  };
}

/** The API's buyer session moves to the httpOnly cookie, and the app opens. */
export async function enterWithToken(request: Request, token: string, headers: Headers) {
  const me = await buyerApi<{ nombre: string; email: string }>('/me', { jwt: token });
  if (!me.ok) return null;
  headers.append('Set-Cookie', await buyerSignInCookie(request, { accessToken: token, comprador: me.data }));
  return redirect('/inicio', { headers });
}

/**
 * The first time with Facebook: what waits for the code of the email. `alta` is sealed by the
 * API, only it can read it; the name and the email are for this person's own screen.
 */
export type FacebookPending = { alta: string; nombre: string; email: string | null };

const pendingCookie = createCookie('__wapsell_facebook_alta', {
  httpOnly: true,
  sameSite: 'lax',
  path: '/registro',
  maxAge: 1800,
  secure,
});

export const readFacebookPending = async (request: Request) =>
  (await pendingCookie.parse(request.headers.get('Cookie'))) as FacebookPending | null;

export const facebookPendingCookie = (pending: FacebookPending | null) =>
  pending ? pendingCookie.serialize(pending) : pendingCookie.serialize('', { maxAge: 0 });

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** «https://api.x/» → «https://api.x» (no regular expression). */
function withoutTrailingSlash(url: string) {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end -= 1;
  return url.slice(0, end);
}
