import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/**
 * Entregas (panel) — GET /pedidos/entregas lists the Business's home deliveries, newest first:
 * courier, address, departure and arrival. Only deliveries (not pick-ups), only this Business,
 * and never the code the customer tells the courier.
 */
describe('P28 — entregas del negocio', () => {
  const PORT = '3455';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  const companies: string[] = [];
  const people: Array<{ usuarioId: string; userId: string }> = [];

  async function business(tag: string) {
    const empresa = await prisma.empresa.create({
      data: { nombre: `P28 ${tag} ${suffix}`, slug: `p28-${tag}-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    companies.push(empresa.id);
    return empresa.id;
  }

  async function member(empresaId: string, rol: 'OWNER' | 'REPARTIDOR', nombre: string) {
    const email = `p28-${rol.toLowerCase()}-${people.length}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: empresaId, nombre, email, activo: true, rol },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: empresaId, role: rol, status: 'ACTIVE' },
    });
    await seedUsuarioPermissions(prisma, [usuario.id], ['pedidos.gestionar']);
    people.push({ usuarioId: usuario.id, userId: user.id });
    const token = signStaffToken({
      sub: usuario.id,
      email,
      nombre,
      businessId: empresaId,
      permisos: ['pedidos.gestionar'],
    });
    return { usuarioId: usuario.id, auth: `Bearer ${token}` };
  }

  async function order(
    empresaId: string,
    data: {
      tipoEntrega: 'ENVIO' | 'RETIRO';
      estado?: 'LISTO' | 'EN_CAMINO' | 'ENTREGADO';
      repartidorId?: string;
      direccion?: string;
      salioAt?: Date;
      entregadoAt?: Date;
    },
  ) {
    const cliente = await prisma.cliente.create({
      data: {
        businessId: empresaId,
        nombre: 'Ana Pérez',
        email: `p28-ana-${Math.random()}@example.test`,
      },
      select: { id: true },
    });
    return prisma.pedido.create({
      data: {
        businessId: empresaId,
        clienteId: cliente.id,
        canalOrigen: 'web',
        total: 1000,
        costoEnvio: 300,
        estado: data.estado ?? 'LISTO',
        tipoEntrega: data.tipoEntrega,
        direccionEntrega: data.direccion ?? null,
        kmEntrega: 2.1,
        repartidorId: data.repartidorId ?? null,
        codigoEntrega: '4821',
        salioAt: data.salioAt ?? null,
        entregadoAt: data.entregadoAt ?? null,
      },
      select: { id: true },
    });
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { id: { in: people.map((p) => p.userId) } } });
    await prisma.usuarioPermiso.deleteMany({
      where: { usuarioId: { in: people.map((p) => p.usuarioId) } },
    });
    await prisma.posicionRepartidor.deleteMany({ where: { businessId: { in: companies } } });
    // Orders point at their courier: they go before the team.
    await prisma.pedido.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.usuario.deleteMany({ where: { id: { in: people.map((p) => p.usuarioId) } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('lists only home deliveries of the Business, with courier and times, never the code', async () => {
    const shop = await business('tienda');
    const owner = await member(shop, 'OWNER', 'Valeria Gómez');
    const courier = await member(shop, 'REPARTIDOR', 'Pedro Ruiz');
    const left = new Date(Date.now() - 30 * 60 * 1000);
    const arrived = new Date(Date.now() - 5 * 60 * 1000);
    const onTheWay = await order(shop, {
      tipoEntrega: 'ENVIO',
      estado: 'EN_CAMINO',
      repartidorId: courier.usuarioId,
      direccion: 'Av. Libertador 1234, CABA',
      salioAt: left,
    });
    const delivered = await order(shop, {
      tipoEntrega: 'ENVIO',
      estado: 'ENTREGADO',
      repartidorId: courier.usuarioId,
      direccion: 'Juramento 1456, CABA',
      salioAt: left,
      entregadoAt: arrived,
    });
    const pickUp = await order(shop, { tipoEntrega: 'RETIRO' });

    const res = await request(BASE)
      .get('/pedidos/entregas')
      .set('Authorization', owner.auth)
      .expect(200);
    const ids = res.body.map((row: { id: string }) => row.id);
    expect(ids).toEqual(expect.arrayContaining([onTheWay.id, delivered.id]));
    expect(ids).not.toContain(pickUp.id);
    // Newest first.
    expect(ids.indexOf(delivered.id)).toBeLessThan(ids.indexOf(onTheWay.id));

    const row = res.body.find((r: { id: string }) => r.id === delivered.id);
    expect(row).toMatchObject({
      estado: 'ENTREGADO',
      direccion: 'Juramento 1456, CABA',
      cliente: 'Ana Pérez',
      repartidor: 'Pedro Ruiz',
      repartidorId: courier.usuarioId,
      salioAt: left.toISOString(),
      entregadoAt: arrived.toISOString(),
    });
    expect(row).not.toHaveProperty('codigoEntrega');
    expect(JSON.stringify(res.body)).not.toContain('4821');
  });

  it('never shows another Business’s deliveries', async () => {
    const mine = await business('propia');
    const theirs = await business('ajena');
    const owner = await member(mine, 'OWNER', 'Laura Díaz');
    const foreign = await order(theirs, { tipoEntrega: 'ENVIO', direccion: 'Otra calle 1' });
    const res = await request(BASE)
      .get('/pedidos/entregas')
      .set('Authorization', owner.auth)
      .expect(200);
    expect(res.body.map((row: { id: string }) => row.id)).not.toContain(foreign.id);
    expect(res.body).toEqual([]);
  });

  it('puts on the live map only what is on its way, with the last position and never the code', async () => {
    const shop = await business('mapa');
    const other = await business('mapa-ajeno');
    const owner = await member(shop, 'OWNER', 'Valeria Gómez');
    const courier = await member(shop, 'REPARTIDOR', 'Pedro Ruiz');
    const away = await order(shop, {
      tipoEntrega: 'ENVIO',
      estado: 'EN_CAMINO',
      repartidorId: courier.usuarioId,
      direccion: 'Av. Pellegrini 1234',
      salioAt: new Date(Date.now() - 10 * 60 * 1000),
    });
    await order(shop, { tipoEntrega: 'ENVIO', repartidorId: courier.usuarioId });
    await order(other, { tipoEntrega: 'ENVIO', estado: 'EN_CAMINO' });
    const last = new Date(Date.now() - 20 * 1000);
    await prisma.posicionRepartidor.createMany({
      data: [
        { lat: -32.95, lng: -60.65, createdAt: new Date(last.getTime() - 60 * 1000) },
        { lat: -32.96, lng: -60.66, createdAt: last },
      ].map((at) => ({
        ...at,
        businessId: shop,
        pedidoId: away.id,
        usuarioId: courier.usuarioId,
      })),
    });

    const res = await request(BASE)
      .get('/pedidos/entregas/en-camino')
      .set('Authorization', owner.auth)
      .expect(200);
    expect(res.body.local).toBeNull();
    expect(res.body.entregas).toHaveLength(1);
    expect(res.body.entregas[0]).toMatchObject({
      id: away.id,
      repartidor: 'Pedro Ruiz',
      direccion: 'Av. Pellegrini 1234',
      destino: null,
      posicion: { lat: -32.96, lng: -60.66, at: last.toISOString() },
    });
    expect(JSON.stringify(res.body)).not.toContain('4821');
  });

  it('asks for a session', async () => {
    await request(BASE).get('/pedidos/entregas').expect(401);
    await request(BASE).get('/pedidos/entregas/en-camino').expect(401);
  });
});
