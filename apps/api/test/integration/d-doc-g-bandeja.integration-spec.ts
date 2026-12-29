import type { ChildProcess } from 'node:child_process';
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
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/** A valid CUIT (right check digit) from a prefix and 8 digits. */
function cuitOf(prefix: string, digits: string): string {
  const base = `${prefix}${digits.padStart(8, '0').slice(-8)}`;
  const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const rest = 11 - (weights.reduce((sum, w, i) => sum + w * Number(base[i]), 0) % 11);
  const check = rest === 11 ? 0 : rest === 10 ? 9 : rest;
  return rest === 10 ? cuitOf(prefix, String(Number(digits) + 1)) : `${base}${check}`;
}

/**
 * Plan v2 stage G end to end, with the real API, database and Anthropic SDK against a local
 * stand-in of the Messages API: the photo is kept and answered at once, the reading runs in the
 * background, a failure keeps its reason and the photo, the document shows only its exceptions,
 * it can wait on hold without stock or debt, and the load takes it out of the tray with its photo.
 */
describe('D-DOC G — bandeja «Por revisar»', () => {
  const PORT = '3533';
  const BASE = `http://127.0.0.1:${PORT}`;
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 9)]);
  const storage = mkdtempSync(path.join(tmpdir(), 'd-doc-g-'));
  let prisma: PrismaService;
  let server: ChildProcess;
  let fake: Server;
  let failing = false;
  let calls = 0;
  let suffix: number;
  let shop: { id: string };
  let other: { id: string };
  let owner: { usuarioId: string; auth: string };
  let stranger: { usuarioId: string; auth: string };
  let supplierId: string;
  let chips: string;
  let shopCuit: string;
  let supplierCuit: string;

  const as = (who: { auth: string }, method: 'get' | 'put' | 'post', url: string) =>
    request(BASE)[method](url).set('Authorization', who.auth);
  const upload = () =>
    as(owner, 'post', '/compras/bandeja').attach('hojas', jpeg, 'factura.jpg').expect(202);

  /** The background reading ends in a moment: wait for it, never for a fixed time. */
  async function settled(id: string) {
    for (let i = 0; i < 100; i++) {
      const res = await as(owner, 'get', `/compras/bandeja/${id}`).expect(200);
      if (res.body.estado !== 'LEYENDO') return res.body;
      await new Promise((done) => setTimeout(done, 100));
    }
    throw new Error('La lectura no terminó');
  }

  async function makeStaff(businessId: string, tag: string) {
    const email = `d-doc-g-${tag}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId, nombre: tag, email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: tag, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role: 'OWNER', status: 'ACTIVE' },
    });
    const legacy = ['compras.gestionar', 'compras.ver', 'productos.gestionar', 'productos.ver'];
    await seedUsuarioPermissions(prisma, [usuario.id], legacy);
    return {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: tag, businessId, permisos: legacy })}`,
    };
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    [shop, other] = await Promise.all(
      ['a', 'b'].map((tag) =>
        prisma.empresa.create({
          data: {
            nombre: `D-DOC-G ${tag} ${suffix}`,
            slug: `d-doc-g-${tag}-${suffix}`,
            configuracion: {},
          },
          select: { id: true },
        }),
      ),
    );
    owner = await makeStaff(shop.id, 'owner');
    stranger = await makeStaff(other.id, 'ajeno');
    shopCuit = cuitOf('20', String(suffix));
    supplierCuit = cuitOf('30', String(suffix));
    await prisma.empresa.update({ where: { id: shop.id }, data: { cuit: shopCuit } });
    supplierId = (
      await prisma.proveedor.create({
        data: { businessId: shop.id, nombre: `Fargo ${suffix}`, cuit: supplierCuit },
        select: { id: true },
      })
    ).id;
    chips = (await createStoreProduct(prisma, shop.id, 'DOCG', 'C', suffix)).id;
    // 60 without IVA is 72,60 with it: the same cost as today, no exception.
    await prisma.producto.update({ where: { id: chips }, data: { costo: 72.6 } });
    await prisma.productoProveedor.create({
      data: {
        businessId: shop.id,
        productoId: chips,
        proveedorId: supplierId,
        codigoProveedor: 'T-90',
      },
    });

    fake = createServer((req, res) => {
      void (async () => {
        for await (const _chunk of req) void _chunk;
        calls += 1;
        if (failing) {
          res.writeHead(500, { 'content-type': 'application/json' });
          res.end(
            JSON.stringify({ type: 'error', error: { type: 'api_error', message: 'caído' } }),
          );
          return;
        }
        const text = JSON.stringify({
          legible: true,
          preciosSinIva: true,
          total: 1210,
          impuestosInternos: null,
          percepciones: null,
          encabezado: {
            tipo: 'FACTURA',
            letra: 'A',
            puntoVenta: 8,
            numero: 900001,
            fecha: '2026-12-20',
            vencimiento: null,
            cuitEmisor: supplierCuit,
            nombreEmisor: `Distribuidora Fargo ${suffix} SRL`,
            cuitReceptor: shopCuit,
            cae: null,
          },
          renglones: [
            {
              codigo: 'T-90',
              descripcion: 'TAKIS FUEGO 56GR',
              cantidadTexto: '10',
              cantidad: 10,
              precioUnitario: 60,
              alicuotaIva: 21,
              importe: 600,
            },
            {
              codigo: null,
              descripcion: 'Galletitas surtidas',
              cantidadTexto: '5',
              cantidad: 5,
              precioUnitario: 80,
              alicuotaIva: 21,
              importe: 400,
            },
          ],
        });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            id: 'msg_test',
            type: 'message',
            role: 'assistant',
            model: 'claude-haiku-5-5',
            content: [{ type: 'text', text }],
            stop_reason: 'end_turn',
            stop_sequence: null,
            usage: { input_tokens: 1800, output_tokens: 420 },
          }),
        );
      })();
    });
    await new Promise<void>((done) => fake.listen(0, '127.0.0.1', done));
    server = spawnApi({
      PORT,
      CATALOG_STORAGE_DIR: storage,
      AI_PROVIDER: 'anthropic',
      AI_MODEL: 'claude-haiku-5-5',
      AI_TIMEOUT_MS: '1500',
      ANTHROPIC_API_KEY: 'clave-falsa-de-prueba',
      ANTHROPIC_BASE_URL: `http://127.0.0.1:${(fake.address() as AddressInfo).port}`,
      NO_PROXY: '127.0.0.1,localhost',
    });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await new Promise((done) => fake?.close(done));
    const companies = [shop.id, other.id];
    await prisma.bandejaDocumento.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.lecturaIA.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.documentoProveedorAdjunto.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.documentoProveedorCompra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.documentoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.movimientoStock.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.recepcionCompra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.compraItem.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.compra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.productoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.formatoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.proveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    const staff = [owner.usuarioId, stranger.usuarioId];
    await prisma.user.deleteMany({ where: { usuarioId: { in: staff } } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: staff } } });
    await prisma.usuario.deleteMany({ where: { id: { in: staff } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
    rmSync(storage, { recursive: true, force: true });
  });

  it('DG-01: with the AI off the photo is kept and the failure keeps its reason', async () => {
    const res = await upload();
    expect(res.body).toMatchObject({ estado: 'LEYENDO', hojas: 1, excepciones: [] });
    const done = await settled(res.body.id);
    expect(done.estado).toBe('FALLO');
    expect(done.motivo).toMatch(/IA/);
    expect(calls).toBe(0);
    const sheet = await as(owner, 'get', `/compras/bandeja/${res.body.id}/hojas/0`).expect(200);
    expect(Buffer.compare(sheet.body as Buffer, jpeg)).toBe(0);
  });

  it('DG-02: read again, it shows only its exceptions', async () => {
    await as(owner, 'put', '/negocio/ia').send({ habilitada: true }).expect(200);
    const [failed] = (await as(owner, 'get', '/compras/bandeja').expect(200)).body;
    await as(owner, 'post', `/compras/bandeja/${failed.id}/leer`).expect(202);
    const done = await settled(failed.id);
    expect(done).toMatchObject({
      estado: 'POR_REVISAR',
      motivo: null,
      resumen: {
        proveedor: `Fargo ${suffix}`,
        letra: 'A',
        puntoVenta: 8,
        numero: 900001,
        total: 1210,
        renglones: 2,
      },
      excepciones: ['Un renglón sin producto.'],
    });
    expect(done.lectura.renglones[0].producto).toMatchObject({ id: chips });
    // Only a failed reading is read again.
    await as(owner, 'post', `/compras/bandeja/${failed.id}/leer`).expect(409);
  });

  it('DG-03: a provider error is kept as a failure, and the photo stays', async () => {
    failing = true;
    const res = await upload();
    const done = await settled(res.body.id);
    failing = false;
    expect(done.estado).toBe('FALLO');
    expect(done.motivo).toBeTruthy();
    expect(done.hojas).toBe(1);
  });

  it('DG-04: on hold it needs a reason, and adds no stock or debt', async () => {
    const failed = (await as(owner, 'get', '/compras/bandeja').expect(200)).body.find(
      (i: { estado: string }) => i.estado === 'FALLO',
    );
    await as(owner, 'post', `/compras/bandeja/${failed.id}/espera`)
      .send({ nota: '  ' })
      .expect(400);
    const held = await as(owner, 'post', `/compras/bandeja/${failed.id}/espera`)
      .send({ nota: 'Factura a nombre de otro: la ve el dueño' })
      .expect(200);
    expect(held.body).toMatchObject({
      estado: 'EN_ESPERA',
      motivo: 'Factura a nombre de otro: la ve el dueño',
    });
    expect(await prisma.documentoProveedor.count({ where: { businessId: shop.id } })).toBe(0);
    expect(await prisma.compra.count({ where: { businessId: shop.id } })).toBe(0);
    expect(await prisma.recepcionCompra.count({ where: { businessId: shop.id } })).toBe(0);
  });

  it('DG-05: another Business never sees it', async () => {
    const [item] = (await as(owner, 'get', '/compras/bandeja').expect(200)).body;
    expect((await as(stranger, 'get', '/compras/bandeja').expect(200)).body).toEqual([]);
    await as(stranger, 'get', `/compras/bandeja/${item.id}`).expect(404);
    await as(stranger, 'get', `/compras/bandeja/${item.id}/hojas/0`).expect(404);
    await as(stranger, 'post', `/compras/bandeja/${item.id}/descartar`).expect(404);
  });

  it('DG-06: the load takes it out of the tray with its photo, once', async () => {
    const read = (await as(owner, 'get', '/compras/bandeja').expect(200)).body.find(
      (i: { estado: string }) => i.estado === 'POR_REVISAR',
    );
    const body = {
      tipo: 'FACTURA',
      letra: 'A',
      puntoVenta: 8,
      numero: 900001,
      fecha: '2026-12-20',
      importe: 726,
      preciosSinIva: true,
      bandejaId: read.id,
      renglones: [
        {
          productoId: chips,
          codigoProveedor: 'T-90',
          cantidad: 10,
          costoUnitario: 60,
          alicuotaIva: 21,
          recibido: 10,
        },
      ],
    };
    const loaded = await as(owner, 'post', `/proveedores/${supplierId}/documentos/cargar`)
      .send(body)
      .expect(201);
    const item = await prisma.bandejaDocumento.findUniqueOrThrow({ where: { id: read.id } });
    expect(item).toMatchObject({ estado: 'CARGADO', documentoId: loaded.body.documento.id });
    const [sheet] = item.hojas as Array<{ storageKey: string }>;
    const attached = await prisma.documentoProveedorAdjunto.findMany({
      where: { documentoId: loaded.body.documento.id },
    });
    expect(attached.map((a) => a.storageKey)).toEqual([sheet.storageKey]);
    const left = (await as(owner, 'get', '/compras/bandeja').expect(200)).body;
    expect(left.map((i: { id: string }) => i.id)).not.toContain(read.id);
    // The same tray document cannot be loaded twice, and the second load leaves nothing behind.
    await as(owner, 'post', `/proveedores/${supplierId}/documentos/cargar`)
      .send({ ...body, numero: 900002 })
      .expect(409);
    expect(await prisma.documentoProveedor.count({ where: { businessId: shop.id } })).toBe(1);
  });

  it('DG-07: discarded, it leaves the tray', async () => {
    const [held] = (await as(owner, 'get', '/compras/bandeja').expect(200)).body;
    await as(owner, 'post', `/compras/bandeja/${held.id}/descartar`).expect(200);
    expect((await as(owner, 'get', '/compras/bandeja').expect(200)).body).toEqual([]);
  });
});
