import type { ChildProcess } from 'node:child_process';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * SSD-CRE-001 §8.1 — the creator's showcase through the API: only with CREADOR ACTIVA, links
 * checked by network, limits, publishing needs the public profile and the checklist, the public
 * page shows the showcase only while published, pausing the capability hides it, one person
 * cannot touch another's items, and blocking a business is silent. Real API and DB.
 */
describe('SSD-CRE-001 — vidriera del creador por la API', () => {
  const PORT = '3495';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: string;
  let comercio: string;
  const people: Record<string, { userId: string; buyerId: string; auth: string }> = {};

  async function person(key: string) {
    const email = `p53-${key}-${suffix}@example.test`;
    const user = await prisma.user.create({ data: { email, nombre: key }, select: { id: true } });
    const buyer = await prisma.comprador.create({
      data: { email, nombre: key, emailVerificadoAt: new Date(), userId: user.id },
      select: { id: true },
    });
    const token = await new JwtService({ secret: process.env.JWT_SECRET }).signAsync({
      sub: buyer.id,
      typ: 'comprador',
    });
    people[key] = { userId: user.id, buyerId: buyer.id, auth: `Bearer ${token}` };
  }

  const as = (key: string) => {
    const auth = people[key].auth;
    return {
      get: (path: string) => request(BASE).get(path).set('Authorization', auth),
      put: (path: string) => request(BASE).put(path).set('Authorization', auth),
      post: (path: string) => request(BASE).post(path).set('Authorization', auth),
      del: (path: string) => request(BASE).delete(path).set('Authorization', auth),
    };
  };

  /** A public profile, 18+, with the CREADOR capability on. */
  async function creator(key: string) {
    await as(key)
      .put('/red/perfil')
      .send({ alias: `${key}_${suffix}`, nombreVisible: key, fechaNacimiento: '1990-05-01' })
      .expect(200);
    await as(key).post('/red/capacidades/creador/activar').expect(200);
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now().toString(36);
    await person('juana');
    await person('otro');
    comercio = (
      await prisma.empresa.create({
        data: { nombre: `P53 ${suffix}`, slug: `p53-${suffix}`, configuracion: {} },
        select: { id: true },
      })
    ).id;
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const users = Object.values(people).map((p) => p.userId);
    const mine = { where: { userId: { in: users } } };
    await prisma.creatorBlock.deleteMany(mine);
    await prisma.creatorRubro.deleteMany(mine);
    await prisma.creatorSocialLink.deleteMany(mine);
    await prisma.creatorService.deleteMany(mine);
    await prisma.creatorPortfolioItem.deleteMany(mine);
    await prisma.creatorProfile.deleteMany(mine);
    await prisma.aliasHistorial.deleteMany(mine);
    await prisma.userCapability.deleteMany(mine);
    await prisma.networkProfile.deleteMany(mine);
    await prisma.comprador.deleteMany({
      where: { id: { in: Object.values(people).map((p) => p.buyerId) } },
    });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.empresa.deleteMany({ where: { id: comercio } });
    await prisma.$disconnect();
  });

  it('BR-CRE-001: without the CREADOR capability the showcase answers CAPACIDAD_INACTIVA', async () => {
    const res = await as('otro').get('/red/creador/vidriera').expect(403);
    expect(res.body.code).toBe('CAPACIDAD_INACTIVA');
  });

  it('is born BORRADOR with the checklist; links are checked per network (BR-CRE-006)', async () => {
    await creator('juana');
    const born = await as('juana').get('/red/creador/vidriera').expect(200);
    expect(born.body).toMatchObject({ estado: 'BORRADOR', aceptaPropuestas: true });
    expect(born.body.faltan).toEqual(['TITULAR', 'RUBRO', 'RED', 'SERVICIO']);

    const rubros = (await as('juana').get('/red/rubros').expect(200)).body;
    expect(rubros).toHaveLength(15);
    await as('juana')
      .put('/red/creador/vidriera')
      .send({ rubroIds: ['gastronomia', 'moda', 'belleza', 'hogar'] })
      .expect(400);
    const unknown = await as('juana')
      .put('/red/creador/vidriera')
      .send({ rubroIds: ['no-existe'] })
      .expect(400);
    expect(unknown.body.code).toBe('RUBRO_INVALIDO');

    const wrong = await as('juana')
      .put('/red/creador/redes')
      .send({ redes: [{ red: 'INSTAGRAM', url: 'https://tiktok.com/@juana' }] })
      .expect(400);
    expect(wrong.body.code).toBe('URL_NO_PERMITIDA');
    await as('juana')
      .put('/red/creador/redes')
      .send({ redes: [{ red: 'OTRA', url: 'https://bit.ly/juana' }] })
      .expect(400);
    await as('juana')
      .post('/red/creador/portfolio')
      .send({ url: 'https://tinyurl.com/x' })
      .expect(400);
  });

  it('BR-CRE-002: publishing needs the public profile and a complete showcase', async () => {
    const hidden = await as('juana').post('/red/creador/vidriera/publicar').expect(409);
    expect(hidden.body.code).toBe('PERFIL_NO_PUBLICO');
    await as('juana').post('/red/perfil/publicar').send({ consentimiento: true }).expect(200);
    const incomplete = await as('juana').post('/red/creador/vidriera/publicar').expect(409);
    expect(incomplete.body.code).toBe('VIDRIERA_INCOMPLETA');
    expect(incomplete.body.faltan).toEqual(['TITULAR', 'RUBRO', 'RED', 'SERVICIO']);

    await as('juana')
      .put('/red/creador/vidriera')
      .send({ titular: 'Gastronomía en Rosario', rubroIds: ['gastronomia', 'gastronomia'] })
      .expect(200);
    await as('juana')
      .put('/red/creador/redes')
      .send({
        redes: [
          { red: 'INSTAGRAM', url: 'https://www.instagram.com/juana', seguidoresDeclarados: 12000 },
        ],
      })
      .expect(200);
    const withService = await as('juana')
      .post('/red/creador/servicios')
      .send({ titulo: 'Reel de 30 s', formato: 'REEL', precioDesde: 45000, plazoDias: 7 })
      .expect(201);
    expect(withService.body.servicios[0]).toMatchObject({ precioDesde: '45000.00', moneda: 'ARS' });
    await as('juana')
      .post('/red/creador/portfolio')
      .send({
        url: 'https://mi-blog.com.ar/campania',
        titulo: 'Campaña',
        marcaMencionada: 'Café X',
      })
      .expect(201);
    const done = await as('juana').post('/red/creador/vidriera/publicar').expect(200);
    expect(done.body).toMatchObject({ estado: 'PUBLICADO', faltan: [] });
    expect(done.body.rubros).toEqual([{ id: 'gastronomia', nombre: 'Gastronomía' }]);
  });

  it('the public page shows only the published showcase, without private data', async () => {
    const pub = await request(BASE).get(`/red/@/juana_${suffix}`).expect(200);
    expect(pub.body.creador).toMatchObject({
      titular: 'Gastronomía en Rosario',
      redes: [expect.objectContaining({ red: 'INSTAGRAM', seguidoresDeclarados: 12000 })],
      servicios: [expect.objectContaining({ titulo: 'Reel de 30 s', precioDesde: '45000.00' })],
      portfolio: [expect.objectContaining({ marcaMencionada: 'Café X' })],
    });
    expect(JSON.stringify(pub.body)).not.toMatch(/userId|bloqueos|fotoKey|@example|1990/);

    await as('juana').post('/red/creador/vidriera/ocultar').expect(200);
    expect((await request(BASE).get(`/red/@/juana_${suffix}`).expect(200)).body.creador).toBeNull();
    await as('juana').post('/red/creador/vidriera/publicar').expect(200);
  });

  it('BR-CRE-001: pausing the capability hides the showcase; reactivating does not republish', async () => {
    await as('juana').post('/red/capacidades/creador/pausar').expect(200);
    expect((await request(BASE).get(`/red/@/juana_${suffix}`).expect(200)).body.creador).toBeNull();
    await as('juana').get('/red/creador/vidriera').expect(403);
    await as('juana').post('/red/capacidades/creador/activar').expect(200);
    const back = await as('juana').get('/red/creador/vidriera').expect(200);
    expect(back.body.estado).toBe('OCULTO');
  });

  it("one creator cannot edit or delete another's items (404)", async () => {
    await creator('otro');
    const items = (await as('juana').get('/red/creador/vidriera').expect(200)).body;
    await as('otro')
      .put(`/red/creador/servicios/${items.servicios[0].id}`)
      .send({ titulo: 'Robado' })
      .expect(404);
    await as('otro').del(`/red/creador/servicios/${items.servicios[0].id}`).expect(404);
    await as('otro').del(`/red/creador/portfolio/${items.portfolio[0].id}`).expect(404);
    const after = (await as('juana').get('/red/creador/vidriera').expect(200)).body;
    expect(after.servicios[0].titulo).toBe('Reel de 30 s');
    expect(after.portfolio).toHaveLength(1);
  });

  it('D-CRE-07: blocking a business is idempotent; an unknown business is 404', async () => {
    await as('juana').post(`/red/creador/bloqueos/${comercio}`).expect(200);
    const twice = await as('juana').post(`/red/creador/bloqueos/${comercio}`).expect(200);
    expect(twice.body.bloqueos).toHaveLength(1);
    await as('juana')
      .post('/red/creador/bloqueos/00000000-0000-4000-8000-000000000000')
      .expect(404);
    const freed = await as('juana').del(`/red/creador/bloqueos/${comercio}`).expect(200);
    expect(freed.body.bloqueos).toHaveLength(0);
  });
});
