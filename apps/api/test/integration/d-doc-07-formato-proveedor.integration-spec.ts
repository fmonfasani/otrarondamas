import type { ChildProcess } from 'node:child_process';
import { createServer, type Server } from 'node:http';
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

/**
 * SSD-PROC-DOC-001 D-DOC-07 and DOC-V06, end to end: Junival writes `0.003` for 3 units and
 * `1.000` for one box of 24. The first confirmed load that tells it teaches the format; the next
 * reading turns the printed quantities into units with it (CA-V03-2); the person can set it by
 * hand, which a later load never replaces, or clear it; and another Business's supplier is never
 * reached. The AI is a local stand-in of the Messages API.
 */
describe('D-DOC-07 — cómo escribe las cantidades cada proveedor', () => {
  const PORT = '3523';
  const BASE = `http://127.0.0.1:${PORT}`;
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);
  let prisma: PrismaService;
  let server: ChildProcess;
  let fake: Server;
  /** What the provider was asked, reading by reading (plan v2 stage I). */
  const asked: string[] = [];
  let suffix: number;
  let shop: { id: string };
  let other: { id: string };
  let owner: { usuarioId: string; auth: string };
  let supplierId: string;
  let foreignSupplierId: string;
  let sausages: string;
  let cheese: string;

  const api = (method: 'get' | 'put' | 'post', url: string) =>
    request(BASE)[method](url).set('Authorization', owner.auth);
  const load = (numero: number, importe: number, renglones: unknown[]) =>
    api('post', `/proveedores/${supplierId}/documentos/cargar`).send({
      tipo: 'FACTURA',
      letra: 'A',
      puntoVenta: 5,
      numero,
      fecha: '2026-12-20',
      importe,
      renglones,
    });
  const audits = () =>
    prisma.auditLog.findMany({
      where: { businessId: shop.id, accion: 'PROVEEDOR_FORMATO' },
      orderBy: { createdAt: 'asc' },
    });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    [shop, other] = await Promise.all(
      ['a', 'b'].map((tag) =>
        prisma.empresa.create({
          data: {
            nombre: `D-DOC-07 ${tag} ${suffix}`,
            slug: `d-doc-07-${tag}-${suffix}`,
            configuracion: {},
            iaHabilitada: true,
          },
          select: { id: true },
        }),
      ),
    );
    const email = `d-doc-07-owner-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: shop.id, nombre: 'owner', email, activo: true, rol: 'OWNER' },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: 'owner', usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: shop.id, role: 'OWNER', status: 'ACTIVE' },
    });
    const legacy = ['compras.gestionar', 'compras.ver', 'productos.gestionar', 'productos.ver'];
    await seedUsuarioPermissions(prisma, [usuario.id], legacy);
    owner = {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: 'owner', businessId: shop.id, permisos: legacy })}`,
    };
    supplierId = (
      await prisma.proveedor.create({
        data: { businessId: shop.id, nombre: `Junival ${suffix}` },
        select: { id: true },
      })
    ).id;
    foreignSupplierId = (
      await prisma.proveedor.create({
        data: { businessId: other.id, nombre: `Junival ajeno ${suffix}` },
        select: { id: true },
      })
    ).id;
    sausages = (await createStoreProduct(prisma, shop.id, 'DOC07', 'S', suffix)).id;
    cheese = (await createStoreProduct(prisma, shop.id, 'DOC07', 'Q', suffix)).id;
    // Junival sells the sausages in a box of 24 (F2b presentation on the supplier link).
    const box = await prisma.presentacion.create({
      data: { businessId: shop.id, productoId: sausages, nombre: 'Caja x24', factorConversion: 24 },
      select: { id: true },
    });
    await prisma.productoProveedor.create({
      data: {
        businessId: shop.id,
        productoId: sausages,
        proveedorId: supplierId,
        presentacionId: box.id,
      },
    });

    // The provider reads the next Junival invoice: 2 boxes of sausages and 5 loose cheeses.
    fake = createServer((req, res) => {
      void (async () => {
        let body = '';
        for await (const chunk of req) body += String(chunk);
        asked.push(body);
        const text = JSON.stringify({
          legible: true,
          preciosSinIva: true,
          total: 6000,
          renglones: [
            {
              codigo: 'J-1',
              descripcion: 'SALCHICHAS',
              cantidadTexto: '2.000',
              cantidad: 2,
              precioUnitario: 100,
              alicuotaIva: 21,
              importe: 4800,
            },
            {
              codigo: 'J-2',
              descripcion: 'QUESO X 500G',
              cantidadTexto: '0.005',
              cantidad: null,
              precioUnitario: 240,
              alicuotaIva: 21,
              importe: 1200,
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
      AI_PROVIDER: 'anthropic',
      AI_MODEL: 'claude-haiku-5-5',
      AI_TIMEOUT_MS: '3000',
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
    const scope = { where: { businessId: { in: companies } } };
    await prisma.lecturaIA.deleteMany(scope);
    await prisma.auditLog.deleteMany(scope);
    await prisma.formatoProveedor.deleteMany(scope);
    await prisma.documentoProveedorCompra.deleteMany(scope);
    await prisma.documentoProveedor.deleteMany(scope);
    await prisma.movimientoStock.deleteMany(scope);
    await prisma.recepcionCompra.deleteMany(scope);
    await prisma.compraItem.deleteMany(scope);
    await prisma.compra.deleteMany(scope);
    await prisma.productoProveedor.deleteMany(scope);
    await prisma.proveedor.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.legajo.deleteMany(scope);
    await prisma.user.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuario.deleteMany({ where: { id: owner.usuarioId } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('FP-01: unknown at first, and another Business’s supplier is not reached', async () => {
    expect((await api('get', `/proveedores/${supplierId}/formato`).expect(200)).body).toEqual({
      formato: null,
    });
    await api('get', `/proveedores/${foreignSupplierId}/formato`).expect(404);
    await api('put', `/proveedores/${foreignSupplierId}/formato`)
      .send({ cantidad: 'UNIDADES' })
      .expect(404);
    expect(await prisma.formatoProveedor.count({ where: { proveedorId: foreignSupplierId } })).toBe(
      0,
    );
  });

  it('FP-02: a load whose lines cannot tell teaches nothing', async () => {
    const res = await load(100, 200, [
      { productoId: cheese, cantidad: 20, costoUnitario: 10, recibido: 20, cantidadTexto: '20' },
    ]).expect(201);
    expect(res.body.formatoAprendido).toBeNull();
    expect(
      (await api('get', `/proveedores/${supplierId}/formato`).expect(200)).body.formato,
    ).toBeNull();
  });

  it('FP-03: the first load that tells it teaches boxes.units, audited (D-DOC-07)', async () => {
    const res = await load(101, 3120, [
      {
        productoId: sausages,
        codigoProveedor: 'J-1',
        cantidad: 24,
        costoUnitario: 100,
        recibido: 24,
        cantidadTexto: '1.000',
        porBulto: 24,
      },
      {
        productoId: cheese,
        codigoProveedor: 'J-2',
        cantidad: 3,
        costoUnitario: 240,
        recibido: 3,
        cantidadTexto: '0.003',
      },
    ]).expect(201);
    expect(res.body.formatoAprendido).toBe('BULTOS_PUNTO_UNIDADES');
    const { formato } = (await api('get', `/proveedores/${supplierId}/formato`).expect(200)).body;
    expect(formato).toMatchObject({ cantidad: 'BULTOS_PUNTO_UNIDADES', origen: 'APRENDIDO' });
    expect(formato.ejemplos).toEqual([
      { texto: '1.000', unidades: 24, porBulto: 24 },
      { texto: '0.003', unidades: 3, porBulto: null },
    ]);
    const [audit] = await audits();
    expect(audit).toMatchObject({ entidadAfectada: 'Proveedor', entidadId: supplierId });
    expect(audit.usuarioId).toBe(owner.usuarioId);
  });

  it('FP-04: the next reading turns 2.000 into 48 and 0.005 into 5 with it (CA-V03-2)', async () => {
    const res = await api('post', `/proveedores/${supplierId}/documentos/leer`)
      .attach('hojas', jpeg, 'factura.jpg')
      .expect(200);
    expect(res.body.formato).toEqual({ cantidad: 'BULTOS_PUNTO_UNIDADES', origen: 'APRENDIDO' });
    const [boxes, loose] = res.body.renglones;
    expect(boxes).toMatchObject({
      cantidadTexto: '2.000',
      cantidad: 48,
      cantidadIA: 2,
      porBulto: 24,
      costoUnitario: 100,
      precioPorBulto: false,
    });
    expect(boxes.producto.id).toBe(sausages);
    expect(boxes.cantidades.BULTOS_PUNTO_UNIDADES).toEqual({ bultos: 2, sueltas: 0, unidades: 48 });
    expect(boxes.cantidades.UNIDADES.unidades).toBe(2);
    expect(loose).toMatchObject({ cantidadTexto: '0.005', cantidad: 5, porBulto: null });
    expect(loose.producto.id).toBe(cheese);
  });

  it('FP-04b: the reading took what was learned of this supplier, and nothing else (plan v2 stage I)', async () => {
    const before = asked.length;
    const res = await api('post', `/proveedores/${supplierId}/documentos/leer`)
      .attach('hojas', jpeg, 'factura.jpg')
      .expect(200);
    expect(res.body.lectura.conLoAprendido).toBe(true);
    expect(asked).toHaveLength(before + 1);
    const prompt = asked[before];
    expect(prompt).toContain('Lo que ya se sabe de este proveedor');
    expect(prompt).toContain('bultos.unidades');
    expect(prompt).toContain('\\"0.003\\" = 3 unidades');
    expect(prompt).toContain('J-1');
    expect(prompt).toContain('J-2');
    // Never the Business's own data: its name, its product names or what it paid.
    expect(prompt).not.toContain(`D-DOC-07 a ${suffix}`);
    expect(prompt).not.toContain('Caja x24');
  });

  it('FP-05: set by hand it stays, a later load does not replace it, and it can be cleared (DOC-V06)', async () => {
    await api('put', `/proveedores/${supplierId}/formato`).send({ cantidad: 'MEDIO' }).expect(400);
    const set = await api('put', `/proveedores/${supplierId}/formato`)
      .send({ cantidad: 'UNIDADES' })
      .expect(200);
    expect(set.body.formato).toMatchObject({ cantidad: 'UNIDADES', origen: 'MANUAL' });
    const res = await load(102, 3120, [
      {
        productoId: sausages,
        cantidad: 24,
        costoUnitario: 100,
        recibido: 24,
        cantidadTexto: '1.000',
        porBulto: 24,
      },
      { productoId: cheese, cantidad: 3, costoUnitario: 240, recibido: 3, cantidadTexto: '0.003' },
    ]).expect(201);
    expect(res.body.formatoAprendido).toBeNull();
    expect(
      (await api('get', `/proveedores/${supplierId}/formato`).expect(200)).body.formato,
    ).toMatchObject({
      cantidad: 'UNIDADES',
      origen: 'MANUAL',
    });
    const cleared = await api('put', `/proveedores/${supplierId}/formato`)
      .send({ cantidad: null })
      .expect(200);
    expect(cleared.body.formato).toBeNull();
    const trail = await audits();
    expect(trail.map((a) => [a.valoresAnteriores, a.valoresPosteriores])).toEqual([
      [null, expect.objectContaining({ cantidad: 'BULTOS_PUNTO_UNIDADES', origen: 'APRENDIDO' })],
      [
        { cantidad: 'BULTOS_PUNTO_UNIDADES', origen: 'APRENDIDO' },
        { cantidad: 'UNIDADES', origen: 'MANUAL' },
      ],
      [{ cantidad: 'UNIDADES', origen: 'MANUAL' }, null],
    ]);
  });
});
