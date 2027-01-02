import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { waitPort } from './helpers/store-catalog.fixture';

/**
 * SSD-SRC-001 stages 1 and 2. The search of the Business's products: it filters before cutting the page
 * (A5), never sees another Business, and the Vendedor does not get the cost anywhere (D-SRC-05 A).
 */
describe('SSD-SRC-001 — buscar productos', () => {
  const PORT = '3546';
  const BASE = `http://127.0.0.1:${PORT}`;
  const COST = ['costo', 'costoPromedio', 'precioSugerido'];
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let company: string;
  let other: string;
  let coca: string;
  const people: Record<string, { usuarioId: string; auth: string }> = {};

  async function person(businessId: string, role: 'OWNER' | 'VENDEDOR', key: string) {
    const email = `src-1-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId, nombre: key, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId, role, status: 'ACTIVE' },
    });
    people[key] = {
      usuarioId: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId, permisos: [] })}`,
    };
  }

  async function category(businessId: string, nombre: string) {
    const familia = await prisma.familia.create({
      data: { businessId, nombre, prefijo: nombre.slice(0, 3).toUpperCase() },
    });
    const subfamilia = await prisma.subfamilia.create({
      data: { businessId, familiaId: familia.id, nombre: 'General', prefijo: 'GEN' },
    });
    const tipo = await prisma.tipo.create({
      data: { businessId, subfamiliaId: subfamilia.id, nombre: 'General', prefijo: 'GEN' },
    });
    const subtipo = await prisma.subtipo.create({
      data: { businessId, tipoId: tipo.id, nombre: 'General', prefijo: 'GEN' },
    });
    return {
      familiaId: familia.id,
      subfamiliaId: subfamilia.id,
      tipoId: tipo.id,
      subtipoId: subtipo.id,
    };
  }

  const at = (who: string, path: string) =>
    request(BASE).get(path).set('Authorization', people[who].auth);
  const get = (who: string, path: string) => at(who, `/catalogo/productos${path}`);

  /** Stage 2: lots, an offer, an inventory and the trail of both Businesses. */
  async function stageTwo(drinks: string) {
    const biscuits = await prisma.producto.findMany({
      where: { businessId: company, nombre: { startsWith: 'Galletita' } },
      orderBy: { nombre: 'asc' },
      select: { id: true },
    });
    await prisma.producto.updateMany({
      where: { id: { in: biscuits.slice(0, 60).map((p) => p.id) } },
      data: { stockMinimo: 5 },
    });
    const DAY = 86_400_000;
    await prisma.lote.createMany({
      data: [
        ...biscuits.map((p) => ({
          businessId: company,
          productoId: p.id,
          numeroLote: '1',
          cantidad: 2,
        })),
        {
          businessId: company,
          productoId: coca,
          numeroLote: 'V',
          cantidad: 3,
          vencimiento: new Date(Date.now() + 2 * DAY),
        },
      ],
    });
    await prisma.oferta.create({
      data: {
        businessId: company,
        nombre: 'Semana de bebidas',
        tipo: 'PORCENTAJE',
        descuentoPorcentaje: 20,
        desde: new Date(Date.now() - DAY),
        hasta: new Date(Date.now() + DAY),
        familiaId: drinks,
      },
    });
    const place = { businessId: company, nombre: 'Salón SRC' };
    const ubicacion =
      (await prisma.ubicacion.findFirst({ where: { businessId: company } })) ??
      (await prisma.ubicacion.create({ data: { ...place, principal: true } }));
    const sesion = await prisma.sesionInventario.create({
      data: {
        businessId: company,
        ubicacionId: ubicacion.id,
        creadaPorId: people.owner.usuarioId,
        estado: 'APROBADA',
        aprobadaAt: new Date(),
        nota: 'Heladera',
      },
    });
    await prisma.conteoInventario.create({
      data: {
        businessId: company,
        sesionId: sesion.id,
        productoId: coca,
        cantidadContada: 3,
        cantidadTeorica: 5,
      },
    });
    const entry = { accion: 'PRODUCTO_EDITADO', entidadAfectada: 'Producto' };
    await prisma.auditLog.createMany({
      data: [
        { ...entry, businessId: company, usuarioId: people.owner.usuarioId, entidadId: coca },
        {
          ...entry,
          businessId: company,
          usuarioId: people.seller.usuarioId,
          entidadId: biscuits[0].id,
        },
        { ...entry, businessId: company, usuarioId: people.stranger.usuarioId, entidadId: coca },
        { ...entry, businessId: other, usuarioId: people.stranger.usuarioId, motivo: 'ajeno' },
      ],
    });
  }

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    const business = async (key: string) =>
      (
        await prisma.empresa.create({
          data: { nombre: `SRC ${key} ${suffix}`, slug: `src-${key}-${suffix}`, configuracion: {} },
        })
      ).id;
    company = await business('a');
    other = await business('b');
    await person(company, 'OWNER', 'owner');
    await person(company, 'VENDEDOR', 'seller');
    await person(other, 'OWNER', 'stranger');
    const drinks = await category(company, 'Bebidas');
    const snacks = await category(company, 'Snacks');
    const foreign = await category(other, 'Bebidas');
    const base = { unidadBase: 'UNIDAD' as const, costo: 100, precioMinorista: 150 };
    coca = (
      await prisma.producto.create({
        data: {
          ...base,
          ...drinks,
          businessId: company,
          nombre: 'Coca-Cola 2,25 l',
          codigoInterno: `SRC-COCA-${suffix}`,
          marca: 'Coca-Cola',
          costoPromedio: 110,
          precioSugerido: 180,
          publicado: true,
        },
      })
    ).id;
    await prisma.producto.createMany({
      data: [
        ...Array.from({ length: 70 }, (_, i) => ({
          ...base,
          ...snacks,
          businessId: company,
          nombre: `Galletita ${i}`,
          codigoInterno: `SRC-G${i}-${suffix}`,
          marca: i < 60 ? 'Terrabusi' : 'Bagley',
        })),
        {
          ...base,
          ...foreign,
          businessId: other,
          nombre: 'Coca-Cola ajena',
          codigoInterno: `SRC-X-${suffix}`,
          marca: 'Coca-Cola',
        },
      ],
    });
    const supplier = await prisma.proveedor.create({
      data: { businessId: company, nombre: 'Distribuidora Sur' },
    });
    await prisma.productoProveedor.create({
      data: {
        businessId: company,
        productoId: coca,
        proveedorId: supplier.id,
        codigoProveedor: 'DS-77',
      },
    });
    await stageTwo(drinks.familiaId);
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const where = { businessId: { in: [company, other].filter(Boolean) } };
    await prisma.auditLog.deleteMany({ where });
    await prisma.conteoInventario.deleteMany({ where });
    await prisma.sesionInventario.deleteMany({ where });
    await prisma.oferta.deleteMany({ where });
    await prisma.lote.deleteMany({ where });
    await prisma.productoProveedor.deleteMany({ where });
    await prisma.proveedor.deleteMany({ where });
    await prisma.producto.deleteMany({ where });
    await prisma.subtipo.deleteMany({ where });
    await prisma.tipo.deleteMany({ where });
    await prisma.subfamilia.deleteMany({ where });
    await prisma.familia.deleteMany({ where });
    await prisma.membership.deleteMany({ where });
    const usuarioId = { in: Object.values(people).map((p) => p.usuarioId) };
    await prisma.user.deleteMany({ where: { usuarioId } });
    await prisma.usuario.deleteMany({ where });
    await prisma.empresa.deleteMany({ where: { id: where.businessId } });
    await prisma.$disconnect();
  });

  it('finds with slips, with the options of its own Business only', async () => {
    const { body } = await get('owner', '/buscar?q=koka').expect(200);
    expect(body.total).toBe(1);
    expect(body.filas[0]).toMatchObject({
      id: coca,
      costo: '100',
      proveedores: ['Distribuidora Sur'],
    });
    expect(body.opciones.categoria.map((o: { etiqueta: string }) => o.etiqueta)).toEqual([
      'Bebidas',
      'Snacks',
    ]);
    expect(body.tarjetas).toMatchObject({ activos: 71, enTienda: 1, precioARevisar: 1 });
    expect((await get('owner', '/buscar?q=ajena').expect(200)).body.total).toBe(0);
    expect((await get('owner', '/buscar?q=DS-77').expect(200)).body.total).toBe(1);
  });

  it('filters before cutting the page and gives every id for a bulk action', async () => {
    const path = '?q=galletita&marca=terrabusi';
    const first = (await get('owner', `/buscar${path}`).expect(200)).body;
    expect([first.total, first.paginas, first.filas.length]).toEqual([60, 2, 50]);
    const second = (await get('owner', `/buscar${path}&pagina=2`).expect(200)).body;
    expect(second.filas).toHaveLength(10);
    const all = (await get('owner', `/buscar/ids${path}`).expect(200)).body;
    expect(new Set(all.ids).size).toBe(60);
    expect(all).toMatchObject({ total: 60, maximo: 500 });
    const two = (await get('owner', '/buscar?marca=terrabusi&marca=bagley').expect(200)).body;
    expect(two.total).toBe(70);
  });

  it('gives the Vendedor neither costs nor suppliers', async () => {
    const { body } = await get('seller', '/buscar?q=koka').expect(200);
    expect(body.filas[0]).toMatchObject({ id: coca, proveedores: [] });
    expect(body.tarjetas.precioARevisar).toBe(0);
    expect((await get('seller', '/buscar?q=distribuidora').expect(200)).body.total).toBe(0);
    const list = (await get('seller', '').expect(200)).body;
    const one = (await get('seller', `/${coca}`).expect(200)).body;
    for (const product of [body.filas[0], one, ...list]) {
      for (const field of COST) expect(product).not.toHaveProperty(field);
    }
    expect((await get('owner', `/${coca}`).expect(200)).body).toHaveProperty('costo');
  });

  it('D-CAT-01: «IVA sin revisar» finds the rates nobody chose, and each rate its products', async () => {
    const before = (await get('owner', '/buscar?iva=sin-revisar').expect(200)).body;
    expect([before.total, before.tarjetas.ivaSinRevisar]).toEqual([71, 71]);
    await prisma.producto.update({
      where: { id: coca },
      data: { alicuotaIva: 'IVA_10_5', alicuotaIvaRevisada: true },
    });
    const after = (await get('owner', '/buscar?iva=sin-revisar').expect(200)).body;
    expect([after.total, after.tarjetas.ivaSinRevisar]).toEqual([70, 70]);
    expect(after.filas.map((f: { id: string }) => f.id)).not.toContain(coca);
    const reduced = (await get('owner', '/buscar?iva=IVA_10_5').expect(200)).body;
    expect(reduced.filas.map((f: { id: string }) => f.id)).toEqual([coca]);
  });

  it('asks for a session', () => request(BASE).get('/catalogo/productos/buscar').expect(401));
});
