import type { ChildProcess } from 'node:child_process';
import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import {
  createStoreProduct,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

type Mode = 'ok' | 'refusal' | 'slow' | 'error' | 'swapped' | 'foreign';

/** A valid CUIT (right check digit) from a prefix and 8 digits. */
function cuitOf(prefix: string, digits: string): string {
  const base = `${prefix}${digits.padStart(8, '0').slice(-8)}`;
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const rest = 11 - (weights.reduce((sum, w, i) => sum + w * Number(base[i]), 0) % 11);
  const check = rest === 11 ? 0 : rest === 10 ? 9 : rest;
  return rest === 10 ? cuitOf(prefix, String(Number(digits) + 1)) : `${base}${check}`;
}

/**
 * SSD-PROC-DOC-001 stage E2 (D-DOC-05) with SSD-CAT-ALTA-001 D-ALTA-07/08, end to end: the real API
 * and database, and the real Anthropic SDK talking to a local stand-in of the Messages API (so no
 * key and no photo ever leaves the test). Only the Owner turns «Sugerencias con IA» on; with it
 * off nothing is sent; a reading brings the lines matched to this Business's products and is
 * logged; failures count for the quota only when the provider billed an answer; the quota stops
 * readings before calling the provider; and the log cannot be edited.
 */
describe('D-DOC E2 — lectura de renglones con IA', () => {
  const PORT = '3518';
  const BASE = `http://127.0.0.1:${PORT}`;
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);
  let prisma: PrismaService;
  let server: ChildProcess;
  let fake: Server;
  let mode: Mode = 'ok';
  let calls: Array<Record<string, unknown>> = [];
  let suffix: number;
  let shop: { id: string };
  let other: { id: string };
  let owner: { usuarioId: string; auth: string };
  let admin: { usuarioId: string; auth: string };
  let supplierId: string;
  let foreignSupplierId: string;
  let chips: string;
  let shopName: string;
  let shopCuit: string;
  let supplierCuit: string;
  let foreignCuit: string;

  const as = (who: { auth: string }, method: 'get' | 'put' | 'post', url: string) =>
    request(BASE)[method](url).set('Authorization', who.auth);
  const read = (supplier = supplierId) =>
    as(owner, 'post', `/proveedores/${supplier}/documentos/leer`).attach(
      'hojas',
      jpeg,
      'factura.jpg',
    );
  const readings = () =>
    prisma.lecturaIA.findMany({ where: { businessId: shop.id }, orderBy: { createdAt: 'asc' } });

  const reply = (text: string, stop = 'end_turn') => ({
    id: 'msg_test',
    type: 'message',
    role: 'assistant',
    model: 'claude-haiku-5-5',
    content: [{ type: 'text', text }],
    stop_reason: stop,
    stop_sequence: null,
    usage: { input_tokens: 1800, output_tokens: 420 },
  });

  const body = async (req: IncomingMessage) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
  };

  async function makeStaff(role: 'OWNER' | 'ADMIN') {
    const email = `d-doc-e2-${role.toLowerCase()}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: shop.id, nombre: role, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: role, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: shop.id, role, status: 'ACTIVE' },
    });
    const legacy = ['compras.gestionar', 'compras.ver', 'productos.gestionar', 'productos.ver'];
    await seedUsuarioPermissions(prisma, [usuario.id], legacy);
    return {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: role, businessId: shop.id, permisos: legacy })}`,
    };
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    shopName = `D-DOC-E2 a ${suffix}`;
    [shop, other] = await Promise.all(
      [shopName, `D-DOC-E2 b ${suffix}`].map((nombre, i) =>
        prisma.empresa.create({
          data: { nombre, slug: `d-doc-e2-${i}-${suffix}`, configuracion: {} },
          select: { id: true },
        }),
      ),
    );
    owner = await makeStaff('OWNER');
    admin = await makeStaff('ADMIN');
    shopCuit = cuitOf('20', String(suffix));
    supplierCuit = cuitOf('30', String(suffix));
    foreignCuit = cuitOf('33', String(suffix));
    await prisma.empresa.update({ where: { id: shop.id }, data: { cuit: shopCuit } });
    supplierId = (
      await prisma.proveedor.create({
        data: { businessId: shop.id, nombre: `Fargo ${suffix}`, cuit: supplierCuit },
        select: { id: true },
      })
    ).id;
    foreignSupplierId = (
      await prisma.proveedor.create({
        data: { businessId: other.id, nombre: `Ajeno ${suffix}`, cuit: foreignCuit },
        select: { id: true },
      })
    ).id;
    chips = (await createStoreProduct(prisma, shop.id, 'DOCE2', 'C', suffix)).id;
    await prisma.productoProveedor.create({
      data: {
        businessId: shop.id,
        productoId: chips,
        proveedorId: supplierId,
        codigoProveedor: 'T-90',
      },
    });
    await prisma.producto.update({
      where: { id: chips },
      data: { nombre: `Papas Takis Fuego ${suffix}` },
    });

    // A stand-in of POST /v1/messages: it answers as the provider would, by `mode`.
    fake = createServer((req, res) => {
      void (async () => {
        const sent = await body(req);
        calls.push(sent);
        if (mode === 'slow') await new Promise((done) => setTimeout(done, 2500));
        if (res.destroyed) return;
        if (mode === 'error') {
          res.writeHead(500, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'caído' } }),
          );
          return;
        }
        const answer =
          mode === 'refusal'
            ? reply('', 'refusal')
            : reply(
                JSON.stringify({
                  legible: true,
                  preciosSinIva: true,
                  total: 1210,
                  encabezado: {
                    tipo: 'FACTURA',
                    letra: 'A',
                    puntoVenta: 8,
                    numero: 463227,
                    fecha: '2026-11-13',
                    vencimiento: null,
                    // «swapped»: the AI took the Business's CUIT as the issuer's.
                    cuitEmisor:
                      mode === 'swapped'
                        ? shopCuit
                        : mode === 'foreign'
                          ? foreignCuit
                          : supplierCuit,
                    nombreEmisor: `Distribuidora Fargo ${suffix} SRL`,
                    cuitReceptor: mode === 'swapped' ? supplierCuit : shopCuit,
                    cae: null,
                  },
                  renglones: [
                    {
                      codigo: 't-90',
                      descripcion: 'TAKIS FUEGO 56GR',
                      cantidadTexto: '0.010',
                      cantidad: null,
                      precioUnitario: 60,
                      alicuotaIva: 21,
                      importe: 600,
                    },
                    {
                      codigo: null,
                      descripcion: 'Takis Fuego grande',
                      cantidadTexto: '5',
                      cantidad: 5,
                      precioUnitario: 80,
                      alicuotaIva: 21,
                      importe: 400,
                    },
                  ],
                }),
              );
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify(answer));
      })();
    });
    await new Promise<void>((done) => fake.listen(0, '127.0.0.1', done));
    const fakePort = (fake.address() as AddressInfo).port;

    server = spawnApi({
      PORT,
      AI_PROVIDER: 'anthropic',
      AI_MODEL: 'claude-haiku-5-5',
      AI_TIMEOUT_MS: '1500',
      ANTHROPIC_API_KEY: 'clave-falsa-de-prueba',
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${fakePort}`,
      NO_PROXY: '127.0.0.1,localhost',
    });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await new Promise((done) => fake?.close(done));
    const companies = [shop.id, other.id];
    await prisma.lecturaIA.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.productoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.proveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    const staff = [owner.usuarioId, admin.usuarioId];
    await prisma.user.deleteMany({ where: { usuarioId: { in: staff } } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: staff } } });
    await prisma.usuario.deleteMany({ where: { id: { in: staff } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  beforeEach(() => {
    mode = 'ok';
    calls = [];
  });

  it('DR-01: with «Sugerencias con IA» off nothing is sent to the provider (D-ALTA-08)', async () => {
    const status = await as(owner, 'get', '/negocio/ia').expect(200);
    expect(status.body).toMatchObject({
      disponible: true,
      habilitada: false,
      cupo: 200,
      usadas: 0,
      proveedor: 'anthropic',
      modelo: 'claude-haiku-5-5',
      puedeCambiar: true,
    });
    const res = await read().expect(403);
    expect(res.body.code).toBe('DOC_IA_DESACTIVADA');
    expect(calls).toHaveLength(0);
    expect(await readings()).toHaveLength(0);
  });

  it('DR-02: only the Owner turns it on, and it is audited', async () => {
    expect((await as(admin, 'get', '/negocio/ia').expect(200)).body.puedeCambiar).toBe(false);
    await as(admin, 'put', '/negocio/ia').send({ habilitada: true }).expect(403);
    const res = await as(owner, 'put', '/negocio/ia').send({ habilitada: true }).expect(200);
    expect(res.body.habilitada).toBe(true);
    const audit = await prisma.auditLog.findFirst({
      where: { businessId: shop.id, accion: 'NEGOCIO_IA' },
    });
    expect(audit).toBeTruthy();
  });

  it('DR-03: a reading brings the lines matched to this supplier’s codes and is logged (D-DOC-05)', async () => {
    const res = await read().expect(200);
    expect(res.body).toMatchObject({
      preciosSinIva: true,
      total: 1210,
      lectura: { proveedor: 'anthropic', modelo: 'claude-haiku-5-5', cupoRestante: 199 },
    });
    const [first, second] = res.body.renglones;
    expect(first).toMatchObject({
      codigo: 't-90',
      cantidadTexto: '0.010',
      cantidad: null,
      via: 'CODIGO_PROVEEDOR',
    });
    expect(first.producto.id).toBe(chips);
    expect(second.producto).toBeNull();
    expect(second.sugerencias.map((p: { id: string }) => p.id)).toContain(chips);

    // What the provider got: the photo and the instructions, never the Business's name.
    expect(calls).toHaveLength(1);
    const sent = calls[0];
    expect(sent.model).toBe('claude-haiku-5-5');
    expect(JSON.stringify(sent)).not.toContain(shopName);
    const content = (
      sent.messages as Array<{ content: Array<{ type: string; source?: { data: string } }> }>
    )[0].content;
    expect(content[0]).toMatchObject({ type: 'image', source: { data: jpeg.toString('base64') } });

    const [log] = await readings();
    expect(log).toMatchObject({
      usuarioId: owner.usuarioId,
      uso: 'DOCUMENTO_PROVEEDOR',
      resultado: 'OK',
      consumeCupo: true,
      proveedorIA: 'anthropic',
      modelo: 'claude-haiku-5-5',
      hojas: 1,
      tokensEntrada: 1800,
      tokensSalida: 420,
      elementos: 2,
    });
    expect((await as(owner, 'get', '/negocio/ia').expect(200)).body.usadas).toBe(1);
  });

  it('DR-04: another Business’s supplier or a file that is not a photo spends nothing', async () => {
    await read(foreignSupplierId).expect(404);
    await as(owner, 'post', `/proveedores/${supplierId}/documentos/leer`)
      .attach('hojas', Buffer.from('hola, no soy una foto'), 'x.txt')
      .expect(400);
    expect(calls).toHaveLength(0);
    expect(await readings()).toHaveLength(1);
  });

  it('DR-05: a refusal counts; a timeout or a provider error does not', async () => {
    mode = 'refusal';
    expect((await read().expect(422)).body.code).toBe('DOC_LECTURA_ILEGIBLE');
    mode = 'slow';
    expect((await read().expect(504)).body.code).toBe('IA_TIEMPO_AGOTADO');
    mode = 'error';
    expect((await read().expect(503)).body.code).toBe('IA_ERROR');
    const logs = (await readings()).slice(1);
    expect(logs.map((l) => [l.resultado, l.consumeCupo])).toEqual([
      ['ILEGIBLE', true],
      ['TIEMPO_AGOTADO', false],
      ['ERROR', false],
    ]);
    expect((await as(owner, 'get', '/negocio/ia').expect(200)).body.usadas).toBe(2);
  }, 30000);

  it('DR-08: without choosing the supplier, the header finds it by the issuer’s CUIT (D-DOC-05)', async () => {
    const whole = () =>
      as(owner, 'post', '/compras/documentos/leer').attach('hojas', jpeg, 'factura.jpg');
    const res = await whole().expect(200);
    expect(res.body).toMatchObject({
      encabezado: {
        tipo: 'FACTURA',
        letra: 'A',
        puntoVenta: 8,
        numero: 463227,
        fecha: '2026-11-13',
      },
      proveedor: { id: supplierId },
      repetido: null,
    });
    expect(res.body.encabezado.cuitEmisor).toBe(supplierCuit);
    expect(res.body.renglones[0]).toMatchObject({
      via: 'CODIGO_PROVEEDOR',
      producto: { id: chips },
    });

    // The Business's own CUIT is never taken as the supplier's.
    mode = 'swapped';
    const swapped = await whole().expect(200);
    expect(swapped.body.proveedor).toMatchObject({ id: supplierId });
    expect(swapped.body.encabezado.cuitEmisor).toBe(supplierCuit);
  });

  it('DR-09: another Business’s supplier is never found by its CUIT; similar names are only suggested', async () => {
    mode = 'foreign';
    const res = await as(owner, 'post', '/compras/documentos/leer')
      .attach('hojas', jpeg, 'factura.jpg')
      .expect(200);
    expect(res.body.proveedor).toBeNull();
    expect(res.body.parecidos.map((p: { id: string }) => p.id)).toEqual([]);
    expect(res.body.renglones[0]).toMatchObject({ producto: null, via: null });
  });

  it('DR-06: with the monthly quota used up the provider is not called (D-ALTA-07)', async () => {
    await prisma.empresa.update({ where: { id: shop.id }, data: { cupoLecturasIA: 2 } });
    const res = await read().expect(429);
    expect(res.body.code).toBe('CUPO_IA_AGOTADO');
    expect(calls).toHaveLength(0);
  });

  it('DR-07: the readings log cannot be edited', async () => {
    const [log] = await readings();
    await expect(
      prisma.lecturaIA.update({ where: { id: log.id }, data: { consumeCupo: false } }),
    ).rejects.toThrow(/solo agregar/);
  });
});
