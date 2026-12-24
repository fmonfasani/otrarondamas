import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { blockStoreAsCreator, deleteBlockingCreators } from './helpers/store-block.fixture';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * SSD-CRE-001 §8.2 — a business finds creators from the panel: only PUBLICADO showcases of public,
 * active creators (BR-CRE-010); a creator who blocked the business is simply not there (D-CRE-07);
 * filters by rubro, zone and network; favorites are the business's own (BR-CRE-012); no person id
 * or private data leaves; CREATORS_VIEW / CREATORS_MANAGE by role. Real API and DB.
 */
describe('SSD-CRE-001 — descubrimiento de creadores desde el panel', () => {
  const PORT = '3494';
  const BASE = `http://127.0.0.1:${PORT}`;
  const enforce = process.env.AUTHZ_ENGINE_MODE === 'enforce';
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: string;
  const businesses: string[] = [];
  const staff: { legacyId: string; userId: string; auth: string }[] = [];
  const creators: Record<string, string> = {};
  let cafe: string;
  let pizzeria: string;
  let auth: Record<'owner' | 'vendedor' | 'stock' | 'pizza', string>;

  async function business(name: string) {
    const id = (
      await prisma.empresa.create({
        data: { nombre: `P54 ${name} ${suffix}`, slug: `p54-${name}-${suffix}`, configuracion: {} },
        select: { id: true },
      })
    ).id;
    businesses.push(id);
    return id;
  }

  async function member(businessId: string, role: 'OWNER' | 'VENDEDOR' | 'GESTOR_DE_STOCK') {
    const email = `p54-${role.toLowerCase()}-${staff.length}-${suffix}@example.test`;
    const legacy = await prisma.usuario.create({
      data: { businessId, nombre: role, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `c-${email}`, nombre: role, usuarioId: legacy.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role, status: 'ACTIVE' },
    });
    const token = signStaffToken({ sub: legacy.id, email, nombre: role, businessId, permisos: [] });
    staff.push({ legacyId: legacy.id, userId: user.id, auth: `Bearer ${token}` });
    return `Bearer ${token}`;
  }

  /** A creator straight in the DB: public profile, capability and showcase in the given state. */
  async function creator(
    key: string,
    opts: {
      estado?: string;
      visibilidad?: string;
      capacidad?: string;
      rubro?: string;
      provincia?: string;
      red?: string;
    } = {},
  ) {
    const user = await prisma.user.create({
      data: { email: `p54-${key}-${suffix}@example.test`, nombre: key },
      select: { id: true },
    });
    const userId = user.id;
    creators[key] = userId;
    await prisma.networkProfile.create({
      data: {
        userId,
        alias: `${key}_${suffix}`,
        nombreVisible: `Creador ${key}`,
        visibilidad: opts.visibilidad ?? 'PUBLICO',
        zonaProvincia: opts.provincia ?? 'Santa Fe',
        zonaLocalidad: 'Rosario',
        fechaNacimiento: new Date('1990-05-01'),
      },
    });
    await prisma.userCapability.create({
      data: { userId, tipo: 'CREADOR', estado: opts.capacidad ?? 'ACTIVA' },
    });
    await prisma.creatorProfile.create({
      data: { userId, titular: `Titular ${key}`, estado: opts.estado ?? 'PUBLICADO' },
    });
    await prisma.creatorRubro.create({
      data: { userId, rubroId: opts.rubro ?? 'gastronomia' },
    });
    const red = opts.red ?? 'INSTAGRAM';
    await prisma.creatorSocialLink.create({
      data: {
        userId,
        red,
        url: `https://${red === 'TIKTOK' ? 'tiktok' : 'instagram'}.com/${key}`,
        seguidoresDeclarados: 5000,
      },
    });
    await prisma.creatorService.createMany({
      data: [
        { userId, titulo: 'Reel', formato: 'REEL', precioDesde: 30000 },
        { userId, titulo: 'Posteo', formato: 'POST', precioDesde: 10000 },
      ],
    });
    return userId;
  }

  const list = (who: string, query = '') =>
    request(BASE).get(`/red/creadores${query}`).set('Authorization', who);
  const aliasesIn = (body: { creadores: { alias: string }[] }) =>
    body.creadores.map((c) => c.alias.replace(`_${suffix}`, '')).sort((a, b) => a.localeCompare(b));

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now().toString(36);
    cafe = await business('cafe');
    pizzeria = await business('pizzeria');
    auth = {
      owner: await member(cafe, 'OWNER'),
      vendedor: await member(cafe, 'VENDEDOR'),
      stock: await member(cafe, 'GESTOR_DE_STOCK'),
      pizza: await member(pizzeria, 'OWNER'),
    };
    await creator('juana');
    await creator('tito', { rubro: 'moda', provincia: 'Córdoba', red: 'TIKTOK' });
    await creator('borrador', { estado: 'BORRADOR' });
    await creator('oculta', { estado: 'OCULTO' });
    await creator('privada', { visibilidad: 'PRIVADO' });
    await creator('pausada', { capacidad: 'PAUSADA' });
    const bloquea = await creator('bloquea');
    await blockStoreAsCreator(prisma, bloquea, cafe);
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const users = Object.values(creators);
    const mine = { where: { userId: { in: users } } };
    await prisma.creatorBookmark.deleteMany({ where: { businessId: { in: businesses } } });
    await deleteBlockingCreators(prisma, users);
    await prisma.creatorRubro.deleteMany(mine);
    await prisma.creatorSocialLink.deleteMany(mine);
    await prisma.creatorService.deleteMany(mine);
    await prisma.creatorProfile.deleteMany(mine);
    await prisma.userCapability.deleteMany(mine);
    await prisma.networkProfile.deleteMany(mine);
    await prisma.membership.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.user.deleteMany({
      where: { id: { in: [...users, ...staff.map((s) => s.userId)] } },
    });
    await prisma.usuario.deleteMany({ where: { id: { in: staff.map((s) => s.legacyId) } } });
    await prisma.rolNegocioPermiso.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.rolNegocio.deleteMany({ where: { businessId: { in: businesses } } });
    await prisma.empresa.deleteMany({ where: { id: { in: businesses } } });
    await prisma.$disconnect();
  });

  it('BR-CRE-010 / D-CRE-07: only published, public, active creators that did not block the business', async () => {
    const res = await list(auth.owner, `?q=${suffix}`).expect(200);
    expect(aliasesIn(res.body)).toEqual(['juana', 'tito']);
    expect(res.body).toMatchObject({ total: 2, pagina: 1, porPagina: 20 });
    // The pizzeria was not blocked: it finds «bloquea» too.
    const pizza = await list(auth.pizza, `?q=${suffix}`).expect(200);
    expect(aliasesIn(pizza.body)).toEqual(['bloquea', 'juana', 'tito']);
  });

  it('filters by rubro, zone and network; shows the price range; no ids or private data', async () => {
    expect(aliasesIn((await list(auth.owner, `?q=${suffix}&rubro=moda`).expect(200)).body)).toEqual(
      ['tito'],
    );
    expect(
      aliasesIn((await list(auth.owner, `?q=${suffix}&provincia=santa%20fe`).expect(200)).body),
    ).toEqual(['juana']);
    expect(aliasesIn((await list(auth.owner, `?q=${suffix}&red=tiktok`).expect(200)).body)).toEqual(
      ['tito'],
    );
    const juana = (await list(auth.owner, `?q=juana_${suffix}`).expect(200)).body.creadores[0];
    expect(juana).toMatchObject({
      titular: 'Titular juana',
      precios: { desde: '10000.00', hasta: '30000.00' },
      favorito: false,
    });
    expect(JSON.stringify(juana)).not.toMatch(/userId|1990|@example|creadorUserId/);
    expect(JSON.stringify(juana)).not.toContain(creators.juana);
  });

  it('the showcase by alias: 404 alike for blocked, hidden or missing', async () => {
    const ok = await request(BASE)
      .get(`/red/creadores/juana_${suffix}`)
      .set('Authorization', auth.vendedor)
      .expect(200);
    expect(ok.body.creador.titular).toBe('Titular juana');
    expect(JSON.stringify(ok.body)).not.toContain(creators.juana);
    for (const key of ['bloquea', 'oculta', 'privada', 'pausada', 'no-existe']) {
      await request(BASE)
        .get(`/red/creadores/${key}_${suffix}`)
        .set('Authorization', auth.owner)
        .expect(404);
    }
  });

  it('BR-CRE-012: favorites belong to the business; another business never sees them', async () => {
    const fav = (who: string, key: string) =>
      request(BASE).post(`/red/creadores/${key}_${suffix}/favorito`).set('Authorization', who);
    await fav(auth.owner, 'juana').expect(200);
    await fav(auth.owner, 'juana').expect(200);
    await fav(auth.owner, 'bloquea').expect(404);
    const mine = await list(auth.owner, `?q=${suffix}&favoritos=1`).expect(200);
    expect(aliasesIn(mine.body)).toEqual(['juana']);
    expect(mine.body.creadores[0].favorito).toBe(true);
    const theirs = await list(auth.pizza, `?q=${suffix}&favoritos=1`).expect(200);
    expect(theirs.body.total).toBe(0);
    expect(await prisma.creatorBookmark.count({ where: { creadorUserId: creators.juana } })).toBe(
      1,
    );
    await request(BASE)
      .delete(`/red/creadores/juana_${suffix}/favorito`)
      .set('Authorization', auth.owner)
      .expect(200);
    expect((await list(auth.owner, `?q=${suffix}&favoritos=1`).expect(200)).body.total).toBe(0);
  });

  it('CREATORS_VIEW for the seller; CREATORS_MANAGE only Owner/Admin; stock sees nothing (enforce)', async () => {
    await list(auth.vendedor, `?q=${suffix}`).expect(200);
    if (!enforce) return;
    await list(auth.stock, `?q=${suffix}`).expect(403);
    await request(BASE)
      .post(`/red/creadores/juana_${suffix}/favorito`)
      .set('Authorization', auth.vendedor)
      .expect(403);
  });
});
