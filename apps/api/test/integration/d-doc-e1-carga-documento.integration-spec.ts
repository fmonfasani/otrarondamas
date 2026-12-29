import type { ChildProcess } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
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

/**
 * SSD-PROC-DOC-001 stage E1 (D-DOC-05, 06, 08, 09, 12, 13; Owner 2026-12-28), end to end against
 * the real API and database: the ARCA QR gives the header and the supplier, the lines match by the
 * supplier's code only inside that supplier, one confirmation creates the order, receives what
 * arrived and records the document (a shortage lowers what is owed), the code is remembered for the
 * next document, the same number is refused, and the photo stays private to the Business.
 */
describe('D-DOC E1 — carga de un documento del proveedor en un paso', () => {
  const PORT = '3517';
  const BASE = `http://127.0.0.1:${PORT}`;
  const CUIT = '30712345674';
  const storage = mkdtempSync(path.join(tmpdir(), 'd-doc-e1-'));
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let shop: { id: string };
  let other: { id: string };
  let owner: { usuarioId: string; auth: string };
  let supplierId: string;
  let otherSupplierId: string;
  let chips: string;
  let soda: string;

  const api = (method: 'get' | 'post', url: string) =>
    request(BASE)[method](url).set('Authorization', owner.auth);

  const qr = (numero: number, importe: number) =>
    `https://www.afip.gob.ar/fe/qr/?p=${Buffer.from(
      JSON.stringify({
        ver: 1,
        fecha: '2026-12-20',
        cuit: Number(CUIT),
        ptoVta: 8,
        tipoCmp: 1,
        nroCmp: numero,
        importe,
        moneda: 'PES',
        ctz: 1,
        tipoDocRec: 80,
        nroDocRec: 20111111112,
        tipoCodAut: 'E',
        codAut: 76123456789012,
      }),
    ).toString('base64')}`;

  const load = (numero: number, renglones: unknown[], extra: Record<string, unknown> = {}) =>
    api('post', `/proveedores/${supplierId}/documentos/cargar`).send({
      tipo: 'FACTURA',
      letra: 'A',
      puntoVenta: 8,
      numero,
      fecha: '2026-12-20',
      importe: 1000,
      renglones,
      ...extra,
    });

  const stock = async (productoId: string) =>
    (await prisma.lote.findMany({ where: { productoId } })).reduce(
      (sum, l) => sum + Number(l.cantidad),
      0,
    );

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    [shop, other] = await Promise.all(
      ['a', 'b'].map((tag) =>
        prisma.empresa.create({
          data: {
            nombre: `D-DOC-E1 ${tag} ${suffix}`,
            slug: `d-doc-e1-${tag}-${suffix}`,
            configuracion: {},
          },
          select: { id: true },
        }),
      ),
    );
    const email = `d-doc-e1-owner-${suffix}@example.test`;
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
        data: { businessId: shop.id, nombre: `Fargo ${suffix}`, cuit: CUIT, plazoPagoDias: 15 },
        select: { id: true },
      })
    ).id;
    otherSupplierId = (
      await prisma.proveedor.create({
        data: { businessId: shop.id, nombre: `Otro ${suffix}` },
        select: { id: true },
      })
    ).id;
    // Another Business with the same supplier CUIT: never found from this one.
    await prisma.proveedor.create({
      data: { businessId: other.id, nombre: `Fargo ajeno ${suffix}`, cuit: CUIT },
    });
    chips = (await createStoreProduct(prisma, shop.id, 'DOCE1', 'C', suffix)).id;
    soda = (await createStoreProduct(prisma, shop.id, 'DOCE1', 'S', suffix)).id;
    await prisma.producto.update({
      where: { id: chips },
      data: { nombre: `Papas Takis Fuego ${suffix}` },
    });
    // The other supplier calls a different product «T-90»: it must not match for Fargo.
    await prisma.productoProveedor.create({
      data: {
        businessId: shop.id,
        productoId: soda,
        proveedorId: otherSupplierId,
        codigoProveedor: 'T-90',
      },
    });

    server = spawnApi({ PORT, CATALOG_STORAGE_DIR: storage });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [shop.id, other.id];
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.documentoProveedorAdjunto.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.documentoProveedorCompra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.documentoProveedorIva.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.documentoProveedorPercepcion.deleteMany({
      where: { businessId: { in: companies } },
    });
    await prisma.documentoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.movimientoStock.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.recepcionCompra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.compraItem.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.compra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.productoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.formatoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.proveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.legajo.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: owner.usuarioId } });
    await prisma.usuario.deleteMany({ where: { id: owner.usuarioId } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
    rmSync(storage, { recursive: true, force: true });
  });

  it('DL-01: the ARCA QR gives the header and this Business’s supplier by CUIT (D-DOC-05)', async () => {
    const res = await api('post', '/compras/documentos/qr')
      .send({ texto: qr(501, 1000) })
      .expect(200);
    expect(res.body.encabezado).toMatchObject({
      cuit: CUIT,
      tipo: 'FACTURA',
      letra: 'A',
      puntoVenta: 8,
      numero: 501,
      importe: 1000,
    });
    expect(res.body.proveedor).toMatchObject({ id: supplierId });
    expect(res.body.repetido).toBeNull();
    const bad = await api('post', '/compras/documentos/qr')
      .send({ texto: 'https://example.com/hola' })
      .expect(400);
    expect(bad.body.code).toBe('DOC_QR_INVALIDO');
  });

  it('DL-02: a supplier code of another supplier does not match; by name it only suggests (BR-DOC-003/004)', async () => {
    const res = await api('post', `/proveedores/${supplierId}/documentos/emparejar`)
      .send({ renglones: [{ codigo: 'T-90', descripcion: 'Takis Fuego 56 gr' }] })
      .expect(200);
    expect(res.body[0].producto).toBeNull();
    expect(res.body[0].sugerencias.map((p: { id: string }) => p.id)).toContain(chips);
  });

  it('DL-03: with no order, one confirmation creates it issued, receives what came and fixes the debt minus the shortage (D-DOC-08/09)', async () => {
    const before = await stock(chips);
    const res = await load(501, [
      { productoId: chips, codigoProveedor: 'T-90', cantidad: 10, costoUnitario: 60, recibido: 10 },
      { productoId: soda, cantidad: 4, costoUnitario: 100, recibido: 2 },
    ]).expect(201);
    expect(res.body.compra.estado).toBe('RECEPCION_PARCIAL');
    expect(res.body.compra.numero).toEqual(expect.any(Number));
    expect(Number(res.body.faltante)).toBe(200);
    // 1000 invoiced, 200 did not arrive: 800 owed.
    expect(Number(res.body.compra.saldo)).toBe(800);
    expect(res.body.documento.motivo).toContain('No llegó mercadería por $200.00');
    expect(await stock(chips)).toBe(before + 10);
    const actions = (
      await prisma.auditLog.findMany({
        where: { businessId: shop.id, entidadId: res.body.compra.id },
      })
    ).map((a) => a.accion);
    expect(actions).toEqual(expect.arrayContaining(['COMPRA_CREADA', 'COMPRA_EMITIDA']));
    const reception = await prisma.recepcionCompra.findFirstOrThrow({
      where: { compraId: res.body.compra.id },
    });
    expect(
      await prisma.auditLog.count({
        where: { entidadId: reception.id, accion: 'COMPRA_RECIBIDA' },
      }),
    ).toBe(1);
  });

  it('DL-04: the next document of the same supplier matches by the code it learned (BR-DOC-009)', async () => {
    const res = await api('post', `/proveedores/${supplierId}/documentos/emparejar`)
      .send({ renglones: [{ codigo: 't-90' }] })
      .expect(200);
    expect(res.body[0]).toMatchObject({ producto: { id: chips }, via: 'CODIGO_PROVEEDOR' });
    // The other supplier still calls «T-90» its own product.
    const theirs = await api('post', `/proveedores/${otherSupplierId}/documentos/emparejar`)
      .send({ renglones: [{ codigo: 'T-90' }] })
      .expect(200);
    expect(theirs.body[0].producto.id).toBe(soda);
  });

  it('DL-05: the same number again is refused and nothing changes (D-DOC-13)', async () => {
    const before = await stock(chips);
    const res = await load(
      501,
      [{ productoId: chips, cantidad: 1, costoUnitario: 60, recibido: 1 }],
      { importe: 60 },
    ).expect(409);
    expect(res.body.code).toBe('DOCUMENT_NUMBER_DUPLICATE');
    expect(await stock(chips)).toBe(before);
    const read = await api('post', '/compras/documentos/qr')
      .send({ texto: qr(501, 1000) })
      .expect(200);
    expect(read.body.repetido).not.toBeNull();
  });

  it('DL-06: with an order, the document completes it: an extra product is added and it ends received', async () => {
    const created = await api('post', '/compras')
      .send({
        proveedorId: supplierId,
        items: [{ productoId: chips, cantidadPedida: 5, costoUnitario: 60 }],
      })
      .expect(201);
    await api('post', `/compras/${created.body.id}/emitir`).expect(200);
    const res = await load(
      502,
      [
        { productoId: chips, cantidad: 5, costoUnitario: 60, recibido: 5 },
        { productoId: soda, cantidad: 1, costoUnitario: 100, recibido: 1 },
      ],
      { compraId: created.body.id, importe: 400 },
    ).expect(201);
    expect(res.body.compra).toMatchObject({ id: created.body.id, estado: 'RECIBIDA' });
    expect(Number(res.body.compra.saldo)).toBe(400);
    const items = await prisma.compraItem.findMany({ where: { compraId: created.body.id } });
    const byText = (a: string, b: string) => a.localeCompare(b);
    expect(items.map((i) => i.productoId).sort(byText)).toEqual([chips, soda].sort(byText));
  });

  it('DL-07: what arrived cannot exceed what was invoiced, and an order of another supplier is not found', async () => {
    await load(503, [{ productoId: chips, cantidad: 1, costoUnitario: 60, recibido: 2 }], {
      importe: 60,
    }).expect(400);
    const theirs = await api('post', '/compras')
      .send({
        proveedorId: otherSupplierId,
        items: [{ productoId: chips, cantidadPedida: 1, costoUnitario: 60 }],
      })
      .expect(201);
    await api('post', `/compras/${theirs.body.id}/emitir`).expect(200);
    await load(503, [{ productoId: chips, cantidad: 1, costoUnitario: 60, recibido: 1 }], {
      importe: 60,
      compraId: theirs.body.id,
    }).expect(404);
  });

  it('DL-08: the photo is kept private with the document, and the same photo again says where it is (D-DOC-12/13)', async () => {
    const docs = await api('get', '/compras/documentos').expect(200);
    const [first, second] = docs.body.filter(
      (d: { proveedorId: string }) => d.proveedorId === supplierId,
    );
    const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 7)]);
    const up = await api('post', `/proveedores/${supplierId}/documentos/${first.id}/hojas`)
      .attach('archivo', jpeg, 'factura.jpg')
      .expect(201);
    expect(up.body).toMatchObject({ orden: 0, mimeType: 'image/jpeg', repetidaEn: null });
    const again = await api('post', `/proveedores/${supplierId}/documentos/${second.id}/hojas`)
      .attach('archivo', jpeg, 'factura.jpg')
      .expect(201);
    expect(again.body.repetidaEn).toContain(String(first.numero).padStart(8, '0'));
    const file = await api(
      'get',
      `/proveedores/${supplierId}/documentos/${first.id}/hojas/${up.body.id}`,
    ).expect(200);
    expect(file.headers['cache-control']).toContain('private');
    expect(readdirSync(path.join(storage, shop.id, 'documentos'))).toHaveLength(2);
    await api('post', `/proveedores/${supplierId}/documentos/${first.id}/hojas`)
      .attach('archivo', Buffer.from('hola, no soy una foto'), 'x.txt')
      .expect(400);
    // Under another supplier the document is not found.
    await api('get', `/proveedores/${otherSupplierId}/documentos/${first.id}/hojas`).expect(404);
  });

  it('DL-09: a product made from the document stays unpublished and waits in «Nuevos para revisar» (D-DOC-10)', async () => {
    const chain = await prisma.producto.findUniqueOrThrow({
      where: { id: chips },
      select: { familiaId: true, subfamiliaId: true, tipoId: true, subtipoId: true },
    });
    const made = await api('post', '/catalogo/productos/alta-rapida')
      .send({
        claveIdempotencia: '8f6f0b8e-1d7a-4c51-9b51-0f3a2f8d1e11',
        nombre: `Takis Original ${suffix}`,
        ...chain,
        unidadBase: 'UNIDAD',
        costo: 70,
        precioMinorista: 120,
        publicado: true,
        crearQr: false,
        desdeDocumento: true,
      })
      .expect(201);
    const id = made.body.producto.id as string;
    expect(made.body.producto).toMatchObject({ publicado: false, revisarDesdeDocumento: true });
    const list = await api('get', '/catalogo/productos/para-revisar').expect(200);
    expect(list.body.map((p: { id: string }) => p.id)).toContain(id);
    await api('post', `/catalogo/productos/${id}/revisado`).expect(200);
    const after = await api('get', '/catalogo/productos/para-revisar').expect(200);
    expect(after.body.map((p: { id: string }) => p.id)).not.toContain(id);
    expect(
      await prisma.auditLog.count({ where: { entidadId: id, accion: 'PRODUCTO_CREADO' } }),
    ).toBe(1);
  });

  it('DL-10: prices printed without IVA are kept with IVA for a monotributista, net for an RI (D-DOC-03)', async () => {
    const settings = await api('get', '/compras/documentos/configuracion').expect(200);
    expect(settings.body).toEqual({ costoCon: 'CON_IVA' });
    const line = {
      productoId: soda,
      cantidad: 2,
      costoUnitario: 100,
      alicuotaIva: 21,
      recibido: 1,
    };
    const res = await load(601, [line], { importe: 242, preciosSinIva: true }).expect(201);
    // One of two did not arrive: 121 with IVA less owed.
    expect(Number(res.body.faltante)).toBe(121);
    expect(Number(res.body.compra.saldo)).toBe(121);
    const item = await prisma.compraItem.findFirstOrThrow({
      where: { compraId: res.body.compra.id },
    });
    expect(Number(item.costoUnitario)).toBe(121);

    await prisma.legajo.create({
      data: {
        businessId: shop.id,
        usuarioId: owner.usuarioId,
        condicionIva: 'Responsable Inscripto',
      },
    });
    expect((await api('get', '/compras/documentos/configuracion').expect(200)).body).toEqual({
      costoCon: 'NETO',
    });
    const net = await load(602, [line], { importe: 242, preciosSinIva: true }).expect(201);
    const netItem = await prisma.compraItem.findFirstOrThrow({
      where: { compraId: net.body.compra.id },
    });
    expect(Number(netItem.costoUnitario)).toBe(100);
    expect(Number(net.body.compra.saldo)).toBe(121);
  });

  it('DL-11: internal taxes go into the cost outside the IVA; perceptions only into the debt, with their reason', async () => {
    // The business is an RI since DL-10: the cost is net plus the internal taxes.
    const line = {
      productoId: soda,
      cantidad: 2,
      costoUnitario: 100,
      alicuotaIva: 21,
      impuestoInterno: 10,
      recibido: 2,
    };
    const res = await load(603, [line], {
      importe: 267,
      preciosSinIva: true,
      impuestosInternos: 20,
      percepciones: 5,
      cae: '76123456789012',
      caeVencimiento: '2026-12-17',
    }).expect(201);
    const item = await prisma.compraItem.findFirstOrThrow({
      where: { compraId: res.body.compra.id },
    });
    expect(Number(item.costoUnitario)).toBe(110);
    expect(Number(res.body.compra.saldo)).toBe(267);
    const doc = await prisma.documentoProveedor.findFirstOrThrow({
      where: { businessId: shop.id, puntoVenta: 8, numero: 603 },
    });
    expect(Number(doc.impuestosInternos)).toBe(20);
    expect(Number(doc.percepciones)).toBe(5);
    expect(doc.caeVencimiento?.toISOString().slice(0, 10)).toBe('2026-12-17');
    expect(doc.motivo).toContain('Percepciones por $5.00');
  });
  it('DL-12: a document made out to another CUIT loads, marked with that reason (plan v2 stage A)', async () => {
    // A valid CUIT of this run's Business (the CUIT is unique among businesses).
    const ten = `20${String(suffix).slice(-8)}`;
    const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
    const rest = 11 - (weights.reduce((acc, w, i) => acc + w * Number(ten[i]), 0) % 11);
    const own = `${ten}${rest === 11 ? 0 : rest === 10 ? 9 : rest}`;
    await prisma.empresa.update({ where: { id: shop.id }, data: { cuit: own } });

    const read = await api('post', '/compras/documentos/qr')
      .send({ texto: qr(604, 1000) })
      .expect(200);
    expect(read.body.receptor).toBe('OTRO');

    // The business is an RI since DL-10: the IVA explains the amount (DL-13).
    const line = {
      productoId: soda,
      cantidad: 1,
      costoUnitario: 100,
      alicuotaIva: 21,
      recibido: 1,
    };
    const doc = (numero: number) =>
      prisma.documentoProveedor.findFirstOrThrow({
        where: { businessId: shop.id, puntoVenta: 8, numero },
      });
    const total = { importe: 121, preciosSinIva: true };
    await load(604, [line], { ...total, cuitReceptor: '20111111112' }).expect(201);
    await load(605, [line], { ...total, cuitReceptor: own }).expect(201);
    await load(606, [line], total).expect(201);
    // The mark goes to the notes, apart from the reason of a difference in the amount.
    expect(await doc(604)).toMatchObject({
      notas: 'A nombre de otro CUIT (20111111112)',
      motivo: 'IVA por $21.00 (crédito fiscal, fuera del costo)',
    });
    expect([(await doc(605)).notas, (await doc(606)).notas]).toEqual([null, null]);
  });

  it('DL-13: an RI loads an invoice that arrived in full with no reason of its own: the IVA is it (D-DOC-03)', async () => {
    // The business is an RI since DL-10: the cost is net and the document charges the IVA too.
    const line = {
      productoId: soda,
      cantidad: 1,
      costoUnitario: 100,
      alicuotaIva: 21,
      recibido: 1,
    };
    await load(701, [line], { importe: 121, preciosSinIva: true }).expect(201);
    const doc = await prisma.documentoProveedor.findFirstOrThrow({
      where: { businessId: shop.id, puntoVenta: 8, numero: 701 },
    });
    expect(doc.motivo).toBe('IVA por $21.00 (crédito fiscal, fuera del costo)');
    // A difference the IVA does not explain still asks for the reason.
    const off = await load(702, [line], { importe: 150, preciosSinIva: true }).expect(400);
    expect(off.body.code).toBe('DOCUMENT_ADJUSTMENT_REASON_REQUIRED');
  });

  it('DL-14: a first invoice makes its supplier from the issuer CUIT; again, it is the same one (plan v2 stage B)', async () => {
    // Valid CUITs of this run (a CUIT is unique among suppliers of a business, and businesses).
    const cuitOf = (prefix: string) => {
      const ten = `${prefix}${String(suffix).slice(-8)}`;
      const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
      const rest = 11 - (weights.reduce((acc, w, i) => acc + w * Number(ten[i]), 0) % 11);
      return `${ten}${rest === 11 ? 0 : rest === 10 ? 9 : rest}`;
    };
    const [newcomer, nameless, own] = [cuitOf('30'), cuitOf('33'), cuitOf('20')];
    const made = await api('post', '/compras/documentos/proveedor')
      .send({ cuit: newcomer, nombre: 'Distribuidora Nueva SRL' })
      .expect(200);
    // This server has no ARCA certificate: the name read on the invoice, with a warning.
    expect(made.body).toMatchObject({
      creado: true,
      arca: 'unavailable',
      proveedor: { nombre: 'Distribuidora Nueva SRL', activo: true },
    });
    expect(made.body.avisos).toHaveLength(1);
    const saved = await prisma.proveedor.findFirstOrThrow({
      where: { id: made.body.proveedor.id },
    });
    expect(saved).toMatchObject({ businessId: shop.id, cuit: newcomer });

    const again = await api('post', '/compras/documentos/proveedor')
      .send({ cuit: newcomer })
      .expect(200);
    expect(again.body).toMatchObject({ creado: false, proveedor: { id: made.body.proveedor.id } });

    const noName = await api('post', '/compras/documentos/proveedor')
      .send({ cuit: nameless })
      .expect(400);
    expect(noName.body.code).toBe('DOC_PROVEEDOR_SIN_NOMBRE');

    await prisma.empresa.update({ where: { id: shop.id }, data: { cuit: own } });
    const mine = await api('post', '/compras/documentos/proveedor')
      .send({ cuit: own, nombre: 'Yo' })
      .expect(400);
    expect(mine.body.code).toBe('DOC_CUIT_PROPIO');
    await prisma.empresa.update({ where: { id: shop.id }, data: { cuit: null } });
  });

  it('DL-15: a line without code is matched next time by the description it was confirmed with; a code printed as another product warns (plan v2 stage D)', async () => {
    const line = { cantidad: 1, costoUnitario: 100, recibido: 1 };
    await load(
      801,
      [{ ...line, productoId: soda, descripcionProveedor: 'Gaseosa  Colá 2,25 Lts' }],
      {
        importe: 100,
        motivo: 'Prueba',
      },
    ).expect(201);
    const link = await prisma.productoProveedor.findFirstOrThrow({
      where: { productoId: soda, proveedorId: supplierId },
    });
    expect(link.descripcionProveedor).toBe('GASEOSA COLA 2,25 LTS');

    await load(
      802,
      [
        {
          ...line,
          productoId: chips,
          codigoProveedor: 'T-90',
          descripcionProveedor: 'Takis Fuego 56 gr',
        },
      ],
      { importe: 100, motivo: 'Prueba' },
    ).expect(201);

    const res = await api('post', `/proveedores/${supplierId}/documentos/emparejar`)
      .send({
        renglones: [
          { descripcion: 'gaseosa cola 2,25 lts' },
          { codigo: 'T-90', descripcion: 'Alfajor Triple Blanco' },
          { codigo: 'T-90', descripcion: 'TAKIS FUEGO x12' },
        ],
      })
      .expect(200);
    expect(res.body[0]).toMatchObject({
      producto: { id: soda },
      via: 'DESCRIPCION_PROVEEDOR',
      aviso: null,
    });
    expect(res.body[1]).toMatchObject({ producto: { id: chips }, via: 'CODIGO_PROVEEDOR' });
    expect(res.body[1].aviso).toContain('TAKIS FUEGO 56 GR');
    expect(res.body[2].aviso).toBeNull();
    // Another supplier's documents learned nothing from these.
    const theirs = await api('post', `/proveedores/${otherSupplierId}/documentos/emparejar`)
      .send({ renglones: [{ descripcion: 'Gaseosa Cola 2,25 Lts' }] })
      .expect(200);
    expect(theirs.body[0].via).toBeNull();
  });

  it('DL-16: a line read in a box the product has as a presentation teaches this supplier its box; one chosen by hand is kept (plan v2 stage D)', async () => {
    const box = await prisma.presentacion.create({
      data: { businessId: shop.id, productoId: chips, nombre: 'Caja x12', factorConversion: 12 },
    });
    await load(
      803,
      [
        {
          productoId: chips,
          cantidad: 24,
          costoUnitario: 10,
          recibido: 24,
          cantidadTexto: '2',
          porBulto: 12,
        },
      ],
      { importe: 240, motivo: 'Prueba' },
    ).expect(201);
    const link = await prisma.productoProveedor.findFirstOrThrow({
      where: { productoId: chips, proveedorId: supplierId },
    });
    expect(link.presentacionId).toBe(box.id);

    const other = await prisma.presentacion.create({
      data: { businessId: shop.id, productoId: chips, nombre: 'Pack x6', factorConversion: 6 },
    });
    await load(
      804,
      [
        {
          productoId: chips,
          cantidad: 6,
          costoUnitario: 10,
          recibido: 6,
          cantidadTexto: '1',
          porBulto: 6,
        },
      ],
      { importe: 60, motivo: 'Prueba' },
    ).expect(201);
    const again = await prisma.productoProveedor.findFirstOrThrow({ where: { id: link.id } });
    expect(again.presentacionId).toBe(box.id);
    expect(other.id).not.toBe(box.id);
  });

  it('DL-17: the foot is kept by IVA rate, untaxed, exempt and perceptions by kind (plan v2 stage E)', async () => {
    const line = { productoId: soda, cantidad: 1, costoUnitario: 100, recibido: 1 };
    const foot = {
      importe: 1312.5,
      motivo: 'Prueba',
      ivas: [
        { alicuota: 21, neto: 1000, iva: 210 },
        { alicuota: 10.5, neto: 20, iva: 2.1 },
      ],
      netoNoGravado: 5,
      exento: 10,
      percepcionesDetalle: [
        { tipo: 'IIBB', jurisdiccion: 'Buenos Aires', importe: 35.4 },
        { tipo: 'IVA', importe: 30 },
      ],
    };
    const res = await load(901, [line], foot).expect(201);
    const doc = await prisma.documentoProveedor.findUniqueOrThrow({
      where: { id: res.body.documento.id },
      include: { DocumentoProveedorIva: true, DocumentoProveedorPercepcion: true },
    });
    expect(Number(doc.percepciones)).toBeCloseTo(65.4, 2);
    expect(doc.motivo).toContain('Percepciones por $65.40');
    expect(Number(doc.netoNoGravado)).toBe(5);
    expect(Number(doc.exento)).toBe(10);
    expect(
      doc.DocumentoProveedorIva.map((r) => [Number(r.alicuotaPorcentaje), Number(r.iva)]).sort(),
    ).toEqual([
      [10.5, 2.1],
      [21, 210],
    ]);
    expect(doc.DocumentoProveedorPercepcion).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          tipo: 'IIBB',
          jurisdiccion: 'Buenos Aires',
          businessId: shop.id,
        }),
        expect.objectContaining({ tipo: 'IVA', jurisdiccion: null }),
      ]),
    );
    const listed = await api('get', `/proveedores/${supplierId}/documentos`).expect(200);
    const mine = listed.body.find((d: { id: string }) => d.id === doc.id);
    expect(mine.pie.ivas[0]).toMatchObject({ alicuota: 21 });
    expect(mine.pie.percepcionesDetalle).toHaveLength(2);

    // Nothing stops the load: both are kept, with a note to check them.
    const off = await load(902, [line], { ...foot, percepciones: 100 }).expect(201);
    const offDoc = await prisma.documentoProveedor.findUniqueOrThrow({
      where: { id: off.body.documento.id },
    });
    expect(Number(offDoc.percepciones)).toBe(100);
    expect(offDoc.notas).toContain(
      'Las percepciones por tipo suman $65.40 y el total dice $100.00',
    );
    const twice = await load(903, [line], { ...foot, ivas: [foot.ivas[0], foot.ivas[0]] }).expect(
      201,
    );
    const rows = await prisma.documentoProveedorIva.findMany({
      where: { documentoId: twice.body.documento.id },
    });
    expect(rows.map((r) => Number(r.neto))).toEqual([2000]);
  });
});
