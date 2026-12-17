import type { ChildProcess } from 'node:child_process';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * SSD-PRF-001 — the person's network profile through the API: born private, public only with
 * consent, the public page shows only public fields and answers 404 alike for anything else,
 * 18+ for capabilities, unique alias, and deleting the account anonymizes it. Real API and DB.
 */
describe('SSD-PRF-001 — perfil de la Red por la API', () => {
  const PORT = '3496';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: string;
  const people: Record<string, { userId: string; buyerId: string; auth: string }> = {};

  async function person(key: string, joined = true) {
    const email = `p51-${key}-${suffix}@example.test`;
    const user = joined
      ? await prisma.user.create({ data: { email, nombre: key }, select: { id: true } })
      : null;
    const buyer = await prisma.comprador.create({
      data: { email, nombre: key, emailVerificadoAt: new Date(), userId: user?.id ?? null },
      select: { id: true },
    });
    const token = await new JwtService({ secret: process.env.JWT_SECRET }).signAsync({
      sub: buyer.id,
      typ: 'comprador',
    });
    people[key] = { userId: user?.id ?? '', buyerId: buyer.id, auth: `Bearer ${token}` };
  }

  const as = (key: string) => ({
    get: (path: string) => request(BASE).get(path).set('Authorization', people[key].auth),
    put: (path: string) => request(BASE).put(path).set('Authorization', people[key].auth),
    post: (path: string) => request(BASE).post(path).set('Authorization', people[key].auth),
  });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now().toString(36);
    await person('ana');
    await person('beto');
    await person('chica');
    await person('suelta', false);
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const users = Object.values(people)
      .map((p) => p.userId)
      .filter(Boolean);
    await prisma.aliasHistorial.deleteMany({ where: { userId: { in: users } } });
    await prisma.userCapability.deleteMany({ where: { userId: { in: users } } });
    await prisma.networkProfile.deleteMany({ where: { userId: { in: users } } });
    await prisma.comprador.deleteMany({
      where: { id: { in: Object.values(people).map((p) => p.buyerId) } },
    });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.$disconnect();
  });

  it('a buyer not joined to their person gets IDENTIDAD_SIN_UNIR; no session gets 401', async () => {
    const res = await as('suelta').get('/red/perfil').expect(409);
    expect(res.body.code).toBe('IDENTIDAD_SIN_UNIR');
    await request(BASE).get('/red/perfil').expect(401);
  });

  it('creates a private profile; the public page answers 404 until it is published with consent', async () => {
    const alias = `ana.${suffix}`;
    expect(
      (await as('ana').get(`/red/alias/${alias}/disponible`).expect(200)).body.disponible,
    ).toBe(true);
    const made = await as('ana')
      .put('/red/perfil')
      .send({
        alias: `@Ana.${suffix}`,
        nombreVisible: 'Ana',
        bio: 'Cocino',
        fechaNacimiento: '1990-05-01',
      })
      .expect(200);
    expect(made.body.perfil).toMatchObject({ alias, visibilidad: 'PRIVADO' });
    await request(BASE).get(`/red/@/${alias}`).expect(404);
    const refused = await as('ana')
      .post('/red/perfil/publicar')
      .send({ consentimiento: false })
      .expect(400);
    expect(refused.body.code).toBe('CONSENTIMIENTO_REQUERIDO');
    await as('ana').post('/red/perfil/publicar').send({ consentimiento: true }).expect(200);
    const pub = await request(BASE).get(`/red/@/${alias}`).expect(200);
    expect(Object.keys(pub.body).sort((a, b) => a.localeCompare(b))).toEqual([
      'alias',
      'bio',
      'creador',
      'insignias',
      'miembroDesde',
      'nombreVisible',
      'zona',
    ]);
    expect(JSON.stringify(pub.body)).not.toMatch(/1990|@example|userId/);
    await as('ana').post('/red/perfil/ocultar').expect(200);
    await request(BASE).get(`/red/@/${alias}`).expect(404);
  });

  it('an alias is unique and reserved words are refused', async () => {
    const taken = await as('beto')
      .put('/red/perfil')
      .send({ alias: `ana.${suffix}`, nombreVisible: 'Beto' })
      .expect(409);
    expect(taken.body.code).toBe('ALIAS_EN_USO');
    await as('beto')
      .put('/red/perfil')
      .send({ alias: 'wapsell', nombreVisible: 'Beto' })
      .expect(409);
    const bad = await as('beto')
      .put('/red/perfil')
      .send({ alias: 'a..b', nombreVisible: 'Beto' })
      .expect(400);
    expect(bad.body.code).toBe('ALIAS_INVALIDO');
    await as('beto')
      .put('/red/perfil')
      .send({ alias: `beto_${suffix}`, nombreVisible: 'Beto' })
      .expect(200);
    expect(
      (await as('beto').get(`/red/alias/ana.${suffix}/disponible`).expect(200)).body.disponible,
    ).toBe(false);
  });

  it('capabilities need 18+; activating one does not publish the profile', async () => {
    await as('chica')
      .put('/red/perfil')
      .send({ alias: `chica_${suffix}`, nombreVisible: 'Chica', fechaNacimiento: '2012-01-01' })
      .expect(200);
    const young = await as('chica').post('/red/capacidades/creador/activar').expect(403);
    expect(young.body.code).toBe('EDAD_INSUFICIENTE');
    const on = await as('ana').post('/red/capacidades/creador/activar').expect(200);
    expect(on.body.capacidades).toEqual([
      expect.objectContaining({ tipo: 'CREADOR', estado: 'ACTIVA' }),
    ]);
    expect(on.body.perfil.visibilidad).toBe('PRIVADO');
    await as('ana').post('/red/capacidades/creador/pausar').expect(200);
    await as('ana').post('/red/capacidades/sponsor/activar').expect(404);
  });

  it('deleting the account anonymizes the profile and reserves the alias', async () => {
    await as('beto')
      .post('/auth/comprador/eliminar-cuenta')
      .send({ confirmacion: 'ELIMINAR' })
      .expect(200);
    const profile = await prisma.networkProfile.findUniqueOrThrow({
      where: { userId: people.beto.userId },
    });
    expect(profile).toMatchObject({ estado: 'ANONIMIZADO', visibilidad: 'PRIVADO', bio: '' });
    const reserved = await prisma.aliasHistorial.findUnique({ where: { alias: `beto_${suffix}` } });
    expect(reserved?.userId).toBe(people.beto.userId);
    const user = await prisma.user.findUniqueOrThrow({ where: { id: people.beto.userId } });
    expect(user.email).not.toContain('@example.test');
  });
});
