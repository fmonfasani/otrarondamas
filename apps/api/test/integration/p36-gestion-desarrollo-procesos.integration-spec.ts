import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

// The OMG BPMN 2.0 XML namespace identifier (not a URL that is fetched).
const NS = 'http://www.omg.org/spec/BPMN/20100524/MODEL'; // NOSONAR
const bpmn = (name: string) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<bpmn:definitions xmlns:bpmn="${NS}" id="Defs" targetNamespace="https://wapsell.com/bpmn"><bpmn:process id="P" name="${name}" isExecutable="false"><bpmn:startEvent id="S" /></bpmn:process></bpmn:definitions>`;

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 4 — the seeded process and component catalog, immutable BPMN
 * versions (valid BPMN only, no DOCTYPE), process × component and project × process links, component
 * dependencies and technical debt. Platform admin only.
 */
describe('P36 — Gestión de Desarrollo (procesos y arquitectura)', () => {
  const PORT = '3479';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  const suffix = Date.now();
  const code = (p: string) => `${p}-${String(suffix).slice(-5)}`;
  const companies: string[] = [];
  const auth: Record<string, string> = {};
  const made = { procesos: [] as string[], componentes: [] as string[], proyectos: [] as string[] };

  async function person(tag: string) {
    const e = await prisma.empresa.create({
      data: { nombre: `P36 ${tag} ${suffix}`, slug: `p36-${tag}-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    companies.push(e.id);
    const email = `p36-${tag}-${suffix}@example.test`;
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
    await prisma.devProyecto.deleteMany({ where: { id: { in: made.proyectos } } });
    await prisma.devProceso.deleteMany({ where: { id: { in: made.procesos } } });
    await prisma.devComponente.deleteMany({ where: { id: { in: made.componentes } } });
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
    put: (path: string) =>
      request(BASE).put(`${D}${path}`).set('Authorization', auth[who]).send({}),
    del: (path: string) => request(BASE).delete(`${D}${path}`).set('Authorization', auth[who]),
  });
  const w = as('wapsell');

  it('an Owner reaches none of it', async () => {
    for (const path of ['/procesos', '/componentes', '/arquitectura/matriz'])
      await as('owner').get(path).expect(403);
  });

  it('the catalog starts with the processes and components found in the code', async () => {
    const procesos = await w.get('/procesos').expect(200);
    expect(procesos.body.map((p: { codigo: string }) => p.codigo)).toEqual(
      expect.arrayContaining(['PR-01', 'PR-10']),
    );
    const componentes = await w.get('/componentes').expect(200);
    expect(componentes.body.find((c: { codigo: string }) => c.codigo === 'CMP-11')).toMatchObject({
      madurez: 'INEXISTENTE',
    });
  });

  it('a process keeps numbered BPMN versions; only valid BPMN goes in', async () => {
    const p = await w
      .post('/procesos', { codigo: code('PRT'), nombre: 'Proceso de prueba' })
      .expect(201);
    made.procesos.push(p.body.id);
    await w.post('/procesos', { codigo: code('PRT'), nombre: 'Repetido' }).expect(409);
    await w.post('/procesos', { codigo: 'minúsculas', nombre: 'Mal' }).expect(400);

    const V = `/procesos/${p.body.id}/versiones`;
    await w
      .post(V, {
        tipo: 'ASIS',
        bpmnXml: '<html><body>esto no es un BPMN válido para nada</body></html>',
      })
      .expect(400);
    await w
      .post(V, { tipo: 'ASIS', bpmnXml: `<!DOCTYPE x [<!ENTITY a "b">]>${bpmn('x')}` })
      .expect(400);
    const v1 = await w
      .post(V, { tipo: 'ASIS', bpmnXml: bpmn('uno'), notas: 'AS-IS inicial' })
      .expect(201);
    const v2 = await w.post(V, { tipo: 'TOBE', bpmnXml: bpmn('dos') }).expect(201);
    expect([v1.body.version, v2.body.version]).toEqual([1, 2]);
    expect(v1.body.hash).not.toBe(v2.body.hash);

    const xml = await w.get(`/versiones/${v1.body.id}`).expect(200);
    expect(xml.body.bpmnXml).toContain('name="uno"');
    const canvas = await w.get(`/procesos/${p.body.id}`).expect(200);
    expect(canvas.body.versiones.map((v: { version: number }) => v.version)).toEqual([2, 1]);
    expect(canvas.body.versiones[0]).not.toHaveProperty('bpmnXml');
    await w.patch(`/procesos/${p.body.id}`, { madurez: 'MODELADO_ASIS' }).expect(200);
    await w.patch(`/procesos/${p.body.id}`, { madurez: 'INVENTADO' }).expect(400);
  });

  it('links processes with components and projects, and shows the matrix', async () => {
    const proceso = made.procesos[0];
    const c = await w
      .post('/componentes', { codigo: code('CMT'), nombre: 'Componente de prueba', capa: 'ERP' })
      .expect(201);
    const c2 = await w
      .post('/componentes', { codigo: code('CMU'), nombre: 'Otro componente', capa: 'DATOS' })
      .expect(201);
    made.componentes.push(c.body.id, c2.body.id);
    await w
      .post('/componentes', { codigo: code('CMV'), nombre: 'Capa mala', capa: 'COCINA' })
      .expect(400);

    await w.put(`/procesos/${proceso}/componentes/${c.body.id}`).expect(200);
    const matriz = await w.get('/arquitectura/matriz').expect(200);
    expect(matriz.body.procesos.find((p: { id: string }) => p.id === proceso).componentes).toEqual([
      c.body.id,
    ]);
    await w.del(`/procesos/${proceso}/componentes/${c.body.id}`).expect(200);
    expect((await w.get(`/procesos/${proceso}`).expect(200)).body.componentes).toEqual([]);

    const pry = await w
      .post('/proyectos', { nombre: `Proyecto P36 ${suffix}`, tipo: 'HORIZONTAL' })
      .expect(201);
    made.proyectos.push(pry.body.id);
    await w.put(`/proyectos/${pry.body.id}/procesos/${proceso}`).expect(200);
    expect(
      (await w.get(`/proyectos/${pry.body.id}/procesos`).expect(200)).body.map(
        (p: { id: string }) => p.id,
      ),
    ).toEqual([proceso]);

    await w.put(`/componentes/${c.body.id}/dependencias/${c.body.id}`).expect(400);
    await w.put(`/componentes/${c.body.id}/dependencias/${c2.body.id}`).expect(200);
    const deuda = await w
      .post(`/componentes/${c.body.id}/deuda`, {
        descripcion: 'Falta índice compuesto',
        impacto: 'MEDIO',
      })
      .expect(201);
    await w.patch(`/deuda/${deuda.body.id}`, { estado: 'SALDADA' }).expect(200);
    const list = await w.get('/componentes').expect(200);
    const mine = list.body.find((x: { id: string }) => x.id === c.body.id);
    expect(mine.dependeDe.map((d: { id: string }) => d.id)).toEqual([c2.body.id]);
    expect(mine.deuda[0]).toMatchObject({ estado: 'SALDADA', impacto: 'MEDIO' });
  });
});
