import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { readXlsx } from '../../src/catalog/import/xlsx';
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
        {
          accion: 'STOCK_AJUSTE',
          entidadAfectada: 'Producto',
          businessId: company,
          usuarioId: people.owner.usuarioId,
          entidadId: coca,
          motivo: 'Rotura',
        },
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

  it('Stock: «bajo mínimo» finds every product, not only the first 50 (A6)', async () => {
    const path = '/inventario/stock/buscar?q=galletita&stock=bajo';
    const { body } = await at('owner', path).expect(200);
    expect([body.total, body.paginas, body.filas.length]).toEqual([60, 2, 50]);
    expect(body.tarjetas).toMatchObject({ activos: 71, 'stock:bajo': 60, 'vencimiento:pronto': 1 });
    expect(body.filas[0]).toMatchObject({ disponible: 2, stockMinimo: 5, nivel: 'bajo' });
    const soon = (await at('owner', '/inventario/stock/buscar?vencimiento=pronto').expect(200))
      .body;
    expect(soon.filas.map((p: { productoId: string }) => p.productoId)).toEqual([coca]);
    const counted = (await at('owner', '/inventario/stock/buscar?inventario=30d').expect(200)).body;
    expect(counted.total).toBe(1);
  });

  it('Ofertas: an offer for a whole category reaches its products, also for a bulk action', async () => {
    const { body } = await at('seller', '/ofertas/productos?oferta=vigente').expect(200);
    expect(body.filas).toHaveLength(1);
    expect(body.filas[0]).toMatchObject({ id: coca, ofertas: [{ nombre: 'Semana de bebidas' }] });
    const ids = (await get('owner', '/buscar/ids?vista=ofertas&oferta=sin').expect(200)).body;
    expect(ids.total).toBe(70);
    expect(ids.ids).not.toContain(coca);
  });

  it('Precios: cost and markup, only for who may change prices, and a rule over what is filtered', async () => {
    const { body } = await at('owner', '/catalogo/precios/productos?costo=cambio').expect(200);
    expect(body.filas).toMatchObject([{ id: coca, costo: 100, precio: 150, ganancia: 50 }]);
    await at('seller', '/catalogo/precios/productos').expect(403);
    const preview = await request(BASE)
      .post('/catalogo/precios/vista-previa')
      .set('Authorization', people.owner.auth)
      .send({ modo: 'porcentaje', valor: 10, redondeo: 1, filtros: 'marca=bagley&pagina=2' })
      .expect(200);
    expect(preview.body).toMatchObject({ cambian: 10 });
    expect(preview.body.productos).toHaveLength(10);
  });

  it('Etiquetas, Inventarios and Categorías answer with the same shape', async () => {
    const labels = (await at('owner', '/catalogo/identificacion?qr=sin&q=koka').expect(200)).body;
    expect(labels.filas).toMatchObject([{ id: coca, qr: null }]);
    const counts = (await at('owner', '/inventario/sesiones?diferencias=con').expect(200)).body;
    expect(counts.filas).toMatchObject([{ nota: 'Heladera', productos: 1, conDiferencia: 1 }]);
    expect((await at('stranger', '/inventario/sesiones').expect(200)).body.total).toBe(0);
    const categories = (await at('owner', '/catalogo/jerarquia/buscar?q=snaks').expect(200)).body;
    expect(categories.filas).toMatchObject([{ nombre: 'Snacks', productos: 70 }]);
    expect(categories.tarjetas).toMatchObject({ todas: 2, sinSubcategorias: 2 });
    const photos = (await at('owner', '/catalogo/fotos').expect(200)).body;
    expect(photos.tarjetas).toMatchObject({ fotos: 0, productosSinFoto: 71 });
  });

  it('Actividad: the Owner sees everyone, the rest only their own, never another Business', async () => {
    const path = '/auditoria/mercaderia';
    const all = (await at('owner', path).expect(200)).body;
    expect(all).toMatchObject({
      total: 3,
      todo: true,
      tarjetas: { todo: 3, hoy: 3, semana: 3, mes: 3 },
    });
    const names = all.opciones.persona.map((o: { etiqueta: string; cantidad: number }) => [
      o.etiqueta,
      o.cantidad,
    ]);
    expect(names).toEqual([
      ['owner', 1],
      ['seller', 1],
      ['Wapsell', 1],
    ]);
    expect(JSON.stringify(all)).not.toContain(people.stranger.usuarioId);
    expect((await at('owner', `${path}?q=koka`).expect(200)).body.total).toBe(2);
    expect((await at('owner', `${path}?q=ajeno`).expect(200)).body.total).toBe(0);
    const own = (await at('seller', path).expect(200)).body;
    expect(own).toMatchObject({ total: 1, todo: false, opciones: { persona: [] } });
    // The filter of a person never opens what is not one's own.
    const asked = `${path}?persona=${people.owner.usuarioId}`;
    expect((await at('seller', asked).expect(200)).body.total).toBe(0);
  });

  it('D-PINV-05 B: each section has the Actividad of its topic, whatever the query asks for', async () => {
    const path = '/auditoria/inventario';
    const stock = (await at('owner', `${path}?tema=precios`).expect(200)).body;
    expect(stock).toMatchObject({ total: 1, tarjetas: { todo: 1 } });
    expect(stock.filas).toMatchObject([{ accion: 'STOCK_AJUSTE', tema: 'stock' }]);
    expect((await at('seller', path).expect(200)).body).toMatchObject({ total: 0, todo: false });
    expect((await at('stranger', path).expect(200)).body.total).toBe(0);
    const products = (await at('owner', '/auditoria/mercaderia').expect(200)).body;
    expect(products.filas.map((f: { tema: string }) => f.tema)).not.toContain('stock');
  });

  it('Exportar stock: the products of the Stock screen, the cost only for who sees it, each download recorded (INV-V07)', async () => {
    const path = '/inventario/stock/exportar';
    /** The sheet as rows of text, its titles first. */
    const download = async (who: string, query: string) => {
      const res = await at(who, `${path}${query}`)
        .buffer(true)
        .parse((r, done) => {
          const chunks: Buffer[] = [];
          r.on('data', (c: Buffer) => chunks.push(c));
          r.on('end', () => done(null, Buffer.concat(chunks)));
        })
        .expect(200);
      expect(res.headers['content-disposition']).toMatch(
        /^attachment; filename="stock-\d{4}-\d\d-\d\d\.xlsx"$/,
      );
      const [sheet] = readXlsx(res.body as Buffer);
      const titles = [...(sheet.rows.get(1)?.values() ?? [])];
      return Array.from({ length: sheet.lastRow - 1 }, (_, i) =>
        Object.fromEntries(titles.map((t, c) => [t, sheet.rows.get(i + 2)?.get(c + 1) ?? ''])),
      );
    };
    const recorded = () =>
      prisma.auditLog.findMany({
        where: { businessId: company, accion: 'STOCK_EXPORTADO' },
        orderBy: { fechaHora: 'asc' },
      });

    const all = await download('owner', '');
    expect(all).toHaveLength(71);
    const soda = all.find((r) => r.codigo_interno === `SRC-COCA-${suffix}`);
    expect(soda).toMatchObject({
      categoria: 'Bebidas',
      stock: '3',
      disponible: '3',
      costo_promedio: '110',
      valor_stock: '330',
    });
    // AC-1: the same products, in the same order, as the table with those filters.
    const low = '?q=galletita&stock=bajo';
    const table = (await at('owner', `/inventario/stock/buscar${low}`).expect(200)).body;
    const file = await download('owner', low);
    expect(file).toHaveLength(table.total);
    expect(file.slice(0, 50).map((r) => r.nombre)).toEqual(
      table.filas.map((f: { nombre: string }) => f.nombre),
    );
    // AC-2: whoever does not see the purchases gets no cost, in the file or in the preview.
    const [sold] = await download('seller', '?q=koka');
    expect(Object.keys(sold).join()).not.toMatch(/costo|valor/);
    const seen = (await at('seller', `${path}/vista-previa?q=koka`).expect(200)).body;
    expect(JSON.stringify([seen.filas, seen.tarjetas, seen.columnas])).not.toMatch(/costo|valor/i);
    // By lot.
    const [lot] = await download('owner', '?q=koka&porLote=true');
    expect(lot).toMatchObject({ numero_lote: 'V', cantidad_lote: '3', valor_lote: '330' });
    expect(lot.vencimiento).toMatch(/^\d{4}-\d\d-\d\d$/);
    // AC-3: what was asked and how many rows, never the rows.
    const log = await recorded();
    expect(log.map((e) => e.usuarioId)).toEqual([
      people.owner.usuarioId,
      people.owner.usuarioId,
      people.seller.usuarioId,
      people.owner.usuarioId,
    ]);
    expect(log[1].valoresPosteriores).toEqual({
      filtros: { q: 'galletita', stock: ['bajo'] },
      porLote: false,
      filas: 60,
    });
    // The preview is only looking: it records nothing.
    const view = (await at('owner', `${path}/vista-previa`).expect(200)).body;
    expect(view).toMatchObject({
      total: 71,
      filasArchivo: 71,
      tarjetas: { productos: 71, bajoMinimo: 60, lotesPorVencer: 1, valor: 14330 },
    });
    expect(view.filas).toHaveLength(20);
    expect(await recorded()).toHaveLength(4);
    // Another Business sees and downloads only its own.
    expect((await download('stranger', '')).map((r) => r.nombre)).toEqual(['Coca-Cola ajena']);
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
