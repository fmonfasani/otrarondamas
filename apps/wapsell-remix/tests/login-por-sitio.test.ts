import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { runRoute } from './helpers/route';
import { action, loader } from '../app/routes/$lang.auth.login';

/**
 * SSD-IAM-003 (Owner 2026-12-28): one app, one session. Once Wapsell Negocios has its own site, its
 * sign-in never opens a buyer session, and Wapsell's never tries a work account.
 */
describe('sign in, per app', () => {
  const calls: string[] = [];
  /** The API answers the work sign-in with `work` and the buyer one with `buyer`. */
  const api = (work: number, buyer: number) =>
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(new URL(url).pathname);
        if (url.endsWith('/auth/comprador/login')) {
          return buyer === 200
            ? Response.json({ accessToken: 'buyer-jwt', comprador: { nombre: 'Lucía', email: 'l@x.test' } })
            : Response.json({ message: 'Esperá unos minutos.' }, { status: buyer });
        }
        return new Response(null, { status: work });
      }),
    );
  const signIn = (site: string) =>
    runRoute(action, {
      request: new Request(`${site}/es/auth/login`, {
        method: 'POST',
        body: new URLSearchParams({ email: 'l@x.test', password: 'una-clave-123' }),
      }),
      params: { lang: 'es' },
      context: {},
    }) as Promise<Response & { data?: { error: string } }>;
  const errorOf = (result: unknown) => (result as { data: { error: string } }).data.error;
  const statusOf = (result: unknown) => (result as { init?: { status?: number } }).init?.status;

  beforeEach(() => {
    calls.length = 0;
    process.env.API_BASE_URL = 'http://api.test';
    process.env.BUSINESS_SITE_URL = 'https://negocios.wapsell.com';
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.BUSINESS_SITE_URL;
  });

  it('on Wapsell Negocios, a customer email is refused and no buyer session is opened', async () => {
    api(401, 200);
    const result = await signIn('https://negocios.wapsell.com');
    expect(calls).toEqual(['/auth/login']);
    expect(statusOf(result)).toBe(400);
    expect(errorOf(result)).toContain('entrá en la app Wapsell');
  });

  it('on Wapsell, a work account is never tried and the buyer goes in', async () => {
    api(200, 200);
    const result = (await signIn('https://app.wapsell.com')) as Response;
    expect(calls).toEqual(['/auth/comprador/login']);
    expect(result.status).toBe(302);
    expect(result.headers.get('Set-Cookie')).toContain('__wapsell_buyer=');
  });

  it('on Wapsell, an email that is only of a business is told where to go', async () => {
    api(200, 401);
    const result = await signIn('https://app.wapsell.com');
    expect(calls).toEqual(['/auth/comprador/login']);
    expect(statusOf(result)).toBe(400);
    expect(errorOf(result)).toContain('entrá en Wapsell Negocios');
  });

  it('on Wapsell, too many attempts keeps the API words', async () => {
    api(200, 429);
    const result = await signIn('https://app.wapsell.com');
    expect(statusOf(result)).toBe(429);
    expect(errorOf(result)).toBe('Esperá unos minutos.');
  });

  it('with a single site, it stays as before: work first, then the buyer', async () => {
    delete process.env.BUSINESS_SITE_URL;
    api(401, 200);
    const result = (await signIn('https://app.wapsell.com')) as Response;
    expect(calls).toEqual(['/auth/login', '/auth/comprador/login']);
    expect(result.headers.get('Set-Cookie')).toContain('__wapsell_buyer=');
  });

  it('tells the page which app it signs in, and hides Facebook on Wapsell Negocios', async () => {
    process.env.FACEBOOK_LOGIN_ENABLED = '1';
    try {
      const at = (site: string) =>
        runRoute(loader, { request: new Request(`${site}/es/auth/login`), params: { lang: 'es' }, context: {} });
      const page = async (site: string) => ((await at(site)) as { data: { sitio: string; facebook: boolean } }).data;
      expect(await page('https://negocios.wapsell.com')).toMatchObject({ sitio: 'negocios', facebook: false });
      expect(await page('https://app.wapsell.com')).toMatchObject({ sitio: 'clientes', facebook: true });
    } finally {
      delete process.env.FACEBOOK_LOGIN_ENABLED;
    }
  });
});
