import type { ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * SSD-IAM-002 C3 (D-IAM2-02) — a buyer whose email is also a work account's joins them from the
 * buyer session: with the work password, or (Google-only work accounts) a fresh emailed link.
 * A work account that never proved the email (a business registered with someone else's email)
 * can never be joined. One removed from its team opens nothing: its person keeps the rest of
 * Wapsell. Real API and PostgreSQL.
 */
describe('SSD-IAM-002 C3 — unir desde la sesión de comprador', () => {
  const PORT = '3497';
  const BASE = `http://127.0.0.1:${PORT}`;
  const WORK_PASSWORD = randomBytes(9).toString('base64url');
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let company: { id: string };
  const people: Record<
    string,
    { usuarioId: string; userId: string; buyerId: string; auth: string; email: string }
  > = {};

  /** A work account (Usuario + User) and a verified buyer with the same email. */
  async function person(
    key: string,
    work: { passwordHash?: string; googleId?: string; activo?: boolean },
  ) {
    const email = `p49-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: {
        businessId: company.id,
        nombre: `Persona ${key}`,
        email,
        activo: true,
        rol: 'OWNER',
        ...work,
      },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email, nombre: `Persona ${key}`, usuarioId: usuario.id },
      select: { id: true },
    });
    const buyer = await prisma.comprador.create({
      data: { email, nombre: `Comprador ${key}`, emailVerificadoAt: new Date() },
      select: { id: true },
    });
    const jwt = new JwtService({ secret: process.env.JWT_SECRET });
    const token = await jwt.signAsync({ sub: buyer.id, typ: 'comprador' });
    people[key] = {
      usuarioId: usuario.id,
      userId: user.id,
      buyerId: buyer.id,
      auth: `Bearer ${token}`,
      email,
    };
  }

  const status = (key: string) =>
    request(BASE).get('/auth/comprador/unir').set('Authorization', people[key].auth);
  const joinedTo = async (key: string) =>
    (await prisma.comprador.findUniqueOrThrow({ where: { id: people[key].buyerId } })).userId;
  /** The emailed link (only its hash is kept): a known one, as if read from the inbox. */
  const emailedLink = async (key: string) => {
    const link = `p49-link-${key}-${suffix}`;
    await prisma.compradorToken.create({
      data: {
        compradorId: people[key].buyerId,
        tipo: 'UNIR_CUENTA',
        tokenHash: createHash('sha256').update(link).digest('hex'),
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    return link;
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    company = await prisma.empresa.create({
      data: { nombre: `P49 ${suffix}`, slug: `p49-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    const hash = await bcrypt.hash(WORK_PASSWORD, 4);
    await person('clave', { passwordHash: hash });
    await person('google', { googleId: `g49-${suffix}` });
    await person('otro', { googleId: `g49b-${suffix}` });
    await person('baja', { passwordHash: hash, activo: false });
    // Registered by someone else with this buyer's email: the work account never proved it.
    await person('sinprobar', {});
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const list = Object.values(people);
    await prisma.compradorToken.deleteMany({
      where: { compradorId: { in: list.map((p) => p.buyerId) } },
    });
    await prisma.comprador.deleteMany({ where: { id: { in: list.map((p) => p.buyerId) } } });
    await prisma.user.deleteMany({ where: { id: { in: list.map((p) => p.userId) } } });
    await prisma.usuario.deleteMany({ where: { id: { in: list.map((p) => p.usuarioId) } } });
    await deleteStoreCompanies(prisma, [company.id]);
    await prisma.$disconnect();
  });

  it('joins with the work password; a wrong one does not', async () => {
    expect((await status('clave').expect(200)).body).toEqual({
      estado: 'por-confirmar',
      metodo: 'clave',
    });
    await request(BASE)
      .post('/auth/comprador/unir/clave')
      .set('Authorization', people.clave.auth)
      .send({ password: `${WORK_PASSWORD}-mal` })
      .expect(401);
    expect(await joinedTo('clave')).toBeNull();
    // A password-protected work account is never joined by email.
    await request(BASE)
      .post('/auth/comprador/unir/mail')
      .set('Authorization', people.clave.auth)
      .expect(409);
    await request(BASE)
      .post('/auth/comprador/unir/clave')
      .set('Authorization', people.clave.auth)
      .send({ password: WORK_PASSWORD })
      .expect(200);
    expect(await joinedTo('clave')).toBe(people.clave.userId);
    expect((await status('clave').expect(200)).body).toEqual({ estado: 'unida' });
    await request(BASE)
      .post('/auth/comprador/unir/clave')
      .set('Authorization', people.clave.auth)
      .send({ password: WORK_PASSWORD })
      .expect(409);
  });

  it('a Google-only work account joins with a fresh link opened by the same buyer, once', async () => {
    expect((await status('google').expect(200)).body).toEqual({
      estado: 'por-confirmar',
      metodo: 'mail',
    });
    const sent = await request(BASE)
      .post('/auth/comprador/unir/mail')
      .set('Authorization', people.google.auth)
      .expect(200);
    expect(sent.body.email).toBe(people.google.email);
    const link = await emailedLink('google');
    // Another buyer cannot use it.
    await request(BASE)
      .post('/auth/comprador/unir/confirmar')
      .set('Authorization', people.otro.auth)
      .send({ token: link })
      .expect(401);
    await request(BASE)
      .post('/auth/comprador/unir/confirmar')
      .set('Authorization', people.google.auth)
      .send({ token: link })
      .expect(200);
    expect(await joinedTo('google')).toBe(people.google.userId);
    expect(await joinedTo('otro')).toBeNull();
    // Joined or not, the buyer session never opens the panel (BR-IAM-007).
    await request(BASE)
      .get('/messaging/conversations')
      .set('Authorization', people.google.auth)
      .expect(401);
    await request(BASE)
      .post('/auth/comprador/unir/confirmar')
      .set('Authorization', people.google.auth)
      .send({ token: link })
      .expect(401);
  });

  it('whoever was removed from their team joins with a fresh link, and that work session opens nothing', async () => {
    expect((await status('baja').expect(200)).body).toEqual({
      estado: 'por-confirmar',
      metodo: 'mail',
    });
    await request(BASE)
      .post('/auth/comprador/unir/clave')
      .set('Authorization', people.baja.auth)
      .send({ password: WORK_PASSWORD })
      .expect(409);
    await request(BASE)
      .post('/auth/comprador/unir/mail')
      .set('Authorization', people.baja.auth)
      .expect(200);
    await request(BASE)
      .post('/auth/comprador/unir/confirmar')
      .set('Authorization', people.baja.auth)
      .send({ token: await emailedLink('baja') })
      .expect(200);
    expect(await joinedTo('baja')).toBe(people.baja.userId);
    const { usuarioId, email } = people.baja;
    const work = signStaffToken({
      sub: usuarioId,
      email,
      nombre: 'Persona baja',
      businessId: company.id,
      permisos: [],
    });
    // SSD-IAM-003 PR 3: the work session never opens a buyer session (the route is gone).
    await request(BASE)
      .post('/auth/comprador/vinculo/entrar')
      .set('Authorization', `Bearer ${work}`)
      .expect(404);
  });

  it('a work account that never proved the email cannot be joined', async () => {
    expect((await status('sinprobar').expect(200)).body).toEqual({ estado: 'nada' });
    await request(BASE)
      .post('/auth/comprador/unir/mail')
      .set('Authorization', people.sinprobar.auth)
      .expect(409);
    await request(BASE)
      .post('/auth/comprador/unir/clave')
      .set('Authorization', people.sinprobar.auth)
      .send({ password: WORK_PASSWORD })
      .expect(409);
    expect(await joinedTo('sinprobar')).toBeNull();
  });

  it('needs a buyer session: a staff or missing token is refused', async () => {
    await request(BASE).get('/auth/comprador/unir').expect(401);
    await request(BASE)
      .post('/auth/comprador/unir/mail')
      .set('Authorization', 'Bearer x.y.z')
      .expect(401);
  });
});
