import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * OR-B4-060 C3 (Owner 2026-12-03) — «Pedidos a Wapsell». Only the Owner asks and sees their own
 * Business's requests; only Wapsell (PLATFORM_ADMIN_EMAILS) sees them all and answers; closing
 * needs an answer and is final; every step is in the Business's audit log.
 */
describe('P30 — pedidos a Wapsell', () => {
  const PORT = '3473';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  const suffix = Date.now();
  const companies: string[] = [];
  const auth: Record<string, string> = {};
  let platformEmail = '';

  async function business(tag: string) {
    const e = await prisma.empresa.create({
      data: { nombre: `P30 ${tag} ${suffix}`, slug: `p30-${tag}-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    companies.push(e.id);
    return e.id;
  }

  async function person(companyId: string, role: 'OWNER' | 'ADMIN' | 'VENDEDOR', key: string) {
    const email = `p30-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: companyId, nombre: `Nombre ${key}`, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: `Nombre ${key}`, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: companyId, role, status: 'ACTIVE' },
    });
    auth[key] =
      `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId: companyId, permisos: [] })}`;
    return email;
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const hq = await business('hq');
    const a = await business('a');
    const b = await business('b');
    platformEmail = await person(hq, 'OWNER', 'wapsell');
    await person(a, 'OWNER', 'ownerA');
    await person(a, 'ADMIN', 'adminA');
    await person(b, 'OWNER', 'ownerB');
    server = spawnApi({ PORT, PLATFORM_ADMIN_EMAILS: platformEmail });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const users = await prisma.usuario.findMany({
      where: { businessId: { in: companies } },
      select: { id: true },
    });
    await prisma.pedidoWapsell.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: users.map((u) => u.id) } } });
    await prisma.usuario.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.empresa.deleteMany({ where: { id: { in: companies } } });
    await prisma.$disconnect();
  });

  const ask = (who: string, body: object) =>
    request(BASE).post('/pedidos-wapsell').set('Authorization', auth[who]).send(body);
  const pedido = {
    tipo: 'ROL_NUEVO',
    asunto: 'Rol de cajero de fin de semana',
    detalle: 'Necesitamos un cajero que solo venda y cierre caja los sábados.',
  };
  let pedidoId = '';

  it('only the Owner asks; the request starts open and is audited', async () => {
    await ask('adminA', pedido).expect(403);
    await ask('ownerA', { ...pedido, tipo: 'CUALQUIERA' }).expect(400);
    const res = await ask('ownerA', pedido).expect(201);
    expect(res.body).toMatchObject({ estado: 'ABIERTO', tipo: 'ROL_NUEVO' });
    pedidoId = res.body.id;
    expect(
      await prisma.auditLog.count({
        where: { accion: 'PEDIDO_WAPSELL_CREADO', entidadId: pedidoId },
      }),
    ).toBe(1);
  });

  it("an Owner sees only their own Business's requests", async () => {
    const mine = await request(BASE)
      .get('/pedidos-wapsell')
      .set('Authorization', auth.ownerA)
      .expect(200);
    expect(mine.body.map((p: { id: string }) => p.id)).toEqual([pedidoId]);
    const other = await request(BASE)
      .get('/pedidos-wapsell')
      .set('Authorization', auth.ownerB)
      .expect(200);
    expect(other.body).toEqual([]);
  });

  it('only Wapsell sees them all and answers them', async () => {
    await request(BASE)
      .get('/platform-admin/pedidos')
      .set('Authorization', auth.ownerA)
      .expect(403);
    await request(BASE)
      .patch(`/platform-admin/pedidos/${pedidoId}`)
      .set('Authorization', auth.ownerA)
      .send({ estado: 'RESUELTO', respuesta: 'listo' })
      .expect(403);
    const all = await request(BASE)
      .get('/platform-admin/pedidos?estado=ABIERTO')
      .set('Authorization', auth.wapsell)
      .expect(200);
    expect(all.body.find((p: { id: string }) => p.id === pedidoId)).toMatchObject({
      negocio: { slug: `p30-a-${suffix}` },
    });
  });

  it('closing needs an answer, the Owner sees it, and a closed request is final', async () => {
    const answer = (body: object) =>
      request(BASE)
        .patch(`/platform-admin/pedidos/${pedidoId}`)
        .set('Authorization', auth.wapsell)
        .send(body);
    await answer({ estado: 'EN_CURSO' }).expect(200);
    await answer({ estado: 'RESUELTO' }).expect(400);
    const done = await answer({
      estado: 'RESUELTO',
      respuesta: 'Creamos el rol «Cajero sábado».',
    }).expect(200);
    expect(done.body).toMatchObject({ estado: 'RESUELTO', atendidoPor: 'wapsell' });
    expect(done.body.cerradoAt).toBeTruthy();
    await answer({ estado: 'EN_CURSO' }).expect(409);

    const mine = await request(BASE)
      .get('/pedidos-wapsell')
      .set('Authorization', auth.ownerA)
      .expect(200);
    expect(mine.body[0]).toMatchObject({
      estado: 'RESUELTO',
      respuesta: 'Creamos el rol «Cajero sábado».',
    });
    expect(
      await prisma.auditLog.count({
        where: { accion: 'PLATFORM_PEDIDO_ATENDIDO', entidadId: pedidoId },
      }),
    ).toBe(2);
  });
});
