import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stubApi, runRoute } from './helpers/route';
import { loader as callback } from '../app/routes/auth.google.callback';
import { loader as start } from '../app/routes/auth.google';
import { getSession } from '../app/services/auth.server';
import { returnPlaceCookie } from '../app/utils/entrada';

/** «Ingresar con Google» (back-end kept from the old app; web side rebuilt), with OR-B4-044. */
describe('sign in with Google', () => {
  beforeEach(() => {
    stubApi('OWNER');
    // These tests check the default public API URL; another file may have set it.
    delete process.env.API_PUBLIC_URL;
  });
  afterEach(() => vi.unstubAllGlobals());
  const at = (query: string, cookie = '') => ({
    request: new Request(`http://app.test/auth/google/callback?${query}`, { headers: { Cookie: cookie } }),
    params: {},
    context: {},
  });

  it('hands the browser to the API', async () => {
    expect((await runRoute(start, at('')) as Response).headers.get('Location')).toBe('https://api.wapsell.com/auth/google');
  });

  it('sends an account that needs MFA to the second step, with the ticket on the server', async () => {
    const res = (await runRoute(callback, at('mfa=activar&ticket=t-9'))) as Response;
    expect(res.headers.get('Location')).toBe('/es/auth/activar-mfa');
    const session = await getSession(res.headers.get('Set-Cookie'));
    expect(session.get('mfaTicket')).toBe('t-9');
    expect(session.get('jwt')).toBeUndefined();
  });

  it('opens the session for an account without MFA', async () => {
    const res = (await runRoute(callback, at('token=jwt-1'))) as Response;
    expect(res.headers.get('Location')).toBe('/panel');
    expect((await getSession(res.headers.get('Set-Cookie'))).get('jwt')).toBe('jwt-1');
  });

  // OR-B4-063: they also buy, and were asked to sign in on the way to pay their cart.
  it('enters as a customer when that is where they were going', async () => {
    const waiting = returnPlaceCookie('/carrito').split(';')[0];
    const res = (await runRoute(callback, at('token=jwt-1', waiting))) as Response;
    expect(res.headers.get('Location')).toBe('/entrar?como=cliente&volver=%2Fcarrito');
    expect(res.headers.get('Set-Cookie')).toContain('wapsell_volver=; Path=/; Max-Age=0');
    const step = (await runRoute(callback, at('mfa=verificar&ticket=t-9', waiting))) as Response;
    expect((await getSession(step.headers.get('Set-Cookie'))).get('mfaRedirect')).toBe('/entrar?como=cliente&volver=%2Fcarrito');
  });

  it('goes back to sign in when something is missing', async () => {
    const res = (await runRoute(callback, at(''))) as Response;
    expect(res.headers.get('Location')).toBe('/es/auth/login?error=google');
  });
});
