import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 2 — cycles (one active; closing needs its evaluation),
 * programs, projects (approval, suspension and finish rules), milestones, deliverables, the
 * ticket → project link and the roadmap. Platform admin only.
 */
describe('P34 — Gestión de Desarrollo (ciclos, programas y proyectos)', () => {
  const PORT = '3477';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  const suffix = Date.now();
  const code = `P34-${String(suffix).slice(-6)}`;
  const companies: string[] = [];
  const auth: Record<string, string> = {};
  const created = {
    ciclos: [] as string[],
    proyectos: [] as string[],
    programas: [] as string[],
    tickets: [] as string[],
  };

  async function person(tag: string) {
    const e = await prisma.empresa.create({
      data: { nombre: `P34 ${tag} ${suffix}`, slug: `p34-${tag}-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    companies.push(e.id);
    const email = `p34-${tag}-${suffix}@example.test`;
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
    // Any cycle left active by an earlier run would block activation here.
    await prisma.devCiclo.updateMany({
      where: { estado: 'ACTIVO', nombre: { startsWith: 'P34 ' } },
      data: { estado: 'EN_TRANSICION' },
    });
    const platformEmail = await person('wapsell');
    await person('owner');
    server = spawnApi({ PORT, PLATFORM_ADMIN_EMAILS: platformEmail });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await prisma.devTicket.deleteMany({ where: { id: { in: created.tickets } } });
    await prisma.devProyecto.deleteMany({ where: { id: { in: created.proyectos } } });
    await prisma.devPrograma.deleteMany({ where: { id: { in: created.programas } } });
    await prisma.devTransicion.deleteMany({ where: { cicloId: { in: created.ciclos } } });
    await prisma.devCiclo.deleteMany({ where: { id: { in: created.ciclos } } });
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
    post: (path: string, body: object) =>
      request(BASE).post(`${D}${path}`).set('Authorization', auth[who]).send(body),
    patch: (path: string, body: object) =>
      request(BASE).patch(`${D}${path}`).set('Authorization', auth[who]).send(body),
    put: (path: string, body: object) =>
      request(BASE).put(`${D}${path}`).set('Authorization', auth[who]).send(body),
  });
  const w = as('wapsell');
  let cicloA = '';
  let proyecto = '';

  it('an Owner reaches none of it', async () => {
    await as('owner').get('/ciclos').expect(403);
    await as('owner').get('/proyectos').expect(403);
    await as('owner').get('/roadmap').expect(403);
    await as('owner').post('/programas', { codigo: 'X1', nombre: 'Intento' }).expect(403);
  });

  it('only one cycle is active, and closing needs results and evaluation', async () => {
    const a = await w.post('/ciclos', { nombre: `P34 A ${suffix}` }).expect(201);
    const b = await w.post('/ciclos', { nombre: `P34 B ${suffix}` }).expect(201);
    cicloA = a.body.id;
    created.ciclos.push(a.body.id, b.body.id);
    expect(b.body.numero).toBe(a.body.numero + 1);

    await w.post(`/ciclos/${cicloA}/estado`, { estado: 'ACTIVO' }).expect(409);
    await w.post(`/ciclos/${cicloA}/estado`, { estado: 'PLANIFICADO' }).expect(201);
    const active = await w.post(`/ciclos/${cicloA}/estado`, { estado: 'ACTIVO' }).expect(201);
    expect(active.body.inicio).toBeTruthy();

    await w.post(`/ciclos/${b.body.id}/estado`, { estado: 'PLANIFICADO' }).expect(201);
    await w.post(`/ciclos/${b.body.id}/estado`, { estado: 'ACTIVO' }).expect(409);

    await w.post(`/ciclos/${cicloA}/estado`, { estado: 'EN_TRANSICION' }).expect(201);
    await w.post(`/ciclos/${cicloA}/estado`, { estado: 'CERRADO' }).expect(400);
    await w
      .patch(`/ciclos/${cicloA}`, { resultados: 'Deploy al día', evaluacion: 'Bien' })
      .expect(200);
    // Corte 6: closing also needs the transition (what was reached and learned).
    await w.post(`/ciclos/${cicloA}/estado`, { estado: 'CERRADO' }).expect(400);
    await w
      .put(`/ciclos/${cicloA}/transicion`, {
        alcanzados: 'Deploy al día',
        aprendizajes: 'Probar detrás del proxy',
      })
      .expect(200);
    const closed = await w.post(`/ciclos/${cicloA}/estado`, { estado: 'CERRADO' }).expect(201);
    expect(closed.body.cierreReal).toBeTruthy();
    await w.post(`/ciclos/${b.body.id}/estado`, { estado: 'ACTIVO' }).expect(201);
    cicloA = b.body.id; // the open cycle the project will join
  });

  it('programs have unique codes', async () => {
    const p = await w
      .post('/programas', { codigo: code, nombre: 'Programa de prueba' })
      .expect(201);
    created.programas.push(p.body.id);
    await w.post('/programas', { codigo: code, nombre: 'Otro' }).expect(409);
    await w.post('/programas', { codigo: 'minúsculas', nombre: 'Mal' }).expect(400);
  });

  it('a project follows its rules from idea to finished', async () => {
    const res = await w
      .post('/proyectos', {
        nombre: `Proyecto P34 ${suffix}`,
        tipo: 'HORIZONTAL',
        programaId: created.programas[0],
      })
      .expect(201);
    proyecto = res.body.id;
    created.proyectos.push(proyecto);
    const move = (estado: string, extra: object = {}) =>
      w.post(`/proyectos/${proyecto}/estado`, { estado, ...extra });

    await move('APROBADO').expect(409);
    await move('PROPUESTO').expect(201);
    await move('EN_EVALUACION').expect(201);
    await move('APROBADO').expect(400);
    await w
      .patch(`/proyectos/${proyecto}`, {
        objetivo: 'Cobrar mejor',
        alcance: 'Caja',
        responsable: 'Owner',
      })
      .expect(200);
    await move('APROBADO').expect(201);
    await move('PLANIFICADO').expect(201);
    await move('EN_EJECUCION').expect(201);
    await move('SUSPENDIDO').expect(400);
    const suspended = await move('SUSPENDIDO', { motivo: 'Esperando D1' }).expect(201);
    expect(suspended.body.siguientes).toEqual(['EN_EJECUCION', 'CANCELADO']);
    const resumed = await move('EN_EJECUCION').expect(201);
    expect(resumed.body).toMatchObject({ estado: 'EN_EJECUCION', estadoPrevio: null });

    await w
      .put(`/proyectos/${proyecto}/ciclos/${cicloA}`, { alcanceEnCiclo: 'Primera etapa' })
      .expect(200);
    const hito = await w
      .post(`/proyectos/${proyecto}/hitos`, {
        nombre: 'Diseño aprobado',
        fechaPrevista: '2026-12-20',
      })
      .expect(201);
    const ent = await w
      .post(`/proyectos/${proyecto}/entregables`, { nombre: 'Spec', hitoId: hito.body.id })
      .expect(201);
    await w.patch(`/hitos/${hito.body.id}`, { fechaReal: '2026-12-18' }).expect(200);

    await move('EN_VALIDACION').expect(201);
    await move('EN_LIBERACION').expect(201);
    await move('FINALIZADO').expect(400); // no result yet
    await w.patch(`/proyectos/${proyecto}`, { resultado: 'Caja cobrando mejor' }).expect(200);
    await move('FINALIZADO').expect(400); // deliverable pending
    await w.post(`/entregables/${ent.body.id}/estado`, { estado: 'ACEPTADO' }).expect(400);
    await w
      .post(`/entregables/${ent.body.id}/estado`, { estado: 'ACEPTADO', evidencia: 'PR #999' })
      .expect(201);
    const done = await move('FINALIZADO').expect(201);
    expect(done.body).toMatchObject({ estado: 'FINALIZADO', avance: 100, siguientes: [] });
    expect(done.body.ciclos[0]).toMatchObject({ id: cicloA, alcanceEnCiclo: 'Primera etapa' });
    await w.patch(`/proyectos/${proyecto}`, { nombre: 'Cambio tardío' }).expect(409);

    const acciones = (done.body.historial as Array<{ accion: string }>).map((e) => e.accion);
    expect(acciones).toEqual(
      expect.arrayContaining([
        'CREADO',
        'EDITADO',
        'CAMBIO_ESTADO',
        'REANUDADO',
        'CICLO',
        'HITO_CREADO',
        'ENTREGABLE_ESTADO',
      ]),
    );
  });

  it('a ticket belongs to a project, and the roadmap shows the cycle with it', async () => {
    const t = await w
      .post('/tickets', {
        titulo: `Ticket P34 ${suffix}`,
        naturaleza: 'EVOLUTIVO',
        alcance: 'HORIZONTAL',
      })
      .expect(201);
    created.tickets.push(t.body.id);
    await w
      .patch(`/tickets/${t.body.id}`, { proyectoId: '00000000-0000-0000-0000-000000000000' })
      .expect(400);
    const linked = await w.patch(`/tickets/${t.body.id}`, { proyectoId: proyecto }).expect(200);
    expect(linked.body.proyecto).toMatchObject({ id: proyecto });
    const p = await w.get(`/proyectos/${proyecto}`).expect(200);
    expect(p.body.tickets.map((x: { id: string }) => x.id)).toContain(t.body.id);

    const road = await w.get('/roadmap').expect(200);
    const ciclo = road.body.ciclos.find((c: { id: string }) => c.id === cicloA);
    expect(ciclo.proyectos.map((x: { id: string }) => x.id)).toContain(proyecto);
  });
});
