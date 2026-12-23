import { createHmac } from 'node:crypto';
import { InstagramClient, InstagramError } from './instagram.client';

describe('InstagramClient (OR-B4-061)', () => {
  const client = new InstagramClient();
  const calls: Array<{ url: URL; form: Record<string, string> }> = [];
  const realFetch = global.fetch;
  let answer: (url: URL) => { status?: number; body: string };

  const ok = (body: unknown) => ({ body: JSON.stringify(body) });
  const refused = (code: number) => ({ status: 400, body: JSON.stringify({ error: { code } }) });

  beforeEach(() => {
    process.env.INSTAGRAM_APP_ID = 'ig-app';
    process.env.INSTAGRAM_APP_SECRET = 'ig-secret';
    process.env.INSTAGRAM_CALLBACK_URL = 'https://app.test/cuenta/red/instagram';
    calls.length = 0;
    global.fetch = (async (input: unknown, init?: RequestInit) => {
      const url = new URL(String(input));
      const form = Object.fromEntries((init?.body as URLSearchParams | undefined) ?? []);
      calls.push({ url, form: form as Record<string, string> });
      const { status = 200, body } = answer(url);
      return new Response(body, { status });
    }) as typeof fetch;
  });
  afterEach(() => {
    global.fetch = realFetch;
    for (const key of ['APP_ID', 'APP_SECRET', 'CALLBACK_URL'])
      delete process.env[`INSTAGRAM_${key}`];
  });

  it('is simply not available without the keys', () => {
    delete process.env.INSTAGRAM_APP_SECRET;
    expect(() => client.authorizeUrl('state-1')).toThrow('todavía no está disponible');
  });

  it('asks Instagram only to read the account', () => {
    const url = new URL(client.authorizeUrl('state-1'));
    expect(url.origin + url.pathname).toBe('https://www.instagram.com/oauth/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'ig-app',
      redirect_uri: 'https://app.test/cuenta/red/instagram',
      response_type: 'code',
      scope: 'instagram_business_basic',
      state: 'state-1',
    });
  });

  it.each([
    ['in a list', { data: [{ access_token: 'short', user_id: 1 }] }],
    ['alone', { access_token: 'short', user_id: 1 }],
  ])('turns the code into the 60-day permission (first answer %s)', async (_shape, short) => {
    answer = (url) =>
      ok(url.pathname.startsWith('/oauth') ? short : { access_token: 'long', expires_in: 5000 });
    const before = Date.now();
    const access = await client.connect('code-1#_');
    expect(access.token).toBe('long');
    expect(access.venceAt.getTime()).toBeGreaterThanOrEqual(before + 5_000_000);
    expect(calls[0]).toMatchObject({
      form: { code: 'code-1', client_secret: 'ig-secret', grant_type: 'authorization_code' },
    });
    expect(calls[0].url.href).toBe('https://api.instagram.com/oauth/access_token');
    expect(calls[1].url.searchParams.get('grant_type')).toBe('ig_exchange_token');
    expect(calls[1].url.searchParams.get('access_token')).toBe('short');
  });

  it('reads the account, with ids longer than a JavaScript number', async () => {
    answer = () => ({
      body: `{"id":24123456789012345678,"user_id":"17841400000000001","username":"lucia.cocina",
        "name":" Lucía Cocina ","account_type":"Media_Creator","followers_count":15200,
        "follows_count":310,"media_count":87,"biography":"Recetas fáciles 🍝",
        "website":"https://luciacocina.com.ar","profile_picture_url":"https://cdn.test/l.jpg"}`,
    });
    await expect(client.profile('long')).resolves.toEqual({
      instagramId: '17841400000000001',
      appUserId: '24123456789012345678',
      usuario: 'lucia.cocina',
      nombre: 'Lucía Cocina',
      biografia: 'Recetas fáciles 🍝',
      web: 'https://luciacocina.com.ar',
      tipo: 'MEDIA_CREATOR',
      seguidores: 15200,
      seguidos: 310,
      publicaciones: 87,
      fotoUrl: 'https://cdn.test/l.jpg',
    });
  });

  it('does without the fields Instagram does not give to this sign-in', async () => {
    answer = (url) =>
      url.searchParams.get('fields')?.includes('biography')
        ? refused(100)
        : ok({ user_id: '1', username: 'lucia', followers_count: 'many' });
    await expect(client.profile('long')).resolves.toMatchObject({
      usuario: 'lucia',
      biografia: '',
      web: null,
      seguidores: null,
      fotoUrl: null,
    });
    expect(calls).toHaveLength(2);
  });

  it('shows no link that hides where it leads, and trusts no strange user name', async () => {
    answer = () => ok({ user_id: '1', username: 'lucia', website: 'https://bit.ly/x' });
    await expect(client.profile('long')).resolves.toMatchObject({ web: null });
    answer = () => ok({ user_id: '1', username: 'lucia/../otra' });
    await expect(client.profile('long')).rejects.toThrow('gave no account');
  });

  it('says when the person has to connect again, and never repeats what Instagram wrote', async () => {
    answer = () => ({
      status: 400,
      body: JSON.stringify({ error: { code: 190, message: 'token of Lucía' } }),
    });
    const error = await client.renew('secret-token').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(InstagramError);
    expect((error as InstagramError).expired).toBe(true);
    expect((error as InstagramError).message).not.toMatch(/Lucía|secret/);
    answer = () => ({ status: 502, body: '<html>' });
    await expect(client.renew('secret-token')).rejects.toMatchObject({ expired: false });
  });

  it("opens Meta's notice only when Meta signed it", () => {
    const notice = (payload: string, secret = 'ig-secret') => {
      const body = Buffer.from(payload).toString('base64url');
      return `${createHmac('sha256', secret).update(body).digest('base64url')}.${body}`;
    };
    expect(client.signedUser(notice('{"user_id":"17841400000000001"}'))).toBe('17841400000000001');
    expect(client.signedUser(notice('{"user_id":24123456789012345678}'))).toBe(
      '24123456789012345678',
    );
    const invalid = [
      notice('{"user_id":"1"}', 'another-secret'),
      notice('{"issued_at":1}'),
      `${notice('{"user_id":"1"}').split('.')[0]}.${Buffer.from('{"user_id":"2"}').toString('base64url')}`,
      '.',
      '',
      undefined,
      ['a', 'b'],
    ];
    for (const value of invalid) {
      expect(() => client.signedUser(value)).toThrow('Pedido inválido.');
    }
  });
});
