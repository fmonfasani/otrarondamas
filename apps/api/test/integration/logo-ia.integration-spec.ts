import type { ChildProcess } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { PlanWapsell } from '@prisma/client';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * OR-B4-069 — «Crear con IA» in Tu marca: only the Owner, as many requests a month as the plan
 * has, apart from the photo readings; what the provider answers wrong is dropped, and a request
 * that brought nothing does not count.
 */
describe('Logo con IA', () => {
  const PORT = '3501';
  const BASE = `http://127.0.0.1:${PORT}`;
  const suffix = Date.now();
  const name = `Panadería Secreta ${suffix}`;
  const GOOD = {
    idea: 'Un pan',
    trazos: ['CLARO', 'PRIMARIO'].map((color) => ({ d: 'M10 10 L90 10 L50 90 Z', color })),
  };
  const BAD = { idea: 'x', trazos: [{ d: '<script>', color: 'CLARO' }] };
  let prisma: PrismaService;
  let server: ChildProcess;
  let fake: Server;
  let sent: string[] = [];
  let reply: (call: number) => unknown = () => GOOD;
  const businesses: string[] = [];
  const auth: Record<string, string> = {};

  async function staff(businessId: string, key: string, rol: 'OWNER' | 'VENDEDOR') {
    const email = `logo-ia-${key}-${suffix}@example.test`;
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

  async function business(tag: string, plan: PlanWapsell) {
    const { id } = await prisma.empresa.create({
      data: { nombre: `${name} ${tag}`, slug: `logo-ia-${tag}-${suffix}`, configuracion: {}, plan },
    });
    businesses.push(id);
    await staff(id, `owner-${tag}`, 'OWNER');
    return id;
  }

  const status = (who: string) =>
    request(BASE).get('/negocio/marca/logo-ia').set('Authorization', auth[who]);
  const create = (who: string, body: object = {}, what = 'logo-ia') =>
    request(BASE)
      .post(`/negocio/marca/${what}`)
      .set('Authorization', auth[who])
      .send({ descripcion: 'Pan casero y facturas', estilo: 'CLASICO', ...body });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    await staff(await business('a', 'NEGOCIO'), 'seller', 'VENDEDOR');
    await business('b', 'HOLDING');
    fake = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        sent.push(body);
        const answer = reply(sent.length);
        res.writeHead(answer ? 200 : 500, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify(
            answer
              ? {
                  id: 'msg_1',
                  type: 'message',
                  role: 'assistant',
                  model: 'modelo-de-prueba',
                  stop_reason: 'end_turn',
                  content: [{ type: 'text', text: JSON.stringify(answer) }],
                  usage: { input_tokens: 100, output_tokens: 50 },
                }
              : { type: 'error', error: { type: 'api_error', message: 'caído' } },
          ),
        );
      });
    });
    await new Promise<void>((done) => fake.listen(0, '127.0.0.1', done));
    server = spawnApi({
      PORT,
      AI_PROVIDER: 'anthropic',
      AI_LOGO_MODEL: 'modelo-de-prueba',
      ANTHROPIC_API_KEY: 'clave-falsa-de-prueba',
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${(fake.address() as AddressInfo).port}`,
      NO_PROXY: '127.0.0.1,localhost',
    });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await new Promise((done) => fake?.close(done));
    const where = { businessId: { in: businesses } };
    const usuarioIds = (await prisma.usuario.findMany({ where, select: { id: true } })).map(
      (u) => u.id,
    );
    await prisma.lecturaIA.deleteMany({ where });
    await prisma.auditLog.deleteMany({ where });
    await prisma.membership.deleteMany({ where });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where });
    await prisma.empresa.deleteMany({ where: { id: { in: businesses } } });
    await prisma.$disconnect();
  });

  beforeEach(() => {
    sent = [];
    reply = () => GOOD;
  });

  it('is only for the Owner, with a description and a known style', async () => {
    await status('seller').expect(403);
    await create('seller').expect(403);
    await create('owner-a', { descripcion: '  ' }).expect(400);
    await create('owner-a', { estilo: 'OTRO' }).expect(400);
    await create('owner-a', { descripcion: 'x'.repeat(201) }).expect(400);
    expect(sent).toHaveLength(0);
    expect((await status('owner-a').expect(200)).body).toEqual({
      disponible: true,
      plan: 'Negocio',
      cupo: 3,
      usados: 0,
    });
  });

  it('a request that brings nothing does not count', async () => {
    reply = () => null;
    expect((await create('owner-a').expect(503)).body.code).toBe('IA_ERROR');
    reply = () => BAD;
    await create('owner-a').expect(503);
    expect((await status('owner-a')).body.usados).toBe(0);
  });

  it('brings the good drawings, never sends the name, and stops at the plan', async () => {
    reply = (call) => (call === 1 ? BAD : GOOD);
    const first = await create('owner-a').expect(201);
    expect(first.body).toMatchObject({ cupo: 3, usados: 1 });
    expect(first.body.opciones).toHaveLength(3);
    expect(sent).toHaveLength(4);
    expect(sent.join()).toContain('Pan casero y facturas');
    expect(sent.join()).not.toContain('Secreta');

    await create('owner-a').expect(201);
    // OR-B4-070: the cover shares the same requests.
    await create('seller', {}, 'portada-ia').expect(403);
    const cover = await create('owner-a', {}, 'portada-ia').expect(201);
    expect(cover.body).toMatchObject({ cupo: 3, usados: 3 });
    expect(cover.body.opciones[0]).toEqual({ fondo: 'SUAVE', ...GOOD });
    expect(sent.join()).not.toContain('Secreta');
    sent = [];
    await create('owner-a', {}, 'portada-ia').expect(429);
    const over = await create('owner-a').expect(429);
    expect(over.body.code).toBe('CUPO_LOGO_AGOTADO');
    expect(sent).toHaveLength(0);
  });

  it('leaves the photo readings of the month alone', async () => {
    const readings = await request(BASE).get('/negocio/ia').set('Authorization', auth['owner-a']);
    expect(readings.body.usadas).toBe(0);
    const row = await prisma.lecturaIA.findFirst({
      where: { businessId: businesses[0], uso: 'LOGO', elementos: 3 },
    });
    expect(row).toMatchObject({ resultado: 'OK', consumeCupo: true, tokensEntrada: 400 });
  });

  it('has no fixed number in Holding, and another business does not count', async () => {
    expect((await status('owner-b').expect(200)).body).toMatchObject({ cupo: null, usados: 0 });
    await create('owner-b').expect(201);
  });

  it('starts from the Owner’s own shape and fill (OR-B4-071)', async () => {
    await create('owner-b', { forma: 'NUBE' }).expect(400);
    reply = () => ({
      idea: 'Un pan',
      trazos: [{ d: 'M10 10 L90 10 L50 90 Z', color: 'PRIMARIO' }],
    });
    const res = await create('owner-b', { forma: 'ESCUDO', relleno: 'CONTORNO' }).expect(201);
    expect(res.body.opciones).toHaveLength(4);
    for (const option of res.body.opciones) {
      expect(option).toMatchObject({ forma: 'ESCUDO', relleno: 'CONTORNO', fondo: 'SUAVE' });
    }
  });

  it('saves a color of one’s own for the store and for the logo (OR-B4-071)', async () => {
    const save = (body: object) =>
      request(BASE).patch('/negocio/marca').set('Authorization', auth['owner-b']).send(body);
    await save({ paleta: '#12345' }).expect(400);
    const logoGenerado = { texto: 'ps', forma: 'SELLO', relleno: 'SUAVE', letra: 'CLASICA' };
    await save({ logoGenerado: { ...logoGenerado, color: 'red;}' } }).expect(400);
    await save({ paleta: '#FFD700', logoGenerado: { ...logoGenerado, color: '#BE185D' } }).expect(
      200,
    );
    const store = await request(BASE).get(`/logo-ia-b-${suffix}/tienda`).expect(200);
    expect(store.body.empresa?.marca ?? store.body.marca).toMatchObject({
      paleta: { id: '#ffd700', primario: '#857000' },
      logo: { texto: 'PS', forma: 'SELLO', color: '#be185d', colores: { primario: '#be185d' } },
    });
  });
});
