import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 5 — planning views read the stored data: the Gantt has the
 * project with its milestone, the calendar the month's commitments, the timeline the history, and
 * the workload counts open work per person. Platform admin only.
 */
describe('P37 — Gestión de Desarrollo (planificación)', () => {
  const PORT = '3480';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  const suffix = Date.now();
  const persona = `Responsable P37 ${suffix}`;
  const companies: string[] = [];
  const auth: Record<string, string> = {};
  const made = { proyectos: [] as string[], tickets: [] as string[] };

  async function person(tag: string) {
    const e = await prisma.empresa.create({
      data: { nombre: `P37 ${tag} ${suffix}`, slug: `p37-${tag}-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    companies.push(e.id);
    const email = `p37-${tag}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: e.id, nombre: `Nombre ${tag}`, email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: `Nombre ${tag}`, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: e.id, role: 'OWNER', status: 'ACTIVE' },
    });
    auth[tag] =
      `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: tag, businessId: e.id, permisos: [] })}`;
    return email;
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const platformEmail = await person('wapsell');
    await person('owner');
    server = spawnApi({ PORT, PLATFORM_ADMIN_EMAILS: platformEmail });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await prisma.devTicket.deleteMany({ where: { id: { in: made.tickets } } });
    await prisma.devProyecto.deleteMany({ where: { id: { in: made.proyectos } } });
    const users = await prisma.usuario.findMany({
      where: { businessId: { in: companies } },
      select: { id: true },
    });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: users.map((u) => u.id) } } });
    await prisma.usuario.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.empresa.deleteMany({ where: { id: { in: companies } } });
    await prisma.$disconnect();
  });

  const D = '/platform-admin/desarrollo';
  const as = (who: string) => ({
    get: (path: string) => request(BASE).get(`${D}${path}`).set('Authorization', auth[who]),
    post: (path: string, body: object = {}) =>
      request(BASE).post(`${D}${path}`).set('Authorization', auth[who]).send(body),
    patch: (path: string, body: object) =>
      request(BASE).patch(`${D}${path}`).set('Authorization', auth[who]).send(body),
  });
  const w = as('wapsell');
  const P = '/planificacion';

  it('an Owner reaches none of it', async () => {
    for (const path of ['/gantt', '/calendario?mes=2027-01', '/timeline', '/carga'])
      await as('owner').get(`${P}${path}`).expect(403);
  });

  it('every view reads the same stored project, milestone and ticket', async () => {
    const pry = await w
      .post('/proyectos', {
        nombre: `Gantt P37 ${suffix}`,
        tipo: 'HORIZONTAL',
        responsable: persona,
      })
      .expect(201);
    made.proyectos.push(pry.body.id);
    await w
      .patch(`/proyectos/${pry.body.id}`, {
        inicio: '2027-01-04T12:00:00-03:00',
        fechaObjetivo: '2027-01-29T12:00:00-03:00',
      })
      .expect(200);
    await w
      .post(`/proyectos/${pry.body.id}/hitos`, {
        nombre: 'Diseño P37',
        fechaPrevista: '2027-01-15T12:00:00-03:00',
      })
      .expect(201);
    const t = await w
      .post('/tickets', {
        titulo: `Ticket P37 ${suffix}`,
        naturaleza: 'EVOLUTIVO',
        alcance: 'HORIZONTAL',
        responsable: persona,
      })
      .expect(201);
    made.tickets.push(t.body.id);
    await w
      .patch(`/tickets/${t.body.id}`, { fechaObjetivo: '2027-01-20T12:00:00-03:00' })
      .expect(200);

    const gantt = await w.get(`${P}/gantt`).expect(200);
    const row = gantt.body.proyectos.find((p: { id: string }) => p.id === pry.body.id);
    expect(row).toMatchObject({ codigo: expect.stringMatching(/^PRY-\d{3}$/) });
    expect(row.inicio).toBeTruthy();
    expect(row.fin).toBeTruthy();
    expect(row.hitos.map((h: { nombre: string }) => h.nombre)).toEqual(['Diseño P37']);

    const cal = await w.get(`${P}/calendario?mes=2027-01`).expect(200);
    const tipos = cal.body.items
      .filter((i: { ref: { id: string } }) => [pry.body.id, t.body.id].includes(i.ref.id))
      .map((i: { tipo: string }) => i.tipo);
    expect([...tipos].sort((a: string, b: string) => a.localeCompare(b))).toEqual([
      'HITO',
      'PROYECTO_OBJETIVO',
      'TICKET_OBJETIVO',
    ]);
    const fechas = cal.body.items.map((i: { fecha: string }) => i.fecha);
    expect([...fechas].sort((a: string, b: string) => a.localeCompare(b))).toEqual(fechas); // ordered by date
    await w.get(`${P}/calendario?mes=2027-13`).expect(400);
    await w.get(`${P}/calendario?mes=enero`).expect(400);

    const timeline = await w.get(`${P}/timeline?entidad=Proyecto`).expect(200);
    expect(timeline.body.some((e: { entidadId: string }) => e.entidadId === pry.body.id)).toBe(
      true,
    );
    expect(timeline.body.every((e: { entidad: string }) => e.entidad === 'Proyecto')).toBe(true);
    await w.get(`${P}/timeline?entidad=Nada`).expect(400);

    const carga = await w.get(`${P}/carga`).expect(200);
    expect(
      carga.body.find((c: { responsable: string }) => c.responsable === persona),
    ).toMatchObject({ tickets: 1, proyectos: 1 });
  });
});
