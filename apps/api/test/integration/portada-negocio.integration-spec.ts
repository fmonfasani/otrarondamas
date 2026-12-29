import type { ChildProcess } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * The cover (Owner, 2026-12-29): the wide picture on top of the panel's Inicio. The Owner puts it
 * and takes it off in Tu marca; the whole team sees it; another business and the public store
 * never get it. A new one replaces the old file and leaves the logo alone.
 */
describe('Portada del negocio', () => {
  const PORT = '3499';
  const BASE = `http://127.0.0.1:${PORT}`;
  const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70]);
  const storage = mkdtempSync(path.join(tmpdir(), 'portada-'));
  const suffix = Date.now();
  let prisma: PrismaService;
  let server: ChildProcess;
  const businesses: string[] = [];
  const auth: Record<string, string> = {};

  async function business(tag: string) {
    const { id } = await prisma.empresa.create({
      data: { nombre: `Portada ${tag}`, slug: `portada-${tag}-${suffix}`, configuracion: {} },
    });
    businesses.push(id);
    return id;
  }

  async function staff(businessId: string, key: string, rol: 'OWNER' | 'VENDEDOR') {
    const email = `portada-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId, nombre: key, email, activo: true, rol },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role: rol, status: 'ACTIVE' },
    });
    auth[key] =
      `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId, permisos: [] })}`;
  }

  const upload = (who: string, picture: Buffer, where = 'portada') =>
    request(BASE)
      .post(`/negocio/marca/${where}`)
      .set('Authorization', auth[who])
      .attach('archivo', picture, 'foto.jpg');
  const get = (who: string, where: string) =>
    request(BASE).get(`/negocio/marca${where}`).set('Authorization', auth[who]);
  const files = () => readdirSync(path.join(storage, 'marca', businesses[0]));

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const own = await business('a');
    await staff(own, 'owner', 'OWNER');
    await staff(own, 'seller', 'VENDEDOR');
    await staff(await business('b'), 'stranger', 'OWNER');
    server = spawnApi({ PORT, CATALOG_STORAGE_DIR: storage });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const where = { businessId: { in: businesses } };
    const usuarioIds = (await prisma.usuario.findMany({ where, select: { id: true } })).map(
      (u) => u.id,
    );
    await prisma.auditLog.deleteMany({ where });
    await prisma.membership.deleteMany({ where });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where });
    await prisma.empresa.deleteMany({ where: { id: { in: businesses } } });
    await prisma.$disconnect();
    rmSync(storage, { recursive: true, force: true });
  });

  it('only the Owner puts it, and only a real picture', async () => {
    await upload('seller', JPG).expect(403);
    await upload('owner', Buffer.from('<svg/>')).expect(400);
    await get('owner', '/portada').expect(404);
  });

  it('the team sees it; another business and the store do not', async () => {
    const saved = await upload('owner', JPG).expect(201);
    expect(saved.body.portada).toEqual({ version: expect.any(String) });
    expect((await get('seller', '').expect(200)).body.portada).toEqual(saved.body.portada);
    await get('seller', '/portada').expect(200).expect('Content-Type', 'image/jpeg');
    await get('stranger', '/portada').expect(404);
    const store = await request(BASE).get(`/portada-a-${suffix}/tienda`).expect(200);
    expect(JSON.stringify(store.body)).not.toContain(saved.body.portada.version);
  });

  it('changing the logo or the colors keeps it, and a new one replaces the file', async () => {
    const before = (await get('owner', '').expect(200)).body.portada;
    await upload('owner', JPG, 'logo').expect(201);
    const colors = await request(BASE)
      .patch('/negocio/marca')
      .set('Authorization', auth.owner)
      .send({ paleta: 'azul' })
      .expect(200);
    expect(colors.body.portada).toEqual(before);
    const next = await upload('owner', JPG).expect(201);
    expect(next.body.portada).not.toEqual(before);
    expect(next.body.logo.tipo).toBe('IMAGEN');
    expect(files()).toHaveLength(2);
  });

  it('is taken off by the Owner, without touching the logo', async () => {
    await request(BASE)
      .delete('/negocio/marca/portada')
      .set('Authorization', auth.seller)
      .expect(403);
    const res = await request(BASE)
      .delete('/negocio/marca/portada')
      .set('Authorization', auth.owner)
      .expect(200);
    expect(res.body.portada).toBeNull();
    expect(res.body.logo.tipo).toBe('IMAGEN');
    expect(files()).toHaveLength(1);
    await get('owner', '/portada').expect(404);
    const kept = await prisma.auditLog.count({
      where: { businessId: businesses[0], accion: 'NEGOCIO_PORTADA' },
    });
    expect(kept).toBe(3);
  });
});
