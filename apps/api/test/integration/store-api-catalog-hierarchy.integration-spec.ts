import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createOwnStoreEmpresa, type OwnStoreEmpresa } from './helpers/store-empresa.fixture';
import { givePhoto } from './helpers/store-catalog.fixture';

/**
 * C5A/C5B: Store API — the store's catalog and category tree, on the Business's own store
 * (`/:slug/tienda/productos` and `/jerarquia`; the single-store `/store/*` routes are gone).
 *
 * Tests the public store API endpoints that list products (with prices and stock)
 * and the hierarchy of families/subfamilies for filter chips.
 */
describe('Store API — Catalog and Hierarchy', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let testCompanyId: string;
  let storeEmpresa: OwnStoreEmpresa;
  let testProductId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = moduleFixture.get<PrismaService>(PrismaService);

    storeEmpresa = await createOwnStoreEmpresa(prisma, 'store-api-hier');
    testCompanyId = storeEmpresa.id;

    // Create test hierarchy and product
    const suffix = Date.now();
    const familia = await prisma.familia.create({
      data: {
        businessId: testCompanyId,
        nombre: `SAC Fam ${suffix}`,
        prefijo: 'SAC',
      },
    });

    const subfamilia = await prisma.subfamilia.create({
      data: {
        businessId: testCompanyId,
        familiaId: familia.id,
        nombre: `SAC Sub ${suffix}`,
        prefijo: 'SAS',
      },
    });

    const tipo = await prisma.tipo.create({
      data: {
        businessId: testCompanyId,
        subfamiliaId: subfamilia.id,
        nombre: `SAC Tip ${suffix}`,
        prefijo: 'SAT',
      },
    });

    const subtipo = await prisma.subtipo.create({
      data: {
        businessId: testCompanyId,
        tipoId: tipo.id,
        nombre: `SAC Subt ${suffix}`,
        prefijo: 'SAU',
      },
    });

    const producto = await prisma.producto.create({
      data: {
        businessId: testCompanyId,
        familiaId: familia.id,
        subfamiliaId: subfamilia.id,
        tipoId: tipo.id,
        subtipoId: subtipo.id,
        nombre: `SAC Prod ${suffix}`,
        codigoInterno: `SAC-${suffix}`,
        precioMinorista: '150.00',
        costo: '75.00',
        descuentoPorcentaje: '10',
        unidadBase: 'UNIDAD',
        activo: true,
        // The store lists only the Catálogo (OR-B4-046).
        publicado: true,
      },
    });

    testProductId = producto.id;
    // Owner 2026-12-25: nothing is shown in the store without a photo.
    await givePhoto(prisma, testCompanyId, producto.id);

    // Create stock (lote)
    await prisma.lote.create({
      data: {
        businessId: testCompanyId,
        productoId: testProductId,
        numeroLote: `SAC-LOTE-${suffix}`,
        cantidad: 50,
        vencimiento: new Date('2099-01-01'),
      },
    });
  });

  afterAll(async () => {
    await prisma.pedidoItem.deleteMany({ where: { Pedido: { businessId: testCompanyId } } });
    await prisma.pedido.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.movimientoStock.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.lote.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.productoFoto.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.producto.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.subtipo.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.tipo.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.subfamilia.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.familia.deleteMany({ where: { businessId: testCompanyId } });

    await storeEmpresa.release();
    await app.close();
    await prisma.$disconnect();
  });

  describe('GET /:slug/tienda/productos', () => {
    it('should return 200 with product list', async () => {
      const response = await request(app.getHttpServer())
        .get(`/${storeEmpresa.slug}/tienda/productos`)
        .expect(200);

      expect(response.body).toBeInstanceOf(Array);
      expect(response.body.length).toBeGreaterThan(0);
    });

    it('should include product with discount applied to price', async () => {
      const response = await request(app.getHttpServer())
        .get(`/${storeEmpresa.slug}/tienda/productos`)
        .expect(200);

      const product = response.body.find((p) => p.productoId === testProductId);
      expect(product).toBeDefined();
      expect(product.nombre).toMatch(/^SAC Prod/);
      expect(product.precio).toBe('135.00'); // 150 - 10% = 135
      expect(product.precioSinDescuento).toBe('150.00');
      expect(product.descuentoPorcentaje).toBe(10);
      expect(product.disponible).toBe(true);
      expect(product.stockTotal).toBe(50);
    });

    it('should support search query', async () => {
      const response = await request(app.getHttpServer())
        .get(`/${storeEmpresa.slug}/tienda/productos`)
        .query({ search: 'SAC' })
        .expect(200);

      expect(response.body).toBeInstanceOf(Array);
      const product = response.body.find((p) => p.productoId === testProductId);
      expect(product).toBeDefined();
    });

    it('should not expose internal fields', async () => {
      const response = await request(app.getHttpServer())
        .get(`/${storeEmpresa.slug}/tienda/productos`)
        .expect(200);

      expect(response.body.length).toBeGreaterThan(0);
      response.body.forEach((product) => {
        expect(product).not.toHaveProperty('costo');
        expect(product).not.toHaveProperty('stockMinimo');
        expect(product).not.toHaveProperty('empresaId');
      });
    });
  });

  describe('GET /:slug/tienda/jerarquia', () => {
    it('should return 200 with familias and subfamilias', async () => {
      const response = await request(app.getHttpServer())
        .get(`/${storeEmpresa.slug}/tienda/jerarquia`)
        .expect(200);

      expect(response.body).toHaveProperty('familias');
      expect(response.body).toHaveProperty('subfamilias');
      expect(response.body.familias).toBeInstanceOf(Array);
      expect(response.body.subfamilias).toBeInstanceOf(Array);
    });

    it('should include created test familia and subfamilia', async () => {
      const response = await request(app.getHttpServer())
        .get(`/${storeEmpresa.slug}/tienda/jerarquia`)
        .expect(200);

      const familia = response.body.familias.find((f) => f.nombre.startsWith('SAC Fam'));
      expect(familia).toBeDefined();
      expect(familia.prefijo).toBe('SAC');

      const subfamilia = response.body.subfamilias.find((s) => s.nombre.startsWith('SAC Sub'));
      expect(subfamilia).toBeDefined();
      expect(subfamilia.familiaId).toBe(familia.id);
    });

    it('should list families and subfamilies in ascending order by name', async () => {
      const response = await request(app.getHttpServer())
        .get(`/${storeEmpresa.slug}/tienda/jerarquia`)
        .expect(200);

      const familyNames = response.body.familias.map((f) => f.nombre);
      const subfamilyNames = response.body.subfamilias.map((s) => s.nombre);

      // Check if arrays are sorted
      expect(familyNames).toEqual([...familyNames].sort((a, b) => a.localeCompare(b)));
      expect(subfamilyNames).toEqual([...subfamilyNames].sort((a, b) => a.localeCompare(b)));
    });

    it('should not expose Tipo/Subtipo (hierarchy stops at Subfamilia)', async () => {
      const response = await request(app.getHttpServer())
        .get(`/${storeEmpresa.slug}/tienda/jerarquia`)
        .expect(200);

      expect(response.body).not.toHaveProperty('tipos');
      expect(response.body).not.toHaveProperty('subtipos');
    });
  });
});
