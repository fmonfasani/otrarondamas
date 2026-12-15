import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 3 — decisions (approval needs content, replacement names its
 * successor), risks and blockers (criticality = probability × impact), dependencies (never on
 * itself, no duplicates), what touches one element, and the dashboard counted from stored rows.
 */
describe('P35 — Gestión de Desarrollo (decisiones, riesgos, dependencias, tablero)', () => {
  const PORT = '3478';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  const suffix = Date.now();
  const companies: string[] = [];
  const auth: Record<string, string> = {};
  const made = {
    proyectos: [] as string[],
    tickets: [] as string[],
    decisiones: [] as string[],
    riesgos: [] as string[],
    deps: [] as string[],
  };

  async function person(tag: string) {
    const e = await prisma.empresa.create({
      data: { nombre: `P35 ${tag} ${suffix}`, slug: `p35-${tag}-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    companies.push(e.id);
    const email = `p35-${tag}-${suffix}@example.test`;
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
    await prisma.devDependencia.deleteMany({ where: { id: { in: made.deps } } });
    await prisma.devRiesgo.deleteMany({ where: { id: { in: made.riesgos } } });
    await prisma.devDecision.deleteMany({ where: { id: { in: made.decisiones } } });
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
  let proyecto = '';
  let ticket = '';

  beforeAll(async () => {
    const p = await w
      .post('/proyectos', { nombre: `Proyecto P35 ${suffix}`, tipo: 'TRANSVERSAL' })
      .expect(201);
    proyecto = p.body.id;
    made.proyectos.push(proyecto);
    const t = await w
      .post('/tickets', {
        titulo: `Ticket P35 ${suffix}`,
        naturaleza: 'CORRECTIVO',
        alcance: 'TRANSVERSAL',
      })
      .expect(201);
    ticket = t.body.id;
    made.tickets.push(ticket);
  });

  it('an Owner reaches none of it', async () => {
    for (const path of [
      '/tablero',
      '/decisiones',
      '/riesgos',
      '/dependencias',
      `/seguimiento?tipo=PROYECTO&id=${proyecto}`,
    ]) {
      await as('owner').get(path).expect(403);
    }
  });

  it('a decision is approved only with its content, and replaced only by another one', async () => {
    await w
      .post('/decisiones', {
        titulo: 'Decisión fantasma',
        afecta: [{ tipoEntidad: 'PROYECTO', entidadId: '00000000-0000-4000-8000-000000000000' }],
      })
      .expect(400);
    const a = await w
      .post('/decisiones', {
        titulo: `D1 tablas del motor ${suffix}`,
        afecta: [
          { tipoEntidad: 'PROYECTO', entidadId: proyecto },
          { tipoEntidad: 'PROYECTO', entidadId: proyecto },
        ],
      })
      .expect(201);
    made.decisiones.push(a.body.id);
    await w.post(`/decisiones/${a.body.id}/estado`, { estado: 'APROBADA' }).expect(400);
    await w
      .patch(`/decisiones/${a.body.id}`, {
        decision: 'Tablas nuevas, solo aditivas',
        justificacion: 'El motor las necesita',
      })
      .expect(200);
    const approved = await w
      .post(`/decisiones/${a.body.id}/estado`, { estado: 'APROBADA' })
      .expect(201);
    expect(approved.body.fechaDecision).toBeTruthy();
    await w.patch(`/decisiones/${a.body.id}`, { titulo: 'Cambio tarde' }).expect(409);

    const b = await w.post('/decisiones', { titulo: `D1 bis ${suffix}` }).expect(201);
    made.decisiones.push(b.body.id);
    await w.post(`/decisiones/${a.body.id}/estado`, { estado: 'REEMPLAZADA' }).expect(400);
    await w
      .post(`/decisiones/${a.body.id}/estado`, {
        estado: 'REEMPLAZADA',
        reemplazadaPorId: b.body.id,
      })
      .expect(201);

    const list = await w.get('/decisiones').expect(200);
    const mine = list.body.find((d: { id: string }) => d.id === a.body.id);
    expect(mine).toMatchObject({ estado: 'REEMPLAZADA', reemplazadaPorId: b.body.id });
    expect(mine.afecta).toHaveLength(1); // the duplicate reference was merged
    expect(mine.afecta[0].elemento).toMatch(/^PRY-\d{3} · Proyecto P35/);
  });

  it('a risk measures its criticality and closes for good', async () => {
    await w
      .post('/riesgos', {
        tipo: 'RIESGO',
        tipoEntidad: 'TICKET',
        entidadId: '00000000-0000-4000-8000-000000000000',
        descripcion: 'No existe',
        probabilidad: 'ALTO',
        impacto: 'ALTO',
      })
      .expect(400);
    const r = await w
      .post('/riesgos', {
        tipo: 'BLOQUEO',
        tipoEntidad: 'PROYECTO',
        entidadId: proyecto,
        descripcion: 'Espera decisión D1',
        probabilidad: 'ALTO',
        impacto: 'MEDIO',
      })
      .expect(201);
    made.riesgos.push(r.body.id);
    expect(r.body).toMatchObject({ criticidad: 6, estado: 'ABIERTO' });
    const up = await w
      .patch(`/riesgos/${r.body.id}`, { impacto: 'ALTO', estado: 'MITIGANDO' })
      .expect(200);
    expect(up.body).toMatchObject({ criticidad: 9, estado: 'MITIGANDO' });
    const open = await w.get('/riesgos?estado=ABIERTOS').expect(200);
    expect(open.body.map((x: { id: string }) => x.id)).toContain(r.body.id);
    await w.patch(`/riesgos/${r.body.id}`, { estado: 'CERRADO' }).expect(200);
    await w.patch(`/riesgos/${r.body.id}`, { estado: 'ABIERTO' }).expect(409);
  });

  it('a dependency never points to itself and is not repeated', async () => {
    await w
      .post('/dependencias', {
        tipoOrigen: 'TICKET',
        origenId: ticket,
        tipoDestino: 'TICKET',
        destinoId: ticket,
        tipo: 'REQUIERE',
      })
      .expect(400);
    const dep = await w
      .post('/dependencias', {
        tipoOrigen: 'TICKET',
        origenId: ticket,
        tipoDestino: 'PROYECTO',
        destinoId: proyecto,
        tipo: 'BLOQUEA',
      })
      .expect(201);
    made.deps.push(dep.body.id);
    await w
      .post('/dependencias', {
        tipoOrigen: 'TICKET',
        origenId: ticket,
        tipoDestino: 'PROYECTO',
        destinoId: proyecto,
        tipo: 'BLOQUEA',
      })
      .expect(409);
    const list = await w.get('/dependencias?estado=ABIERTA').expect(200);
    const mine = list.body.find((d: { id: string }) => d.id === dep.body.id);
    expect(mine.origen).toMatch(/^TCK-\d{3}/);
    expect(mine.destino).toMatch(/^PRY-\d{3}/);
  });

  it('the element view shows what touches it, and the dashboard counts stored rows', async () => {
    const seg = await w.get(`/seguimiento?tipo=PROYECTO&id=${proyecto}`).expect(200);
    expect(seg.body.decisiones).toHaveLength(1);
    expect(seg.body.riesgos).toHaveLength(1);
    expect(seg.body.dependencias).toHaveLength(1);
    await w.get('/seguimiento?tipo=OTRO&id=x').expect(400);

    const before = (await w.get('/tablero').expect(200)).body;
    await w.post(`/dependencias/${made.deps[0]}/resolver`).expect(201);
    const after = (await w.get('/tablero').expect(200)).body;
    expect(after.dependenciasBloqueantes).toBe(before.dependenciasBloqueantes - 1);
    expect(after.tickets.abiertos).toBeGreaterThanOrEqual(1);
    expect(after).toHaveProperty('proyectosPorEstado');
    expect(after.decisionesPropuestas).toBeGreaterThanOrEqual(1);
  });
});
