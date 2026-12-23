import type { ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * OR-B4-061 — «Continuar con Facebook» with the real API and database; Facebook and the email
 * provider are a small server of this test. The first time a code to the email opens the account
 * (new, or the one with that email); afterwards Facebook signs in directly.
 */
describe('P58 — ingresar con Facebook', () => {
  const PORT = '3520';
  const OUTSIDE = 3521;
  const BASE = `http://127.0.0.1:${PORT}`;
  const outsideUrl = `http://127.0.0.1:${OUTSIDE}`;
  const web = randomBytes(24).toString('base64url');
  const suffix = Date.now();
  const mail = (who: string) => `p58-${who}-${suffix}@example.test`;
  const inbox: Array<{ to: string | string[]; subject: string }> = [];
  let facebook: { id: string; name: string; email?: string };
  let prisma: PrismaService;
  let api: ChildProcess;
  let outside: Server;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    outside = createServer((req, res) => {
      const answer = (body: unknown) =>
        res.setHeader('Content-Type', 'application/json').end(JSON.stringify(body));
      if (req.method === 'GET') {
        return answer(req.url?.startsWith('/me') ? facebook : { access_token: 'fb-token' });
      }
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        inbox.push(JSON.parse(body));
        answer({ id: `mail-${inbox.length}` });
      });
    }).listen(OUTSIDE);
    api = spawnApi({
      PORT,
      FACEBOOK_APP_ID: 'app-1',
      FACEBOOK_APP_SECRET: 'app-secret',
      FACEBOOK_CALLBACK_URL: `${BASE}/auth/facebook/callback`,
      FACEBOOK_GRAPH_URL: outsideUrl,
      RESEND_API_KEY: 're_p58',
      RESEND_FROM_EMAIL: 'p58@example.test',
      RESEND_BASE_URL: outsideUrl,
    });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (api && !api.killed) api.kill();
    outside?.close();
    await prisma.comprador.deleteMany({ where: { email: { contains: `-${suffix}@` } } });
    await prisma.user.deleteMany({
      where: { email: { contains: `-${suffix}@` }, usuarioId: null },
    });
    await prisma.$disconnect();
  });

  /** One of the two starts of the web (/auth/comprador/…): its state and this browser's cookie. */
  const start = async (with_: 'facebook' | 'google') => {
    const res = await request(BASE).get(`/auth/comprador/${with_}?web=${web}`).expect(302);
    return {
      state: new URL(res.headers.location).searchParams.get('state') ?? '',
      cookie: String(res.headers['set-cookie']).split(';')[0],
    };
  };
  const callback = async (query: Record<string, string>, cookie = '') => {
    const res = await request(BASE)
      .get('/auth/facebook/callback')
      .query(query)
      .set('Cookie', cookie)
      .expect(302);
    return new URL(res.headers.location);
  };
  /** The whole trip to Facebook and back: the page of the web that receives the answer. */
  const trip = async () => {
    const { state, cookie } = await start('facebook');
    return callback({ code: 'yes', state }, cookie);
  };
  const post = (path: string, body: object) =>
    request(BASE).post(`/auth/comprador/facebook/${path}`).send(body);
  /** The first time: the trip, the code to the email and the code typed. */
  const firstTime = async (email?: string) => {
    const alta = (await trip()).searchParams.get('alta');
    const sent = await post('codigo', { alta, ...(email ? { email } : {}) }).expect(200);
    const codigo = inbox.at(-1)?.subject.slice(0, 6);
    return post('confirmar', { alta: sent.body.alta, codigo }).expect(200);
  };

  it('someone new: nothing is stored until the code of the email; afterwards, straight in', async () => {
    facebook = { id: `p58-ana-${suffix}`, name: 'Ana Pérez', email: mail('ana') };
    const page = await trip();
    expect(page.pathname).toBe('/registro/facebook');
    expect(page.searchParams.get('web')).toBe(web);
    expect(page.searchParams.get('token')).toBeNull();

    const sent = await post('codigo', { alta: page.searchParams.get('alta') }).expect(200);
    expect(sent.body).toMatchObject({ nombre: 'Ana Pérez', email: mail('ana') });
    expect([inbox.at(-1)?.to].flat()).toEqual([mail('ana')]);
    const codigo = inbox.at(-1)?.subject.slice(0, 6) ?? '';
    const wrong = codigo === '000000' ? '000001' : '000000';
    await post('confirmar', { alta: sent.body.alta, codigo: wrong }).expect(401);
    expect(await prisma.comprador.count({ where: { email: mail('ana') } })).toBe(0);

    const opened = await post('confirmar', { alta: sent.body.alta, codigo }).expect(200);
    await request(BASE)
      .get('/auth/comprador/me')
      .set('Authorization', `Bearer ${opened.body.accessToken}`)
      .expect(200);
    const buyer = await prisma.comprador.findUniqueOrThrow({ where: { email: mail('ana') } });
    expect(buyer).toMatchObject({ nombre: 'Ana Pérez', facebookId: facebook.id });
    expect(buyer.emailVerificadoAt).not.toBeNull();
    expect(buyer.userId).not.toBeNull();

    const mails = inbox.length;
    const again = await trip();
    expect(again.searchParams.get('alta')).toBeNull();
    const me = await request(BASE)
      .get('/auth/comprador/me')
      .set('Authorization', `Bearer ${again.searchParams.get('token')}`)
      .expect(200);
    expect(me.body.id).toBe(buyer.id);
    expect(inbox).toHaveLength(mails);
  });

  it('joins the account that already has that email, which keeps its password', async () => {
    const password = randomBytes(9).toString('base64url');
    const before = await prisma.comprador.create({
      data: {
        email: mail('beto'),
        nombre: 'Beto',
        passwordHash: await bcrypt.hash(password, 4),
        emailVerificadoAt: new Date(),
      },
    });
    // Facebook gave no email: the person types it.
    facebook = { id: `p58-beto-${suffix}`, name: 'Alberto' };
    const opened = await firstTime(mail('beto'));
    expect(opened.body.comprador).toMatchObject({ id: before.id, nombre: 'Beto' });
    await request(BASE)
      .post('/auth/comprador/login')
      .send({ email: mail('beto'), password })
      .expect(200);
  });

  it('an account someone else started with that email loses their password', async () => {
    const password = randomBytes(9).toString('base64url');
    const started = await prisma.comprador.create({
      data: {
        email: mail('caro'),
        nombre: 'Otra persona',
        passwordHash: await bcrypt.hash(password, 4),
      },
    });
    facebook = { id: `p58-caro-${suffix}`, name: 'Caro', email: mail('caro') };
    await firstTime();
    const after = await prisma.comprador.findUniqueOrThrow({ where: { id: started.id } });
    expect(after).toMatchObject({ passwordHash: null, facebookId: facebook.id });
    // Signing up again with a password points to Facebook.
    const again = await request(BASE)
      .post('/auth/comprador/registro')
      .send({ nombre: 'Caro', email: mail('caro'), password })
      .expect(409);
    expect(again.body.message).toContain('Continuar con Facebook');
  });

  it('goes back to the sign-up when it was declined or is not from this browser', async () => {
    const failed = '/registro?error=facebook';
    const target = (url: URL) => url.pathname + url.search;
    const mine = await start('facebook');
    expect(target(await callback({ state: mine.state, error: 'access_denied' }, mine.cookie))).toBe(
      failed,
    );
    expect(target(await callback({ code: 'yes', state: mine.state }))).toBe(failed);
    expect(target(await callback({ code: 'yes', state: 'x' }, mine.cookie))).toBe(failed);
    // A state of the Google flow does not work here.
    const google = await start('google');
    expect(target(await callback({ code: 'yes', state: google.state }, google.cookie))).toBe(
      failed,
    );
  });
});
