import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formBody, toResponse } from './helpers/route';
import { loader as facebook } from '../app/routes/registro_.facebook';
import { action as codeAction, loader as codeLoader } from '../app/routes/registro_.facebook_.codigo';
import { loader as signup } from '../app/routes/registro';
import { loader as login } from '../app/routes/$lang.auth.login';

type Handler = (args: { request: Request; params: Record<string, string>; context: Record<string, never> }) => unknown;
const call = async (handler: unknown, url: string, init: RequestInit = {}) =>
  toResponse(await (handler as Handler)({ request: new Request(`http://app.test${url}`, init), params: {}, context: {} }));
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
/** The cookies a response leaves in the browser, ready to send back. */
const jar = (response: Response) =>
  response.headers.getSetCookie().filter((c) => !/Max-Age=0/i.test(c)).map((c) => c.split(';')[0]).join('; ');
const location = (response: Response) => response.headers.get('Location');

const buyer = { nombre: 'Ana Pérez', email: 'ana@test' };
const HERE = '/registro/facebook/codigo';

// OR-B4-061 — «Continuar con Facebook», for the buyer account.
describe('sign in with Facebook', () => {
  let api: ReturnType<typeof vi.fn<(input: string, init?: RequestInit) => Promise<Response>>>;
  const sentBody = (n = -1) => JSON.parse(String(api.mock.calls.at(n)?.[1]?.body)) as Record<string, string>;

  beforeEach(() => {
    process.env.API_BASE_URL = 'http://api.test';
    process.env.API_PUBLIC_URL = 'https://api.public';
    api = vi.fn<(input: string, init?: RequestInit) => Promise<Response>>();
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => api(String(input), init)));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.API_PUBLIC_URL;
    delete process.env.FACEBOOK_LOGIN_ENABLED;
  });

  /** The start: this browser's cookie and the value that must come back with it. */
  const start = async () => {
    const response = await call(facebook, '/registro/facebook');
    const to = new URL(location(response) ?? '');
    return { to: `${to.origin}${to.pathname}`, web: to.searchParams.get('web') ?? '', cookie: jar(response) };
  };
  /** The first time, up to the screen of the code. */
  const firstTime = async (email: string | null = buyer.email) => {
    const { web, cookie } = await start();
    api.mockResolvedValueOnce(reply({ alta: 'sealed-2', nombre: buyer.nombre, email }));
    const back = await call(facebook, `/registro/facebook?alta=sealed-1&web=${web}`, { headers: { Cookie: cookie } });
    expect(location(back)).toBe(HERE);
    return jar(back);
  };
  const post = (cookie: string, pairs: Array<[string, string]>) =>
    call(codeAction, HERE, { method: 'POST', headers: { Cookie: cookie }, body: formBody(pairs) });
  const open = async (cookie: string, url = HERE) => (await call(codeLoader, url, { headers: { Cookie: cookie } })).json();

  it('the button shows only when it is turned on; the address works anyway', async () => {
    expect(await (await call(signup, '/registro')).json()).toMatchObject({ facebook: false });
    process.env.FACEBOOK_LOGIN_ENABLED = '1';
    expect(await (await call(signup, '/registro')).json()).toMatchObject({ facebook: true });
    expect(await (await call(login, '/es/auth/login')).json()).toMatchObject({ facebook: true });
    delete process.env.FACEBOOK_LOGIN_ENABLED;
    expect((await start()).to).toBe('https://api.public/auth/comprador/facebook');
  });

  it('a known Facebook goes straight in, only from the browser that started', async () => {
    const { web, cookie } = await start();
    const foreign = await call(facebook, `/registro/facebook?token=attacker&web=${web}`);
    expect(location(foreign)).toBe('/registro?error=facebook');
    expect(api).not.toHaveBeenCalled();

    api.mockResolvedValue(reply(buyer));
    const back = await call(facebook, `/registro/facebook?token=buyer-jwt&web=${web}`, { headers: { Cookie: cookie } });
    expect(location(back)).toBe('/inicio');
    expect(jar(back)).toContain('__wapsell_buyer=');
  });

  it('the first time sends the code to Facebook’s email and enters with it', async () => {
    const cookie = await firstTime();
    expect(sentBody()).toEqual({ alta: 'sealed-1' });
    expect(await open(cookie)).toEqual({ nombre: 'Ana', email: buyer.email, sent: false });

    const short = await post(cookie, [['intent', 'entrar'], ['codigo', '12']]);
    expect(short.status).toBe(400);
    api.mockResolvedValueOnce(reply({ message: 'Ese código no es correcto.' }, 401));
    const wrong = await post(cookie, [['intent', 'entrar'], ['codigo', '000 000']]);
    expect(await wrong.json()).toEqual({ error: 'Ese código no es correcto.' });

    api.mockResolvedValueOnce(reply({ accessToken: 'buyer-jwt', comprador: buyer }));
    const entered = await post(cookie, [['intent', 'entrar'], ['codigo', '123 456']]);
    expect(sentBody()).toEqual({ alta: 'sealed-2', codigo: '123456' });
    expect(location(entered)).toBe('/inicio');
    expect(jar(entered)).toContain('__wapsell_buyer=');
    expect(jar(entered)).not.toContain('__wapsell_facebook_alta');
  });

  it('asks for the email when Facebook gives none, or for another one', async () => {
    const cookie = await firstTime(null);
    expect(await open(cookie)).toMatchObject({ email: null });
    api.mockResolvedValueOnce(reply({ alta: 'sealed-3', nombre: buyer.nombre, email: 'otra@test' }));
    const sent = await post(cookie, [['intent', 'enviar'], ['email', ' otra@test ']]);
    expect(sentBody()).toEqual({ alta: 'sealed-2', email: 'otra@test' });
    expect(location(sent)).toBe(`${HERE}?enviado=1`);
    expect(await open(jar(sent), `${HERE}?enviado=1`)).toMatchObject({ email: 'otra@test', sent: true });

    const other = await post(jar(sent), [['intent', 'otro-email']]);
    expect(await open(jar(other))).toMatchObject({ email: null });
  });

  it('if the email could not be sent it still lets the person try', async () => {
    const { web, cookie } = await start();
    api.mockResolvedValueOnce(reply({ message: 'No pudimos enviar el email ahora.' }, 503));
    const back = await call(facebook, `/registro/facebook?alta=sealed-1&web=${web}`, { headers: { Cookie: cookie } });
    expect(location(back)).toBe(HERE);
    expect(await open(jar(back))).toMatchObject({ email: null });
  });

  it('without a first time waiting there is no code to type', async () => {
    expect(location(await call(codeLoader, HERE))).toBe('/registro');
    expect(location(await post('', [['intent', 'entrar'], ['codigo', '123456']]))).toBe('/registro?error=facebook');
  });
});
