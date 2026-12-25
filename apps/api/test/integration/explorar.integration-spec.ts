import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import {
  createStoreProduct,
  deleteStoreCompanies,
  waitPort,
} from './helpers/store-catalog.fixture';

/**
 * Marketplace, step 2 (Owner, 2026-11-26) — Wapsell's explorer: only stores that chose to appear
 * (on by default) and have something published; never the internal business; today's offers with
 * the price the store charges; the most ordered stores without their figures. Public.
 * Step 3: the search across stores forgives typos and sees only those same stores.
 * OR-B4-062: the products of every store together, as Inicio shows them.
 * OR-B4-064: how each store delivers and the stars of its delivered orders, never invented.
 */
describe('Explorar — los negocios de Wapsell', () => {
  const PORT = '3403';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  const shops: Record<string, { id: string; slug: string }> = {};
  let offered: { id: string; nombre: string };
  let ofertaId: string;
  let internal: { slug: string } | null = null;

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    const shop = async (key: string, configuracion: object) => {
      shops[key] = await prisma.empresa.create({
        data: {
          nombre: `Explorar ${key} ${suffix}`,
          slug: `explorar-${key}-${suffix}`,
          configuracion,
        },
        select: { id: true, slug: true },
      });
    };
    const at = (lat: number, lng: number) => ({
      lat,
      lng,
      zona: true,
      direccion: '',
      confirmadaAt: new Date().toISOString(),
    });
    await shop('almacen', {
      perfil: { rubro: 'Almacén', ciudad: 'Rosario' },
      negocio: { descripcion: 'De barrio' },
      ubicacion: at(-32.95, -60.66),
    });
    await shop('kiosco', {
      perfil: { rubro: 'Kiosco', ciudad: 'Córdoba' },
      ubicacion: at(-31.42, -64.18),
      envios: { envio: true, retiro: false, radioKm: 5 },
    });
    await shop('oculto', { tienda: { enExplorador: false } });
    await shop('vacio', {});
    offered = await createStoreProduct(prisma, shops.almacen.id, 'Explorar', 'A', suffix);
    const hidden = await createStoreProduct(prisma, shops.oculto.id, 'Explorar', 'B', suffix);
    await createStoreProduct(prisma, shops.kiosco.id, 'Mostrador', 'C', suffix);
    // OR-B4-062: each store names its own categories; the same name is the same category.
    for (const [key, nombre] of [
      ['almacen', `Almacén ${suffix}`],
      ['kiosco', `ALMACEN ${suffix}`],
      ['oculto', `Almacén ${suffix}`],
    ]) {
      await prisma.familia.updateMany({
        where: { businessId: shops[key].id },
        data: { nombre },
      });
    }
    // Step 3: products named as people search them.
    await prisma.producto.update({
      where: { id: offered.id },
      data: { nombre: `Yerba Explorar ${suffix}`, marca: 'Playadito' },
    });
    offered.nombre = `Yerba Explorar ${suffix}`;
    await prisma.producto.update({
      where: { id: hidden.id },
      data: { nombre: `Yerba Oculta ${suffix}` },
    });
    // The platform's internal business (only one can exist) never shows.
    internal = await prisma.empresa.findFirst({ where: { interno: true }, select: { slug: true } });
    const oferta = await prisma.oferta.create({
      data: {
        businessId: shops.almacen.id,
        nombre: 'Semana de la yerba',
        tipo: 'PORCENTAJE',
        descuentoPorcentaje: 20,
        desde: new Date(Date.now() - 3600_000),
        hasta: new Date(Date.now() + 86400_000),
      },
    });
    ofertaId = oferta.id;
    await prisma.ofertaProducto.create({
      data: { businessId: shops.almacen.id, ofertaId: oferta.id, productoId: offered.id },
    });
    // OR-B4-064: two customers rated what they got from the kiosco; nobody rated the almacén.
    const kiosco = shops.kiosco.id;
    for (const estrellas of [5, 4]) {
      const cliente = await prisma.cliente.create({
        data: { businessId: kiosco, nombre: `Cliente ${estrellas}` },
        select: { id: true },
      });
      const pedido = await prisma.pedido.create({
        data: {
          businessId: kiosco,
          clienteId: cliente.id,
          estado: 'ENTREGADO',
          canalOrigen: 'TIENDA',
          total: 1000,
        },
        select: { id: true },
      });
      await prisma.valoracionPedido.create({
        data: { businessId: kiosco, clienteId: cliente.id, pedidoId: pedido.id, estrellas },
      });
    }
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    await prisma.ofertaProducto.deleteMany({ where: { ofertaId } });
    await prisma.oferta.deleteMany({ where: { id: ofertaId } });
    await prisma.valoracionPedido.deleteMany({ where: { businessId: shops.kiosco.id } });
    await deleteStoreCompanies(
      prisma,
      Object.values(shops).map((s) => s.id),
    );
    await prisma.$disconnect();
  });

  it('shows only the stores that chose to appear and have something published', async () => {
    const res = await request(BASE).get('/explorar').expect(200);
    expect(res.headers['cache-control']).toContain('max-age=60');
    const slugs = res.body.negocios.map((n: { slug: string }) => n.slug);
    expect(slugs).toContain(shops.almacen.slug);
    expect(slugs).not.toContain(shops.oculto.slug);
    expect(slugs).not.toContain(shops.vacio.slug);
    if (internal) expect(slugs).not.toContain(internal.slug);
    const almacen = res.body.negocios.find((n: { slug: string }) => n.slug === shops.almacen.slug);
    expect(almacen).toMatchObject({
      rubro: 'Almacén',
      ciudad: 'Rosario',
      descripcion: 'De barrio',
      abiertoAhora: null,
      ofertas: 1,
    });
    // Owner 2026-12-25: every store card shows the store's own logo; without one set, the
    // card draws its initials on the default palette, never a product photo.
    expect(almacen.marca).toMatchObject({ logo: null, paleta: { id: 'naranja' } });
    expect(res.body.rubros).toContain('Almacén');
  });

  it('says how each store delivers and what its customers rated, or nothing', async () => {
    const res = await request(BASE).get('/explorar').expect(200);
    const facts = (slug: string) => {
      const found = res.body.negocios.find((n: { slug: string }) => n.slug === slug);
      return { entrega: found.entrega, valoracion: found.valoracion };
    };
    expect(facts(shops.kiosco.slug)).toEqual({
      entrega: { envio: true, retiro: false },
      valoracion: { promedio: 4.5, opiniones: 2 },
    });
    expect(facts(shops.almacen.slug)).toEqual({
      entrega: { envio: false, retiro: true },
      valoracion: null,
    });
  });

  it('carries today’s offers with the price the store charges, and never sales figures', async () => {
    const res = await request(BASE).get('/explorar').expect(200);
    const offer = res.body.carruseles.ofertas.find(
      (p: { productoId: string }) => p.productoId === offered.id,
    );
    expect(offer).toMatchObject({
      precio: '8.00',
      precioSinDescuento: '10.00',
      descuentoPorcentaje: 20,
      tienda: { slug: shops.almacen.slug },
    });
    expect(JSON.stringify(res.body)).not.toMatch(
      /"(cantidad|pedidos|vendidos|unidades|stockTotal)"/,
    );
  });

  it('searches every store forgiving typos, and never a hidden store', async () => {
    const res = await request(BASE)
      .get('/explorar/buscar')
      .query({ q: `yerva ${suffix}` })
      .expect(200);
    expect(res.headers['cache-control']).toContain('max-age=60');
    expect(res.body.productos.map((p: { productoId: string }) => p.productoId)).toEqual([
      offered.id,
    ]);
    expect(res.body.productos[0]).toMatchObject({
      nombre: offered.nombre,
      marca: 'Playadito',
      precio: '8.00',
      tienda: { slug: shops.almacen.slug },
    });
    expect(res.body.sugerencia).toBe(`yerba ${suffix}`);
    expect(res.body.facetas.marcas).toEqual([{ nombre: 'Playadito', cantidad: 1 }]);
    expect(JSON.stringify(res.body)).not.toMatch(/"(vendidos|stockTotal|precioCentavos)"/);
    expect(JSON.stringify(res.body)).not.toContain(shops.oculto.slug);
  });

  it('filters by offer and brand, finds stores by place, and suggests while typing', async () => {
    const onOffer = await request(BASE)
      .get('/explorar/buscar')
      .query({ q: String(suffix), oferta: '1', marca: 'playadito' })
      .expect(200);
    expect(onOffer.body.total).toBe(1);
    const stores = await request(BASE)
      .get('/explorar/buscar')
      .query({ q: `rosario ${suffix}` })
      .expect(200);
    expect(stores.body.negocios.map((n: { slug: string }) => n.slug)).toEqual([shops.almacen.slug]);
    const typing = await request(BASE)
      .get('/explorar/sugerencias')
      .query({ q: `Explorar ${suffix}` })
      .expect(200);
    expect(typing.body.productos.map((p: { productoId: string }) => p.productoId)).toEqual([
      offered.id,
    ]);
    expect(typing.body.negocios.map((n: { slug: string }) => n.slug)).toContain(shops.almacen.slug);
  });

  it('Inicio: the products of every store in a category, the ones of the zone first', async () => {
    const home = async (query: Record<string, string>) => {
      const res = await request(BASE)
        .get('/explorar/buscar')
        .query({ orden: 'variado', categoria: `almacen ${suffix}`, ...query })
        .expect(200);
      return {
        ...res.body,
        tiendas: res.body.productos.map((p: { tienda: { slug: string } }) => p.tienda.slug),
      };
    };
    const { almacen, kiosco } = shops;
    const enRosario = await home({ cerca: '-32.94,-60.65' });
    expect(enRosario.tiendas).toEqual([almacen.slug, kiosco.slug]);
    expect((await home({ cerca: '-31.4,-64.2' })).tiendas).toEqual([kiosco.slug, almacen.slug]);
    expect(enRosario.facetas.categorias).toContainEqual({
      nombre: expect.stringMatching(new RegExp(`^almac[eé]n ${suffix}$`, 'i')),
      cantidad: 2,
    });
    // «Ver más» past the last page: everything there is, once.
    const all = await home({ pagina: '5', acumular: '1' });
    expect([all.pagina, all.total, all.productos.length]).toEqual([1, 2, 2]);
    expect(JSON.stringify(all)).not.toMatch(/"(vendidos|stockTotal|precioCentavos|ubicacion)"/);
  });

  it('rejects a search it does not understand', async () => {
    await request(BASE).get('/explorar/buscar').query({ orden: 'barato' }).expect(400);
    await request(BASE).get('/explorar/buscar').query({ min: '-1' }).expect(400);
    await request(BASE).get('/explorar/buscar').query({ cerca: 'Rosario' }).expect(400);
  });
});
