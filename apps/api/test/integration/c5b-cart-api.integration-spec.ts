import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { AppModule } from '../../src/app.module';
import { PrismaService } from '../../src/prisma/prisma.service';
import { createOwnStoreEmpresa, type OwnStoreEmpresa } from './helpers/store-empresa.fixture';
import { signCustomerToken } from './helpers/customer-token.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';

/**
 * C5B Phase 2: Cart API Integration Tests
 *
 * Tests the complete cart lifecycle:
 * - POST /cart — create/get cart for customer
 * - GET /cart/:id — retrieve cart with items
 * - POST /cart/:id/items — add items to cart
 * - PATCH /cart/:id/items/:itemId — update item quantity
 * - DELETE /cart/:id/items/:itemId — remove items
 *
 * OR-B4-029: the cart belongs to the signed-in customer. Customer and Business come from
 * the customer token, never from the body; a cart of someone else is a 404.
 */
describe('C5B Phase 2: Cart API', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let testCompanyId: string;
  let storeEmpresa: OwnStoreEmpresa;
  let testCustomerId: string;
  let testProductId1: string;
  let testProductId2: string;
  const auth = (customerId: string) => `Bearer ${signCustomerToken(customerId, testCompanyId)}`;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    await app.init();

    prisma = moduleFixture.get<PrismaService>(PrismaService);

    storeEmpresa = await createOwnStoreEmpresa(prisma, 'c5b-cart');
    testCompanyId = storeEmpresa.id;

    // Create test customer
    const customer = await prisma.cliente.create({
      data: {
        businessId: testCompanyId,
        nombre: 'Cart Test Customer',
        email: `cart-test-${Date.now()}@example.com`,
      },
    });
    testCustomerId = customer.id;

    // Create test products with stock
    const familia = await prisma.familia.create({
      data: { businessId: testCompanyId, nombre: `C5B Fam ${Date.now()}`, prefijo: 'C5B' },
    });

    const subfamilia = await prisma.subfamilia.create({
      data: {
        businessId: testCompanyId,
        familiaId: familia.id,
        nombre: `C5B Sub ${Date.now()}`,
        prefijo: 'C5S',
      },
    });

    const tipo = await prisma.tipo.create({
      data: {
        businessId: testCompanyId,
        subfamiliaId: subfamilia.id,
        nombre: `C5B Tipo ${Date.now()}`,
        prefijo: 'C5T',
      },
    });

    const subtipo = await prisma.subtipo.create({
      data: {
        businessId: testCompanyId,
        tipoId: tipo.id,
        nombre: `C5B Subt ${Date.now()}`,
        prefijo: 'C5U',
      },
    });

    // Product 1: 100.00, 10% discount, 50 stock
    const prod1 = await prisma.producto.create({
      data: {
        businessId: testCompanyId,
        familiaId: familia.id,
        subfamiliaId: subfamilia.id,
        tipoId: tipo.id,
        subtipoId: subtipo.id,
        nombre: 'C5B Product 1',
        codigoInterno: 'C5BP1',
        precioMinorista: '100.00',
        costo: '50.00',
        descuentoPorcentaje: '10',
        unidadBase: 'UNIDAD',
        activo: true,
      },
    });
    testProductId1 = prod1.id;

    await prisma.lote.create({
      data: {
        businessId: testCompanyId,
        productoId: prod1.id,
        numeroLote: 'C5B-LOTE-1',
        cantidad: 50,
        vencimiento: new Date('2099-01-01'),
      },
    });

    // Product 2: 200.00, no discount, 100 stock
    const prod2 = await prisma.producto.create({
      data: {
        businessId: testCompanyId,
        familiaId: familia.id,
        subfamiliaId: subfamilia.id,
        tipoId: tipo.id,
        subtipoId: subtipo.id,
        nombre: 'C5B Product 2',
        codigoInterno: 'C5BP2',
        precioMinorista: '200.00',
        costo: '100.00',
        unidadBase: 'UNIDAD',
        activo: true,
      },
    });
    testProductId2 = prod2.id;

    await prisma.lote.create({
      data: {
        businessId: testCompanyId,
        productoId: prod2.id,
        numeroLote: 'C5B-LOTE-2',
        cantidad: 100,
        vencimiento: new Date('2099-01-01'),
      },
    });
  });

  afterAll(async () => {
    await prisma.cartItem.deleteMany({ where: { Cart: { businessId: testCompanyId } } });
    await prisma.cart.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.pedidoItem.deleteMany({ where: { Pedido: { businessId: testCompanyId } } });
    await prisma.pedido.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.movimientoStock.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.lote.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.producto.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.cliente.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.subtipo.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.tipo.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.subfamilia.deleteMany({ where: { businessId: testCompanyId } });
    await prisma.familia.deleteMany({ where: { businessId: testCompanyId } });

    await storeEmpresa.release();
    await app.close();
    await prisma.$disconnect();
  });

  describe('Cart Creation', () => {
    it('should create cart for customer', async () => {
      const response = await request(app.getHttpServer())
        .post('/cart')
        .set('Authorization', auth(testCustomerId))
        .expect(201);

      expect(response.body).toHaveProperty('id');
      expect(response.body.customerId).toBe(testCustomerId);
      expect(response.body.businessId).toBe(testCompanyId);
      expect(response.body.CartItem).toEqual([]);
    });

    it('should return existing cart for same customer', async () => {
      const response1 = await request(app.getHttpServer())
        .post('/cart')
        .set('Authorization', auth(testCustomerId))
        .expect(201);

      const cartId1 = response1.body.id;

      const response2 = await request(app.getHttpServer())
        .post('/cart')
        .set('Authorization', auth(testCustomerId))
        .expect(201);

      expect(response2.body.id).toBe(cartId1);
      expect(response2.body.customerId).toBe(testCustomerId);
    });
  });

  describe('OR-B4-029 — cart ownership', () => {
    it('requires a customer session', async () => {
      await request(app.getHttpServer())
        .post('/cart')
        .send({ customerId: testCustomerId })
        .expect(401);
    });

    it('ignores a customerId in the body and uses the session customer', async () => {
      const other = await prisma.cliente.create({
        data: {
          businessId: testCompanyId,
          nombre: 'Body Customer',
          email: `cart-body-${Date.now()}@example.com`,
        },
      });
      try {
        const response = await request(app.getHttpServer())
          .post('/cart')
          .set('Authorization', auth(testCustomerId))
          .send({ customerId: other.id })
          .expect(201);
        expect(response.body.customerId).toBe(testCustomerId);
      } finally {
        await prisma.cart.deleteMany({ where: { customerId: other.id } });
        await prisma.cliente.delete({ where: { id: other.id } });
      }
    });

    it("answers 404 for another customer's cart on every operation", async () => {
      const intruder = await prisma.cliente.create({
        data: {
          businessId: testCompanyId,
          nombre: 'Intruder',
          email: `cart-intruder-${Date.now()}@example.com`,
        },
      });
      try {
        const victimCart = await request(app.getHttpServer())
          .post('/cart')
          .set('Authorization', auth(testCustomerId))
          .expect(201);
        const cartId = victimCart.body.id;
        const asIntruder = auth(intruder.id);
        await request(app.getHttpServer())
          .get(`/cart/${cartId}`)
          .set('Authorization', asIntruder)
          .expect(404);
        await request(app.getHttpServer())
          .post(`/cart/${cartId}/items`)
          .set('Authorization', asIntruder)
          .send({ productoId: testProductId1, cantidad: 1 })
          .expect(404);
        await request(app.getHttpServer())
          .delete(`/cart/${cartId}`)
          .set('Authorization', asIntruder)
          .expect(404);
        const untouched = await request(app.getHttpServer())
          .get(`/cart/${cartId}`)
          .set('Authorization', auth(testCustomerId))
          .expect(200);
        expect(untouched.body.CartItem).toEqual([]);
      } finally {
        await prisma.cart.deleteMany({ where: { customerId: intruder.id } });
        await prisma.cliente.delete({ where: { id: intruder.id } });
      }
    });

    it('refuses a staff token', async () => {
      const staff = signStaffToken({
        sub: testCustomerId,
        email: 'staff@example.test',
        nombre: 'Staff',
        businessId: testCompanyId,
        permisos: [],
      });
      const response = await request(app.getHttpServer())
        .post('/cart')
        .set('Authorization', `Bearer ${staff}`);
      expect([401, 403]).toContain(response.status);
    });
  });

  describe('Cart Item Operations', () => {
    let cartId: string;
    let customerId: string;

    beforeEach(async () => {
      const customer = await prisma.cliente.create({
        data: {
          businessId: testCompanyId,
          nombre: 'Cart Item Ops Customer',
          email: `cart-ops-${Date.now()}-${randomUUID()}@example.com`,
        },
      });
      customerId = customer.id;

      const response = await request(app.getHttpServer())
        .post('/cart')
        .set('Authorization', auth(customerId))
        .expect(201);
      cartId = response.body.id;
    });

    afterEach(async () => {
      await prisma.cartItem.deleteMany({ where: { Cart: { customerId } } });
      await prisma.cart.deleteMany({ where: { customerId } });
      await prisma.cliente.delete({ where: { id: customerId } });
    });

    it('should add item to cart', async () => {
      const response = await request(app.getHttpServer())
        .post(`/cart/${cartId}/items`)
        .set('Authorization', auth(customerId))
        .send({ productoId: testProductId1, cantidad: 5 })
        .expect(201);

      expect(response.body).toHaveProperty('id');
      expect(response.body.cartId).toBe(cartId);
      expect(response.body.productoId).toBe(testProductId1);
      expect(response.body.cantidad).toBe('5');
      expect(typeof response.body.cantidad).toBe('string');
    });

    it('should sum quantities when adding duplicate product', async () => {
      await request(app.getHttpServer())
        .post(`/cart/${cartId}/items`)
        .set('Authorization', auth(customerId))
        .send({ productoId: testProductId1, cantidad: 5 })
        .expect(201);

      const response = await request(app.getHttpServer())
        .post(`/cart/${cartId}/items`)
        .set('Authorization', auth(customerId))
        .send({ productoId: testProductId1, cantidad: 3 })
        .expect(201);

      expect(response.body.cantidad).toBe('8');
    });

    it('should reject adding 0 or negative quantity', async () => {
      await request(app.getHttpServer())
        .post(`/cart/${cartId}/items`)
        .set('Authorization', auth(customerId))
        .send({ productoId: testProductId1, cantidad: 0 })
        .expect(400);

      await request(app.getHttpServer())
        .post(`/cart/${cartId}/items`)
        .set('Authorization', auth(customerId))
        .send({ productoId: testProductId1, cantidad: -5 })
        .expect(400);
    });

    it('should reject adding more than available stock', async () => {
      await request(app.getHttpServer())
        .post(`/cart/${cartId}/items`)
        .set('Authorization', auth(customerId))
        .send({ productoId: testProductId1, cantidad: 100 })
        .expect(400);
    });

    it('should reject inactive product', async () => {
      const inactiveProduct = await prisma.producto.create({
        data: {
          businessId: testCompanyId,
          familiaId: (await prisma.familia.findFirst({ where: { businessId: testCompanyId } }))!.id,
          subfamiliaId: (await prisma.subfamilia.findFirst({
            where: { businessId: testCompanyId },
          }))!.id,
          tipoId: (await prisma.tipo.findFirst({ where: { businessId: testCompanyId } }))!.id,
          subtipoId: (await prisma.subtipo.findFirst({ where: { businessId: testCompanyId } }))!.id,
          nombre: 'Inactive Product',
          codigoInterno: 'INACTIVE',
          precioMinorista: '50.00',
          costo: '25.00',
          unidadBase: 'UNIDAD',
          activo: false,
        },
      });

      await request(app.getHttpServer())
        .post(`/cart/${cartId}/items`)
        .set('Authorization', auth(customerId))
        .send({ productoId: inactiveProduct.id, cantidad: 1 })
        .expect(404);

      await prisma.producto.delete({ where: { id: inactiveProduct.id } });
    });
  });

  describe('Cart Retrieval & Item Management', () => {
    let cartId: string;
    let itemId1: string;
    let customerId: string;

    beforeEach(async () => {
      const customer = await prisma.cliente.create({
        data: {
          businessId: testCompanyId,
          nombre: 'Cart Retrieval Customer',
          email: `cart-ret-${Date.now()}-${randomUUID()}@example.com`,
        },
      });
      customerId = customer.id;

      const cartResponse = await request(app.getHttpServer())
        .post('/cart')
        .set('Authorization', auth(customerId))
        .expect(201);
      cartId = cartResponse.body.id;

      const itemResponse = await request(app.getHttpServer())
        .post(`/cart/${cartId}/items`)
        .set('Authorization', auth(customerId))
        .send({ productoId: testProductId1, cantidad: 5 })
        .expect(201);
      itemId1 = itemResponse.body.id;
    });

    afterEach(async () => {
      await prisma.cartItem.deleteMany({ where: { Cart: { customerId } } });
      await prisma.cart.deleteMany({ where: { customerId } });
      await prisma.cliente.delete({ where: { id: customerId } });
    });

    it('should get cart with items', async () => {
      const response = await request(app.getHttpServer())
        .get(`/cart/${cartId}`)
        .set('Authorization', auth(customerId))
        .expect(200);

      expect(response.body.id).toBe(cartId);
      expect(response.body.CartItem).toBeInstanceOf(Array);
      expect(response.body.CartItem.length).toBe(1);
      expect(response.body.CartItem[0].id).toBe(itemId1);
      expect(response.body.CartItem[0].productoId).toBe(testProductId1);
      expect(response.body.CartItem[0].cantidad).toBe('5');
    });

    // POST /cart on an existing cart used to answer `items: []` (a DTO that
    // read pre-rename relation names) even when the cart had products.
    it('POST /cart on an existing cart answers the same cart and items as GET', async () => {
      const posted = await request(app.getHttpServer())
        .post('/cart')
        .set('Authorization', auth(customerId))
        .expect(201);
      const fetched = await request(app.getHttpServer())
        .get(`/cart/${cartId}`)
        .set('Authorization', auth(customerId))
        .expect(200);

      expect(posted.body.id).toBe(cartId);
      expect(posted.body.CartItem).toHaveLength(1);
      expect(posted.body.CartItem[0]).toEqual(
        expect.objectContaining({ id: itemId1, productoId: testProductId1, cantidad: '5' }),
      );
      expect(posted.body.CartItem).toEqual(fetched.body.CartItem);
    });

    it('should update item quantity', async () => {
      const response = await request(app.getHttpServer())
        .patch(`/cart/${cartId}/items/${itemId1}`)
        .set('Authorization', auth(customerId))
        .send({ cantidad: 10 })
        .expect(200);

      expect(response.body.cantidad).toBe('10');
      expect(typeof response.body.cantidad).toBe('string');
    });

    it('should reject quantity update to 0 or negative', async () => {
      await request(app.getHttpServer())
        .patch(`/cart/${cartId}/items/${itemId1}`)
        .set('Authorization', auth(customerId))
        .send({ cantidad: 0 })
        .expect(400);

      await request(app.getHttpServer())
        .patch(`/cart/${cartId}/items/${itemId1}`)
        .set('Authorization', auth(customerId))
        .send({ cantidad: -1 })
        .expect(400);
    });

    it('should reject quantity update exceeding stock', async () => {
      await request(app.getHttpServer())
        .patch(`/cart/${cartId}/items/${itemId1}`)
        .set('Authorization', auth(customerId))
        .send({ cantidad: 100 })
        .expect(400);
    });

    it('should remove item from cart', async () => {
      await request(app.getHttpServer())
        .delete(`/cart/${cartId}/items/${itemId1}`)
        .set('Authorization', auth(customerId))
        .expect(204);

      const cartResponse = await request(app.getHttpServer())
        .get(`/cart/${cartId}`)
        .set('Authorization', auth(customerId))
        .expect(200);

      expect(cartResponse.body.CartItem.length).toBe(0);
    });
  });

  describe('Multi-Product Cart', () => {
    let cartId: string;
    let customerId: string;

    beforeEach(async () => {
      const customer = await prisma.cliente.create({
        data: {
          businessId: testCompanyId,
          nombre: 'Multi-Product Customer',
          email: `cart-multi-${Date.now()}-${randomUUID()}@example.com`,
        },
      });
      customerId = customer.id;

      const response = await request(app.getHttpServer())
        .post('/cart')
        .set('Authorization', auth(customerId))
        .expect(201);
      cartId = response.body.id;
    });

    afterEach(async () => {
      await prisma.cartItem.deleteMany({ where: { Cart: { customerId } } });
      await prisma.cart.deleteMany({ where: { customerId } });
      await prisma.cliente.delete({ where: { id: customerId } });
    });

    it('should manage multiple different products', async () => {
      await request(app.getHttpServer())
        .post(`/cart/${cartId}/items`)
        .set('Authorization', auth(customerId))
        .send({ productoId: testProductId1, cantidad: 3 })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/cart/${cartId}/items`)
        .set('Authorization', auth(customerId))
        .send({ productoId: testProductId2, cantidad: 2 })
        .expect(201);

      const cartResponse = await request(app.getHttpServer())
        .get(`/cart/${cartId}`)
        .set('Authorization', auth(customerId))
        .expect(200);

      expect(cartResponse.body.CartItem.length).toBe(2);
      const prod1Item = cartResponse.body.CartItem.find((i) => i.productoId === testProductId1);
      const prod2Item = cartResponse.body.CartItem.find((i) => i.productoId === testProductId2);

      expect(prod1Item.cantidad).toBe('3');
      expect(prod2Item.cantidad).toBe('2');
    });
  });

  describe('Cart Clearing', () => {
    let cartId: string;
    let customerId: string;

    beforeEach(async () => {
      const customer = await prisma.cliente.create({
        data: {
          businessId: testCompanyId,
          nombre: 'Cart Clear Customer',
          email: `cart-clear-${Date.now()}-${randomUUID()}@example.com`,
        },
      });
      customerId = customer.id;

      const response = await request(app.getHttpServer())
        .post('/cart')
        .set('Authorization', auth(customerId))
        .expect(201);
      cartId = response.body.id;

      await request(app.getHttpServer())
        .post(`/cart/${cartId}/items`)
        .set('Authorization', auth(customerId))
        .send({ productoId: testProductId1, cantidad: 5 })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/cart/${cartId}/items`)
        .set('Authorization', auth(customerId))
        .send({ productoId: testProductId2, cantidad: 3 })
        .expect(201);
    });

    afterEach(async () => {
      await prisma.cartItem.deleteMany({ where: { Cart: { customerId } } });
      await prisma.cart.deleteMany({ where: { customerId } });
      await prisma.cliente.delete({ where: { id: customerId } });
    });

    it('should clear all items from cart', async () => {
      await request(app.getHttpServer())
        .delete(`/cart/${cartId}`)
        .set('Authorization', auth(customerId))
        .expect(204);

      const cartResponse = await request(app.getHttpServer())
        .get(`/cart/${cartId}`)
        .set('Authorization', auth(customerId))
        .expect(200);

      expect(cartResponse.body.CartItem.length).toBe(0);
    });
  });
});
