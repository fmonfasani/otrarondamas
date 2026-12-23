import { createHmac } from 'node:crypto';
import { resetRateLimits } from '../../common/rate-limit/rate-limit';
import type { EmailService } from '../../email/email.service';
import type { CompradorService } from './comprador.service';

// The real module pulls every business service in; here only what it hands to Facebook matters.
await jest.unstable_mockModule('./comprador.service', () => ({
  CompradorService: class CompradorService {},
  escapeHtml: (value: string) => value.replaceAll('<', '&lt;'),
  isEmail: (value: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value),
}));
const { FacebookLoginService } = await import('./facebook-login.service');

describe('FacebookLoginService (OR-B4-061)', () => {
  const buyers = { loginWithFacebook: jest.fn(), joinFacebook: jest.fn() };
  const send = jest.fn<Promise<boolean>, [string, string, string]>();
  const service = new FacebookLoginService(
    buyers as unknown as CompradorService,
    { send } as unknown as EmailService,
  );
  const graph = jest.fn<Promise<Response>, [string]>();
  const realFetch = global.fetch;
  const me = {
    id: 'fb-1',
    name: 'Ana Pérez',
    email: 'Ana@Correo.com',
    picture: { data: { url: 'https://lookaside.test/ana.jpg', is_silhouette: false } },
  };
  const answers = (profile: unknown) =>
    graph.mockImplementation(async (url) =>
      Response.json(url.includes('/oauth/access_token') ? { access_token: 'fb-token' } : profile),
    );
  const firstTime = async (profile: unknown = me) => {
    answers(profile);
    buyers.loginWithFacebook.mockResolvedValue(null as never);
    return ((await service.finish('code-1')) as { alta: string }).alta;
  };
  const codeSent = () => /^\d{6}/.exec(send.mock.calls.at(-1)?.[1] ?? '')?.[0] ?? '';

  beforeEach(() => {
    process.env.JWT_SECRET = 'facebook-spec-secret';
    process.env.FACEBOOK_APP_ID = 'app-1';
    process.env.FACEBOOK_APP_SECRET = 'app-secret';
    process.env.FACEBOOK_CALLBACK_URL = 'https://api.test/auth/facebook/callback';
    global.fetch = ((input: unknown) => graph(String(input))) as typeof fetch;
    send.mockResolvedValue(true);
    resetRateLimits();
  });
  afterEach(() => {
    jest.clearAllMocks();
    jest.useRealTimers();
    global.fetch = realFetch;
    for (const key of ['APP_ID', 'APP_SECRET', 'CALLBACK_URL'])
      delete process.env[`FACEBOOK_${key}`];
  });

  it('is simply not available without the keys', () => {
    delete process.env.FACEBOOK_APP_SECRET;
    expect(service.dialogUrl('state-1')).toBeNull();
  });

  it('asks Facebook only for the public profile and the email', () => {
    const url = new URL(service.dialogUrl('state-1') ?? '');
    expect(url.origin + url.pathname).toBe('https://www.facebook.com/v27.0/dialog/oauth');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'app-1',
      redirect_uri: 'https://api.test/auth/facebook/callback',
      state: 'state-1',
      scope: 'public_profile,email',
    });
  });

  it('signs in directly when that Facebook already has an account', async () => {
    answers(me);
    buyers.loginWithFacebook.mockResolvedValue({ accessToken: 'session-1' } as never);
    await expect(service.finish('code-1')).resolves.toEqual({ token: 'session-1' });
    expect(buyers.loginWithFacebook).toHaveBeenCalledWith({
      facebookId: 'fb-1',
      nombre: 'Ana Pérez',
      email: 'ana@correo.com',
      fotoUrl: 'https://lookaside.test/ana.jpg',
    });
    // The profile is read with the proof that the call comes from this app.
    const [exchange, profile] = graph.mock.calls.map(([url]) => new URL(url).searchParams);
    expect(exchange.get('redirect_uri')).toBe('https://api.test/auth/facebook/callback');
    expect(profile.get('appsecret_proof')).toBe(
      createHmac('sha256', 'app-secret').update('fb-token').digest('hex'),
    );
  });

  it('the first time it only gives a ticket, and nobody can read it', async () => {
    const alta = await firstTime();
    expect(buyers.joinFacebook).not.toHaveBeenCalled();
    const readable = alta
      .split('.')
      .map((part) => Buffer.from(part, 'base64url').toString('latin1'));
    expect([alta, ...readable].join(' ').toLowerCase()).not.toContain('ana');
  });

  it('leaves out Facebook’s grey silhouette', async () => {
    answers({ ...me, picture: { data: { url: 'https://x.test/grey.jpg', is_silhouette: true } } });
    buyers.loginWithFacebook.mockResolvedValue({ accessToken: 's' } as never);
    await service.finish('code-1');
    expect(buyers.loginWithFacebook).toHaveBeenCalledWith(
      expect.objectContaining({ fotoUrl: null }),
    );
  });

  it('sends the code to Facebook’s email and opens the account with it', async () => {
    const sent = await service.sendCode(await firstTime());
    expect(sent).toMatchObject({ nombre: 'Ana Pérez', email: 'ana@correo.com' });
    expect(send.mock.calls[0][0]).toBe('ana@correo.com');
    expect(send.mock.calls[0][2]).toContain(codeSent());

    buyers.joinFacebook.mockResolvedValue({ accessToken: 'session-2' } as never);
    await expect(service.confirm(sent.alta, codeSent())).resolves.toEqual({
      accessToken: 'session-2',
    });
    expect(buyers.joinFacebook).toHaveBeenCalledWith(
      expect.objectContaining({ facebookId: 'fb-1', nombre: 'Ana Pérez' }),
      'ana@correo.com',
    );
  });

  it('asks for the email when Facebook gives none, or the person wants another', async () => {
    const alta = await firstTime({ id: 'fb-1', name: 'Ana Pérez' });
    await expect(service.sendCode(alta)).resolves.toEqual({
      alta,
      nombre: 'Ana Pérez',
      email: null,
    });
    expect(send).not.toHaveBeenCalled();
    await expect(service.sendCode(alta, 'sin-arroba')).rejects.toThrow('Revisá el email');

    const sent = await service.sendCode(alta, ' Otra@Correo.com ');
    await service.confirm(sent.alta, codeSent());
    expect(buyers.joinFacebook).toHaveBeenCalledWith(expect.anything(), 'otra@correo.com');
  });

  it('a wrong code never opens the account, and five tries end it', async () => {
    const { alta } = await service.sendCode(await firstTime());
    const right = codeSent();
    const wrong = right === '000000' ? '000001' : '000000';
    for (let i = 0; i < 5; i++) {
      await expect(service.confirm(alta, wrong)).rejects.toThrow('no es correcto');
    }
    await expect(service.confirm(alta, right)).rejects.toThrow('Pedí otro código');
    expect(buyers.joinFacebook).not.toHaveBeenCalled();
  });

  it('refuses a ticket without a code, a touched one and an old one', async () => {
    const alta = await firstTime();
    await expect(service.confirm(alta, '123456')).rejects.toThrow('Primero pedí el código');
    await expect(service.sendCode(`${alta.slice(0, -4)}AAAA`)).rejects.toThrow('Empezá de nuevo');
    await expect(service.sendCode('cualquier cosa')).rejects.toThrow('Empezá de nuevo');
    jest.useFakeTimers({ now: Date.now() + 31 * 60_000 });
    await expect(service.sendCode(alta)).rejects.toThrow('Empezá de nuevo');
  });

  it('sends at most ten codes a day to the same email', async () => {
    const alta = await firstTime();
    for (let i = 0; i < 10; i++) await service.sendCode(alta);
    await expect(service.sendCode(alta)).rejects.toThrow('Pediste muchos códigos');
    expect(send).toHaveBeenCalledTimes(10);
  });

  it('says so when the email could not be sent', async () => {
    send.mockResolvedValue(false);
    await expect(service.sendCode(await firstTime())).rejects.toThrow('No pudimos enviar el email');
  });

  it('a refusal from Facebook never carries the app secret', async () => {
    graph.mockResolvedValue(Response.json({ error: { code: 100 } }, { status: 400 }));
    await expect(service.finish('code-1')).rejects.toThrow(
      '/oauth/access_token answered 400 (code 100)',
    );
  });
});
