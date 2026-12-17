import type { ChildProcess } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * SSD-IAM-002 (D-RED-03 and D-IAM2 option A, Owner 2026-12-17) — one person, one User.
 * A buyer gets their User once the email is proven; never joined to someone else's User without
 * proof; registering a Business keeps that same User; deleting the account removes it.
 */
describe('P48 — identidad única del comprador (SSD-IAM-002)', () => {
  const PORT = '3498';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  const suffix = Date.now();
  const password = randomBytes(9).toString('base64url');
  const mail = (tag: string) => `p48-${tag}-${suffix}@example.test`;
  const businesses: string[] = [];

  const verificationLink = async (compradorId: string) => {
    const token = randomBytes(32).toString('base64url');
    await prisma.compradorToken.create({
      data: {
        compradorId,
        tipo: 'VERIFICAR_EMAIL',
        tokenHash: createHash('sha256').update(token).digest('hex'),
        expiresAt: new Date(Date.now() + 3_600_000),
      },
    });
    return token;
  };

  /** Signs up and verifies a buyer through the API; returns the buyer row afterwards. */
  const verifiedBuyer = async (email: string) => {
    await request(BASE)
      .post('/auth/comprador/registro')
      .send({ nombre: 'Persona P48', email, password })
      .expect(201);
    const created = await prisma.comprador.findUniqueOrThrow({ where: { email } });
    const res = await request(BASE)
      .post('/auth/comprador/verificar')
      .send({ token: await verificationLink(created.id) })
      .expect(200);
    const buyer = await prisma.comprador.findUniqueOrThrow({ where: { email } });
    return { buyer, token: res.body.accessToken as string };
  };

  const registerBusiness = async (email: string, tag: string) => {
    const res = await request(BASE)
      .post('/auth/registro')
      .send({ nombreNegocio: `Almacén P48 ${tag} ${suffix}`, nombre: 'Dueña', email })
      .expect(201);
    const empresa = await prisma.empresa.findUniqueOrThrow({ where: { slug: res.body.tienda } });
    businesses.push(empresa.id);
    return empresa.id;
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const emails = { contains: `-${suffix}@example.test` };
    await prisma.comprador.deleteMany({ where: { email: emails } });
    const usuarios = (
      await prisma.usuario.findMany({
        where: { businessId: { in: businesses } },
        select: { id: true },
      })
    ).map((u) => u.id);
    await prisma.auditLog.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.passwordResetToken.deleteMany({ where: { usuarioId: { in: usuarios } } });
    await prisma.userEmpresa.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.caja.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.rolNegocioPermiso.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.rolNegocio.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.user.deleteMany({ where: { email: emails } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarios } } });
    await deleteStoreCompanies(prisma, businesses);
    await prisma.$disconnect();
  });

  it('a new buyer gets their own User once the email is verified, with no staff access', async () => {
    const email = mail('nueva');
    await request(BASE)
      .post('/auth/comprador/registro')
      .send({ nombre: 'Persona P48', email, password })
      .expect(201);
    // Not verified yet: no User.
    expect(await prisma.user.count({ where: { email } })).toBe(0);

    const { buyer } = await verifiedBuyer(email);
    expect(buyer.userId).not.toBeNull();
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: buyer.userId as string },
      select: { email: true, usuarioId: true, Membership: { select: { id: true } } },
    });
    expect(user).toEqual({ email, usuarioId: null, Membership: [] });
  });

  it("never joins a buyer to someone's existing User by email (needs Login por rol)", async () => {
    const email = mail('duena');
    await registerBusiness(email, 'duena');
    const staffUser = await prisma.user.findFirstOrThrow({ where: { email } });

    const { buyer } = await verifiedBuyer(email);
    expect(buyer.userId).toBeNull();
    expect(await prisma.user.count({ where: { email } })).toBe(1);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: staffUser.id } })).email).toBe(
      email,
    );
  });

  it('a buyer who registers a Business keeps the same User, now the Owner', async () => {
    const email = mail('emprende');
    const { buyer } = await verifiedBuyer(email);
    const personId = buyer.userId as string;

    const businessId = await registerBusiness(email, 'emprende');
    const users = await prisma.user.findMany({
      where: { email },
      select: {
        id: true,
        usuarioId: true,
        Membership: { select: { businessId: true, role: true } },
      },
    });
    expect(users).toHaveLength(1);
    expect(users[0].id).toBe(personId);
    expect(users[0].usuarioId).not.toBeNull();
    expect(users[0].Membership).toEqual([{ businessId, role: 'OWNER' }]);
  });

  it('a staff email still cannot register a second Business', async () => {
    const email = mail('duena');
    await request(BASE)
      .post('/auth/registro')
      .send({ nombreNegocio: `Otro P48 ${suffix}`, nombre: 'Dueña', email })
      .expect(409);
  });

  it('a verified buyer from before gets their User at the next sign-in', async () => {
    const email = mail('antigua');
    await prisma.comprador.create({
      data: {
        email,
        nombre: 'Compradora antigua',
        passwordHash: await bcrypt.hash(password, 10),
        emailVerificadoAt: new Date(),
      },
    });
    await request(BASE).post('/auth/comprador/login').send({ email, password }).expect(200);
    const buyer = await prisma.comprador.findUniqueOrThrow({ where: { email } });
    expect(buyer.userId).not.toBeNull();
  });

  it("deleting the account removes the person's User, but never a staff User", async () => {
    const person = await verifiedBuyer(mail('borra'));
    await request(BASE)
      .post('/auth/comprador/eliminar-cuenta')
      .set('Authorization', `Bearer ${person.token}`)
      .send({ confirmacion: 'ELIMINAR', password })
      .expect((res) => expect(res.status).toBeLessThan(300));
    expect(await prisma.user.count({ where: { id: person.buyer.userId as string } })).toBe(0);

    // The buyer who became an Owner: their account goes, their staff User stays.
    const owner = await prisma.comprador.findUniqueOrThrow({ where: { email: mail('emprende') } });
    const login = await request(BASE)
      .post('/auth/comprador/login')
      .send({ email: mail('emprende'), password })
      .expect(200);
    await request(BASE)
      .post('/auth/comprador/eliminar-cuenta')
      .set('Authorization', `Bearer ${login.body.accessToken}`)
      .send({ confirmacion: 'ELIMINAR', password })
      .expect((res) => expect(res.status).toBeLessThan(300));
    expect(await prisma.user.count({ where: { id: owner.userId as string } })).toBe(1);
  });
});
