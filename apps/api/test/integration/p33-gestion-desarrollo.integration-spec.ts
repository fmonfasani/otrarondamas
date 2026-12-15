import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 1 — tickets of Wapsell's evolution. Only the platform admin
 * reaches them; transitions follow one table with their requirements; every step is in the
 * append-only history; an Owner's request is its CLIENTE ticket, and moving the ticket moves the
 * request the Owner sees (and the old «Pedidos» endpoint moves the ticket).
 */
describe('P33 — Gestión de Desarrollo (tickets)', () => {
  const PORT = '3476';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  const suffix = Date.now();
  const companies: string[] = [];
  const auth: Record<string, string> = {};
  const internalIds: string[] = [];

  async function business(tag: string) {
    const e = await prisma.empresa.create({
      data: { nombre: `P33 ${tag} ${suffix}`, slug: `p33-${tag}-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    companies.push(e.id);
    return e.id;
  }

  async function person(companyId: string, key: string) {
    const email = `p33-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: companyId, nombre: `Nombre ${key}`, email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: `Nombre ${key}`, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: companyId, role: 'OWNER', status: 'ACTIVE' },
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
    const platformEmail = await person(hq, 'wapsell');
    await person(a, 'ownerA');
    server = spawnApi({ PORT, PLATFORM_ADMIN_EMAILS: platformEmail });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const users = await prisma.usuario.findMany({
      where: { businessId: { in: companies } },
      select: { id: true },
    });
    await prisma.devTicket.deleteMany({
      where: { OR: [{ id: { in: internalIds } }, { businessId: { in: companies } }] },
    });
    await prisma.pedidoWapsell.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: users.map((u) => u.id) } } });
    await prisma.usuario.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.empresa.deleteMany({ where: { id: { in: companies } } });
    await prisma.$disconnect();
  });

  const api = (who: string) => ({
    get: (path: string) => request(BASE).get(path).set('Authorization', auth[who]),
    post: (path: string, body: object) =>
      request(BASE).post(path).set('Authorization', auth[who]).send(body),
    patch: (path: string, body: object) =>
      request(BASE).patch(path).set('Authorization', auth[who]).send(body),
  });
  const T = '/platform-admin/desarrollo/tickets';
  const move = (id: string, body: object) => api('wapsell').post(`${T}/${id}/estado`, body);

  it('an Owner never reaches the platform tickets', async () => {
    await api('ownerA').get(T).expect(403);
    await api('ownerA')
      .post(T, { titulo: 'Intento del Owner', naturaleza: 'EVOLUTIVO', alcance: 'HORIZONTAL' })
      .expect(403);
    await api('ownerA').get('/platform-admin/desarrollo/resumen').expect(403);
  });

  it('an internal ticket follows the transition table and its requirements', async () => {
    await api('wapsell')
      .post(T, { titulo: 'x', naturaleza: 'EVOLUTIVO', alcance: 'HORIZONTAL' })
      .expect(400);
    const created = await api('wapsell')
      .post(T, {
        titulo: `Ticket interno ${suffix}`,
        naturaleza: 'CORRECTIVO',
        alcance: 'TRANSVERSAL',
        prioridad: 'P2-ALTA',
      })
      .expect(201);
    const id = created.body.id as string;
    internalIds.push(id);
    expect(created.body).toMatchObject({ origen: 'INTERNO', estado: 'NUEVO', businessId: null });

    await move(id, { estado: 'RESUELTO', resolucion: 'saltando' }).expect(409);
    await move(id, { estado: 'PRIORIZADO' }).expect(201);
    await move(id, { estado: 'EN_PROGRESO' }).expect(201);
    await move(id, { estado: 'BLOQUEADO' }).expect(400);
    await move(id, { estado: 'BLOQUEADO', motivo: 'Espera de decisión' }).expect(201);
    await move(id, { estado: 'EN_PROGRESO' }).expect(201);
    await move(id, { estado: 'RESUELTO' }).expect(400);
    await move(id, { estado: 'RESUELTO', resolucion: 'Corregido en #999' }).expect(201);
    await move(id, { estado: 'CERRADO' }).expect(400);
    const resolved = await api('wapsell').get(`${T}/${id}`).expect(200);
    expect(resolved.body.siguientes).toEqual(['CERRADO']);
    await api('wapsell')
      .patch(`${T}/${id}`, { criteriosAceptacion: 'Test verde en CI' })
      .expect(200);
    await move(id, { estado: 'CERRADO' }).expect(201);
    await api('wapsell').patch(`${T}/${id}`, { proximaAccion: 'nada' }).expect(409);

    const canvas = await api('wapsell').get(`${T}/${id}`).expect(200);
    expect(canvas.body.siguientes).toEqual([]);
    const acciones = (canvas.body.historial as Array<{ accion: string }>).map((e) => e.accion);
    expect(acciones.filter((a) => a === 'CAMBIO_ESTADO')).toHaveLength(6);
    expect(acciones).toContain('CREADO');
  });

  it('the Canvas edits, comments and activities are recorded', async () => {
    const created = await api('wapsell')
      .post(T, { titulo: `Canvas ${suffix}`, naturaleza: 'EVOLUTIVO', alcance: 'HORIZONTAL' })
      .expect(201);
    const id = created.body.id as string;
    internalIds.push(id);
    await api('wapsell')
      .patch(`${T}/${id}`, { criteriosAceptacion: 'Se ve en el tablero', proximaAccion: 'Diseñar' })
      .expect(200);
    await api('wapsell').post(`${T}/${id}/comentarios`, { texto: 'Nota interna' }).expect(201);
    const act = await api('wapsell')
      .post(`${T}/${id}/actividades`, { titulo: 'Bocetar' })
      .expect(201);
    await api('wapsell')
      .patch(`/platform-admin/desarrollo/actividades/${act.body.id}`, { estado: 'HECHA' })
      .expect(200);
    const canvas = await api('wapsell').get(`${T}/${id}`).expect(200);
    expect(canvas.body).toMatchObject({
      criteriosAceptacion: 'Se ve en el tablero',
      proximaAccion: 'Diseñar',
    });
    expect(canvas.body.comentarios[0]).toMatchObject({ visibilidad: 'INTERNA' });
    expect(canvas.body.actividades[0]).toMatchObject({ estado: 'HECHA' });
    const acciones = (canvas.body.historial as Array<{ accion: string }>).map((e) => e.accion);
    expect(acciones).toEqual(
      expect.arrayContaining(['EDITADO', 'COMENTARIO', 'ACTIVIDAD_CREADA', 'ACTIVIDAD_ESTADO']),
    );
  });

  it("an Owner's request is its CLIENTE ticket, and moving it moves what the Owner sees", async () => {
    const pedido = await api('ownerA')
      .post('/pedidos-wapsell', {
        tipo: 'ROL_NUEVO',
        asunto: `Rol de depósito ${suffix}`,
        detalle: 'Necesitamos alguien que solo cargue mercadería.',
      })
      .expect(201);
    const list = await api('wapsell').get(`${T}?origen=CLIENTE`).expect(200);
    const ticket = list.body.find(
      (t: { pedidoWapsellId: string }) => t.pedidoWapsellId === pedido.body.id,
    );
    expect(ticket).toMatchObject({
      origen: 'CLIENTE',
      estado: 'NUEVO',
      negocio: { slug: `p33-a-${suffix}` },
    });

    await move(ticket.id, { estado: 'PRIORIZADO' }).expect(201);
    await move(ticket.id, { estado: 'EN_PROGRESO' }).expect(201);
    let mine = await api('ownerA').get('/pedidos-wapsell').expect(200);
    expect(mine.body[0]).toMatchObject({ id: pedido.body.id, estado: 'EN_CURSO' });

    await move(ticket.id, { estado: 'RESUELTO', resolucion: 'Rol creado' }).expect(400);
    await move(ticket.id, {
      estado: 'RESUELTO',
      resolucion: 'Rol creado',
      respuestaCliente: 'Listo: ya tenés el rol «Depósito».',
    }).expect(201);
    mine = await api('ownerA').get('/pedidos-wapsell').expect(200);
    expect(mine.body[0]).toMatchObject({
      estado: 'RESUELTO',
      respuesta: 'Listo: ya tenés el rol «Depósito».',
    });
    expect(
      await prisma.auditLog.count({
        where: { accion: 'PLATFORM_PEDIDO_ATENDIDO', entidadId: pedido.body.id },
      }),
    ).toBe(2);
    // The internal resolution never reaches the Owner: only the answer does.
    expect(Object.keys(mine.body[0])).not.toContain('resolucion');
  });

  it('answering from the old «Pedidos» endpoint moves the ticket too', async () => {
    const pedido = await api('ownerA')
      .post('/pedidos-wapsell', {
        tipo: 'OTRO',
        asunto: `Consulta ${suffix}`,
        detalle: 'Queremos saber cómo exportar las ventas.',
      })
      .expect(201);
    await api('wapsell').get(T).expect(200); // the list links the new request
    await api('wapsell')
      .patch(`/platform-admin/pedidos/${pedido.body.id}`, {
        estado: 'RECHAZADO',
        respuesta: 'Eso ya está en Reportes.',
      })
      .expect(200);
    const ticket = await prisma.devTicket.findUnique({
      where: { pedidoWapsellId: pedido.body.id },
    });
    expect(ticket).toMatchObject({ estado: 'RECHAZADO' });
  });

  it('the summary counts what is stored', async () => {
    const res = await api('wapsell').get('/platform-admin/desarrollo/resumen').expect(200);
    expect(res.body.porOrigen.CLIENTE).toBeGreaterThanOrEqual(2);
    expect(res.body.porOrigen.INTERNO).toBeGreaterThanOrEqual(2);
  });

  it('the history cannot be edited nor deleted', async () => {
    const event = await prisma.devEvento.findFirstOrThrow({ where: { entidadId: internalIds[0] } });
    await expect(
      prisma.devEvento.update({ where: { id: event.id }, data: { accion: 'OTRA' } }),
    ).rejects.toThrow();
    await expect(prisma.devEvento.delete({ where: { id: event.id } })).rejects.toThrow();
  });
});
