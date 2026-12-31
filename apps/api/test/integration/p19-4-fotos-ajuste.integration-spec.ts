import type { ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteMessagingOf,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';

/**
 * SSD-CAT-FOTO-001 PR-FOTO-04 — the adjustment of a product photo. A person saves numbers inside
 * fixed ranges; the AI only suggests them (nothing is saved until the PATCH), it receives the
 * photo alone, and each suggestion counts against the plan's ajustesFotoIA, apart from the
 * readings. Another Business's photo is never found, and the store applies what was saved.
 */
describe('P19-4 — ajuste de fotos', () => {
  const PORT = '3503';
  const BASE = `http://127.0.0.1:${PORT}`;
  const storage = mkdtempSync(path.join(tmpdir(), 'p19-4-ajuste-'));
  const suffix = Date.now();
  const GOOD = {
    brillo: 18,
    contraste: 4,
    saturacion: -2,
    calidez: 50,
    fondoSugerido: '#f7f1e8',
    explicacion: 'Estaba oscura: subí el brillo.',
  };
  let prisma: PrismaService;
  let server: ChildProcess;
  let fake: Server;
  let sent: string[] = [];
  let reply: () => unknown = () => GOOD;
  let shop: { id: string; slug: string };
  let other: { id: string; slug: string };
  let product: string;
  let foreign: string;
  let photo: string;
  let foreignPhoto: string;
  const people: Record<string, string> = {};

  async function person(companyId: string, role: 'OWNER' | 'VENDEDOR', key: string) {
    const email = `p19-4-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: companyId, nombre: key, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: companyId, role, status: 'ACTIVE' },
    });
    people[key] =
      `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId: companyId, permisos: [] })}`;
  }

  const panel = (who: string, method: 'get' | 'patch' | 'post', url: string) =>
    request(BASE)[method](url).set('Authorization', people[who]);
  const jpg = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), randomBytes(64)]);
  const uploadTo = async (who: string, productId: string) =>
    (
      await request(BASE)
        .post(`/catalogo/productos/${productId}/fotos`)
        .set('Authorization', people[who])
        .attach('archivo', jpg(), 'foto.jpg')
        .expect(201)
    ).body.id as string;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    const company = (tag: string) =>
      prisma.empresa.create({
        data: {
          nombre: `P19-4 ${tag} ${suffix}`,
          slug: `p19-4-${tag}-${suffix}`,
          configuracion: {},
          plan: 'NEGOCIO',
        },
        select: { id: true, slug: true },
      });
    shop = await company('shop');
    other = await company('other');
    await person(shop.id, 'OWNER', 'owner');
    await person(shop.id, 'VENDEDOR', 'seller');
    await person(other.id, 'OWNER', 'otherOwner');
    product = (await createStoreProduct(prisma, shop.id, 'P19-4', 'A', suffix)).id;
    foreign = (await createStoreProduct(prisma, other.id, 'P19-4', 'Z', suffix)).id;
    await prisma.productoFoto.deleteMany({ where: { productoId: { in: [product, foreign] } } });
    fake = createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => (body += chunk));
      req.on('end', () => {
        sent.push(body);
        const answer = reply();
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
                  usage: { input_tokens: 100, output_tokens: 30 },
                }
              : { type: 'error', error: { type: 'api_error', message: 'caído' } },
          ),
        );
      });
    });
    await new Promise<void>((done) => fake.listen(0, '127.0.0.1', done));
    server = spawnApi({
      PORT,
      CATALOG_STORAGE_DIR: storage,
      AI_PROVIDER: 'anthropic',
      AI_MODEL: 'modelo-de-prueba',
      ANTHROPIC_API_KEY: 'clave-falsa-de-prueba',
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${(fake.address() as AddressInfo).port}`,
      NO_PROXY: '127.0.0.1,localhost',
    });
    await waitPort(Number(PORT));
    photo = await uploadTo('owner', product);
    foreignPhoto = await uploadTo('otherOwner', foreign);
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await new Promise((done) => fake?.close(done));
    const companies = [shop.id, other.id];
    const where = { businessId: { in: companies } };
    const usuarioIds = (await prisma.usuario.findMany({ where, select: { id: true } })).map(
      (u) => u.id,
    );
    await deleteMessagingOf(prisma, companies);
    await prisma.lecturaIA.deleteMany({ where });
    await prisma.productoFoto.deleteMany({ where });
    await prisma.auditLog.deleteMany({ where });
    await prisma.membership.deleteMany({ where });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
    rmSync(storage, { recursive: true, force: true });
  });

  beforeEach(() => {
    sent = [];
    reply = () => GOOD;
  });

  const url = () => `/catalogo/productos/${product}/fotos/${photo}`;

  it('saves an adjustment inside the ranges, refuses one outside, and the store applies it', async () => {
    const ajuste = { brillo: 10, contraste: -5, saturacion: 0, calidez: 6 };
    await panel('owner', 'patch', url())
      .send({ ajuste: { ...ajuste, brillo: 31 } })
      .expect(400);
    await panel('owner', 'patch', url())
      .send({ ajuste: { ...ajuste, fondoSugerido: '#000000' } })
      .expect(400);
    await panel('owner', 'patch', url()).send({ ajusteOrigen: 'OTRO' }).expect(400);
    await panel('seller', 'patch', url()).send({ ajuste }).expect(403);
    await panel('otherOwner', 'patch', url()).send({ ajuste }).expect(404);

    const saved = await panel('owner', 'patch', url()).send({ ajuste }).expect(200);
    expect(saved.body).toMatchObject({
      ajuste: { ...ajuste, fondoSugerido: null },
      ajusteOrigen: 'MANUAL',
    });
    const gallery = await panel('owner', 'get', '/catalogo/fotos?estado=todos').expect(200);
    expect(gallery.body.fotos).toEqual([
      expect.objectContaining({ id: photo, ajuste: { ...ajuste, fondoSugerido: null } }),
    ]);
    const page = await request(BASE).get(`/${shop.slug}/tienda/productos/${product}`).expect(200);
    expect(page.body.ajustes).toEqual([{ ...ajuste, fondoSugerido: null }]);
    // The store listing (OR-B4-047) carries the first photo's adjustment.
    const list = await request(BASE).get(`/${shop.slug}/tienda/catalogo`).expect(200);
    const listed = list.body.productos.find(
      (p: { productoId: string }) => p.productoId === product,
    );
    expect(listed?.fotoAjuste).toEqual({ ...ajuste, fondoSugerido: null });

    const audit = await prisma.auditLog.findFirst({
      where: { businessId: shop.id, entidadId: product },
      orderBy: { createdAt: 'desc' },
    });
    expect(JSON.stringify(audit?.valoresPosteriores)).toContain('"ajusteOrigen":"MANUAL"');

    // An adjustment that changes nothing is the same as none; null takes it away.
    const neutral = await panel('owner', 'patch', url())
      .send({ ajuste: { brillo: 0, contraste: 0, saturacion: 0, calidez: 0 } })
      .expect(200);
    expect(neutral.body).toMatchObject({ ajuste: null, ajusteOrigen: null });
    await panel('owner', 'patch', url()).send({ ajuste }).expect(200);
    const cleared = await panel('owner', 'patch', url()).send({ ajuste: null }).expect(200);
    expect(cleared.body).toMatchObject({ ajuste: null, ajusteOrigen: null });
  });

  it('lets the AI suggest an adjustment without saving it, with the photo alone', async () => {
    const before = await panel('owner', 'get', '/catalogo/fotos/ia').expect(200);
    expect(before.body).toEqual({ disponible: true, plan: 'Negocio', cupo: 30, usados: 0 });
    await panel('seller', 'post', `${url()}/ajuste-ia`).expect(403);
    await panel('otherOwner', 'post', `${url()}/ajuste-ia`).expect(404);
    await panel(
      'owner',
      'post',
      `/catalogo/productos/${foreign}/fotos/${foreignPhoto}/ajuste-ia`,
    ).expect(404);
    expect(sent).toHaveLength(0);

    const suggested = await panel('owner', 'post', `${url()}/ajuste-ia`).expect(201);
    expect(suggested.body).toEqual({
      // The AI asked for warmth 50: it is brought inside its range (BR-FOTO-009).
      ajuste: { brillo: 18, contraste: 4, saturacion: -2, calidez: 20, fondoSugerido: '#f7f1e8' },
      explicacion: 'Estaba oscura: subí el brillo.',
      cupo: 30,
      usados: 1,
    });
    // BR-FOTO-014: the photo and the instructions, never the Business or the product.
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('"type":"image"');
    expect(sent[0]).not.toContain(`P19-4 shop ${suffix}`);
    expect(sent[0]).not.toContain(shop.slug);
    // Nothing saved until a person accepts it.
    const stored = await prisma.productoFoto.findUnique({ where: { id: photo } });
    expect(stored?.ajusteOrigen).toBeNull();
    await panel('owner', 'patch', url())
      .send({ ajuste: suggested.body.ajuste, ajusteOrigen: 'IA' })
      .expect(200)
      .expect((res) => expect(res.body.ajusteOrigen).toBe('IA'));

    // An answer without the numbers, or a provider that fails, does not count.
    reply = () => ({ explicacion: 'no sé' });
    await panel('owner', 'post', `${url()}/ajuste-ia`).expect(503);
    reply = () => null;
    await panel('owner', 'post', `${url()}/ajuste-ia`).expect(503);
    const after = await panel('owner', 'get', '/catalogo/fotos/ia').expect(200);
    expect(after.body.usados).toBe(1);
    const rows = await prisma.lecturaIA.findMany({
      where: { businessId: shop.id },
      select: { uso: true, consumeCupo: true },
    });
    expect(rows.every((r) => r.uso === 'AJUSTE_FOTO')).toBe(true);
    expect(rows.filter((r) => r.consumeCupo)).toHaveLength(1);
  });

  it('stops at the plan monthly suggestions (D-FOTO-06), apart from the readings', async () => {
    const base = {
      businessId: shop.id,
      usuarioId: (await prisma.usuario.findFirstOrThrow({ where: { businessId: shop.id } })).id,
      resultado: 'OK' as const,
      consumeCupo: true,
      proveedorIA: 'anthropic',
      modelo: 'modelo-de-prueba',
      hojas: 1,
      duracionMs: 1,
    };
    // Readings of documents do not use the photo adjustments.
    await prisma.lecturaIA.createMany({
      data: Array.from({ length: 5 }, () => ({ ...base, uso: 'DOCUMENTO_PROVEEDOR' as const })),
    });
    const used = (await panel('owner', 'get', '/catalogo/fotos/ia').expect(200)).body.usados;
    await prisma.lecturaIA.createMany({
      data: Array.from({ length: 30 - used }, () => ({ ...base, uso: 'AJUSTE_FOTO' as const })),
    });
    const full = await panel('owner', 'post', `${url()}/ajuste-ia`).expect(429);
    expect(full.body.message).toContain('30 ajustes con IA');
    expect(sent).toHaveLength(0);
    // The other Business has its own.
    const theirs = await panel('otherOwner', 'get', '/catalogo/fotos/ia').expect(200);
    expect(theirs.body.usados).toBe(0);
  });
});
