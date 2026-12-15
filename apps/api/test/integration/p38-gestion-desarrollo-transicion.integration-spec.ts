import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 6 — a cycle closes only with its transition, which freezes
 * its counts; the next cycle starts from it and the unfinished projects continue (same identity);
 * releases are apart from cycles, publish only with their commit and are final; cycles compare.
 */
describe('P38 — Gestión de Desarrollo (transición de ciclos y releases)', () => {
  const PORT = '3481';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  const suffix = Date.now();
  const companies: string[] = [];
  const auth: Record<string, string> = {};
  const made = {
    ciclos: [] as string[],
    proyectos: [] as string[],
    tickets: [] as string[],
    releases: [] as string[],
  };

  async function person(tag: string) {
    const e = await prisma.empresa.create({
      data: { nombre: `P38 ${tag} ${suffix}`, slug: `p38-${tag}-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    companies.push(e.id);
    const email = `p38-${tag}-${suffix}@example.test`;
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
    // A cycle left active elsewhere would block activating ours.
    await prisma.devCiclo.updateMany({
      where: { estado: 'ACTIVO' },
      data: { estado: 'EN_TRANSICION' },
    });
    const platformEmail = await person('wapsell');
    await person('owner');
    server = spawnApi({ PORT, PLATFORM_ADMIN_EMAILS: platformEmail });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await prisma.devRelease.deleteMany({ where: { id: { in: made.releases } } });
    await prisma.devTicket.deleteMany({ where: { id: { in: made.tickets } } });
    await prisma.devProyecto.deleteMany({ where: { id: { in: made.proyectos } } });
    await prisma.devTransicion.deleteMany({ where: { cicloId: { in: made.ciclos } } });
    await prisma.devCiclo.deleteMany({ where: { id: { in: made.ciclos } } });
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
    put: (path: string, body: object) =>
      request(BASE).put(`${D}${path}`).set('Authorization', auth[who]).send(body),
  });
  const w = as('wapsell');
  let ciclo = '';
  let siguiente = '';
  let sigue = '';
  let termina = '';

  it('an Owner reaches none of it', async () => {
    for (const path of ['/releases', '/comparacion-ciclos'])
      await as('owner').get(path).expect(403);
  });

  it('a cycle closes only with its transition, which freezes its counts', async () => {
    const c = await w.post('/ciclos', { nombre: `P38 Ciclo ${suffix}` }).expect(201);
    ciclo = c.body.id;
    made.ciclos.push(ciclo);
    await w.post(`/ciclos/${ciclo}/estado`, { estado: 'PLANIFICADO' }).expect(201);
    await w.post(`/ciclos/${ciclo}/estado`, { estado: 'ACTIVO' }).expect(201);
    for (const nombre of ['Proyecto que sigue', 'Proyecto que termina']) {
      const p = await w
        .post('/proyectos', { nombre: `${nombre} ${suffix}`, tipo: 'HORIZONTAL' })
        .expect(201);
      made.proyectos.push(p.body.id);
      await w
        .put(`/proyectos/${p.body.id}/ciclos/${ciclo}`, { alcanceEnCiclo: 'Etapa 1' })
        .expect(200);
    }
    [sigue, termina] = made.proyectos;
    await w
      .post(`/proyectos/${termina}/estado`, { estado: 'CANCELADO', motivo: 'Ya no hace falta' })
      .expect(201);

    await w.put(`/ciclos/${ciclo}/transicion`, { alcanzados: 'temprano' }).expect(409); // still active
    await w.post(`/ciclos/${ciclo}/estado`, { estado: 'EN_TRANSICION' }).expect(201);
    await w.patch(`/ciclos/${ciclo}`, { resultados: 'Base lista', evaluacion: 'Bien' }).expect(200);
    await w.post(`/ciclos/${ciclo}/estado`, { estado: 'CERRADO' }).expect(400); // no transition
    await w
      .put(`/ciclos/${ciclo}/transicion`, {
        alcanzados: 'Producción al día',
        pendientes: 'Motor BPMN',
        oportunidades: 'Process mining',
        propuestas: 'Ciclo del motor',
      })
      .expect(200);
    await w.post(`/ciclos/${ciclo}/estado`, { estado: 'CERRADO' }).expect(400); // no learnings
    await w
      .put(`/ciclos/${ciclo}/transicion`, { aprendizajes: 'Probar detrás del proxy' })
      .expect(200);
    await w.post(`/ciclos/${ciclo}/estado`, { estado: 'CERRADO' }).expect(201);

    const t = await w.get(`/ciclos/${ciclo}/transicion`).expect(200);
    expect(t.body.vivo).toBeNull();
    expect(t.body.transicion.snapshot.proyectosContinuan.map((p: { id: string }) => p.id)).toEqual([
      sigue,
    ]);
    expect(t.body.transicion.snapshot.proyectosCancelados.map((p: { id: string }) => p.id)).toEqual(
      [termina],
    );
    await w.put(`/ciclos/${ciclo}/transicion`, { aprendizajes: 'tarde' }).expect(409);
    await w.patch(`/ciclos/${ciclo}`, { evaluacion: 'reescrita' }).expect(409);
  });

  it('the next cycle starts from the transition and the unfinished projects continue', async () => {
    await w.post(`/ciclos/${ciclo}/siguiente`, { nombre: 'x' }).expect(400);
    const s = await w
      .post(`/ciclos/${ciclo}/siguiente`, { nombre: `P38 Siguiente ${suffix}` })
      .expect(201);
    siguiente = s.body.id;
    made.ciclos.push(siguiente);
    expect(s.body).toMatchObject({ estado: 'PLANIFICADO', objetivos: 'Ciclo del motor' });
    expect(s.body.diagnostico).toContain('Pendiente: Motor BPMN');
    await w.post(`/ciclos/${ciclo}/siguiente`, { nombre: `Otra vez ${suffix}` }).expect(409);

    const p = await w.get(`/proyectos/${sigue}`).expect(200);
    const byId = (a: string, b: string) => a.localeCompare(b);
    expect(p.body.ciclos.map((c: { id: string }) => c.id).sort(byId)).toEqual(
      [ciclo, siguiente].sort(byId),
    );
    const cancelled = await w.get(`/proyectos/${termina}`).expect(200);
    expect(cancelled.body.ciclos.map((c: { id: string }) => c.id)).toEqual([ciclo]);
  });

  it('a release publishes only with its commit and is final', async () => {
    const t = await w
      .post('/tickets', {
        titulo: `Ticket P38 ${suffix}`,
        naturaleza: 'EVOLUTIVO',
        alcance: 'HORIZONTAL',
      })
      .expect(201);
    made.tickets.push(t.body.id);
    const version = `2027.1.${String(suffix).slice(-4)}`;
    const r = await w.post('/releases', { version, cicloId: siguiente }).expect(201);
    made.releases.push(r.body.id);
    await w.post('/releases', { version }).expect(409);
    await w.post('/releases', { version: 'con espacios' }).expect(400);
    await w.put(`/releases/${r.body.id}/vinculos`, { tipo: 'TICKET', id: t.body.id }).expect(200);
    await w.post(`/releases/${r.body.id}/publicar`).expect(400); // no commit
    await w.patch(`/releases/${r.body.id}`, { commit: 'no-es-sha' }).expect(400);
    await w.patch(`/releases/${r.body.id}`, { commit: 'a7b4437b', deploy: '#292' }).expect(200);
    await w.post(`/releases/${r.body.id}/publicar`).expect(201);
    await w.patch(`/releases/${r.body.id}`, { notas: 'tarde' }).expect(409);
    const list = await w.get('/releases').expect(200);
    const mine = list.body.find((x: { id: string }) => x.id === r.body.id);
    expect(mine).toMatchObject({ estado: 'PUBLICADA', commit: 'a7b4437b' });
    expect(mine.tickets.map((x: { id: string }) => x.id)).toEqual([t.body.id]);
  });

  it('cycles compare side by side', async () => {
    const cmp = await w.get('/comparacion-ciclos').expect(200);
    const first = cmp.body.find((c: { id: string }) => c.id === ciclo);
    expect(first).toMatchObject({ estado: 'CERRADO', proyectos: 2, proyectosFinalizados: 0 });
    const next = cmp.body.find((c: { id: string }) => c.id === siguiente);
    expect(next).toMatchObject({ proyectos: 1, releasesPublicadas: 1 });
  });
});
