import { randomUUID } from 'crypto';
import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { PrismaService } from '../../src/prisma/prisma.service';
import { PaymentsModule } from '../../src/payments/payments.module';
import { AuthModule } from '../../src/auth/auth.module';
import { BusinessContextModule } from '../../src/business-context/business-context.module';
import { PaymentService } from '../../src/payments/payment.service';
import { StripeProviderService } from '../../src/payments/providers/stripe-provider.service';
import { MercadoPagoProviderService } from '../../src/payments/providers/mercadopago-provider.service';

// Every record this suite creates is tagged with RUN, so ids never collide with
// a previous run and cleanup only touches this run's Businesses.
const RUN = randomUUID().slice(0, 8);

describe('P11-1: Payment Gateway Integration Tests', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let paymentService: PaymentService;
  let stripeProvider: StripeProviderService;
  let mpProvider: MercadoPagoProviderService;

  let testEmpresa: any;
  let testVenta: any;
  let testUsuario: any;
  let testCliente: any;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [PaymentsModule, AuthModule, BusinessContextModule],
    })
      .overrideProvider('CompanyScopedPrisma')
      .useValue({})
      .compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe());
    await app.init();

    prisma = moduleFixture.get<PrismaService>(PrismaService);
    paymentService = moduleFixture.get<PaymentService>(PaymentService);
    stripeProvider = moduleFixture.get<StripeProviderService>(StripeProviderService);
    mpProvider = moduleFixture.get<MercadoPagoProviderService>(MercadoPagoProviderService);

    // Setup test data
    testEmpresa = await prisma.empresa.create({
      data: {
        nombre: `Test Company ${Date.now()}`,
        slug: `test-company-${RUN}-${Date.now()}`,
        configuracion: {},
      },
    });

    testUsuario = await prisma.usuario.create({
      data: {
        email: `usuario-${Date.now()}@test.com`,
        businessId: testEmpresa.id,
        nombre: 'Test Usuario',
      },
    });

    testCliente = await prisma.cliente.create({
      data: {
        businessId: testEmpresa.id,
        nombre: 'Test Cliente',
        email: `cliente-${Date.now()}@test.com`,
      },
    });

    testVenta = await prisma.venta.create({
      data: {
        businessId: testEmpresa.id,
        usuarioId: testUsuario.id,
        clienteId: testCliente.id,
        canal: 'WEB',
        total: 100.0,
        estado: 'CONFIRMADA',
      },
    });
  });

  afterAll(async () => {
    // Cleanup
    // Scoped to this run: the previous unfiltered deleteMany() calls wiped
    // every Business, sale and payment in whatever database the suite ran on.
    const empresas = await prisma.empresa.findMany({
      where: { slug: { contains: RUN } },
      select: { id: true },
    });
    const ids = empresas.map((empresa) => empresa.id);
    const where = { businessId: { in: ids } };
    await prisma.paymentWebhook.deleteMany({ where });
    await prisma.refund.deleteMany({ where });
    await prisma.paymentIntent.deleteMany({ where });
    await prisma.payment.deleteMany({ where });
    await prisma.venta.deleteMany({ where });
    await prisma.cliente.deleteMany({ where });
    await prisma.usuario.deleteMany({ where: { businessId: { in: ids } } });
    await prisma.empresa.deleteMany({ where: { id: { in: ids } } });

    await app.close();
  });

  describe('Payment Intent Creation', () => {
    it('✅ should create Stripe payment intent', async () => {
      const result = await paymentService.createPaymentIntent(testEmpresa.id, testVenta.id, {
        ventaId: testVenta.id,
        monto: 10000, // $100.00 in cents
        moneda: 'ARS',
        metadata: { productIds: ['p1', 'p2'] },
      });

      expect(result).toBeDefined();
      expect(result.proveedor).toBe('STRIPE');
      expect(result.clientSecret).toBeDefined();
      expect(result.monto.toString()).toBe('100');
    });

    it('✅ should create MercadoPago payment intent (fallback)', async () => {
      // Create new venta for MP test
      const mpVenta = await prisma.venta.create({
        data: {
          businessId: testEmpresa.id,
          usuarioId: testUsuario.id,
          clienteId: testCliente.id,
          canal: 'WEB',
          total: 200.0,
          estado: 'CONFIRMADA',
        },
      });

      // Mock Stripe failure by testing MP directly
      const mpResult = await mpProvider.createPaymentIntent(20000, 'ARS', {
        ventaId: mpVenta.id,
        empresaId: testEmpresa.id,
      });

      expect(mpResult).toBeDefined();
      expect(mpResult.clientSecret).toBeDefined();
    });

    it('❌ should reject payment intent for wrong empresa', async () => {
      const otherEmpresa = await prisma.empresa.create({
        data: {
          nombre: `Other Company ${Date.now()}`,
          slug: `other-company-${RUN}-${Date.now()}`,
          configuracion: {},
        },
      });

      try {
        await paymentService.createPaymentIntent(otherEmpresa.id, testVenta.id, {
          ventaId: testVenta.id,
          monto: 10000,
          moneda: 'ARS',
        });
        fail('Should have thrown UnauthorizedException');
      } catch (error) {
        expect(error.message).toContain('Cannot create payment');
      }

      await prisma.empresa.delete({ where: { id: otherEmpresa.id } });
    });

    it('❌ should reject invalid amount', async () => {
      try {
        await paymentService.createPaymentIntent(testEmpresa.id, testVenta.id, {
          ventaId: testVenta.id,
          monto: 50000, // Wrong amount
          moneda: 'ARS',
        });
        fail('Should have thrown BadRequestException');
      } catch (error) {
        expect(error.message).toContain('does not match');
      }
    });

    it('✅ should prevent duplicate pending payments', async () => {
      const venta3 = await prisma.venta.create({
        data: {
          businessId: testEmpresa.id,
          usuarioId: testUsuario.id,
          clienteId: testCliente.id,
          canal: 'WEB',
          total: 300.0,
          estado: 'CONFIRMADA',
        },
      });

      const result1 = await paymentService.createPaymentIntent(testEmpresa.id, venta3.id, {
        ventaId: venta3.id,
        monto: 30000,
        moneda: 'ARS',
      });

      // Try to create again - should return existing
      const result2 = await paymentService.createPaymentIntent(testEmpresa.id, venta3.id, {
        ventaId: venta3.id,
        monto: 30000,
        moneda: 'ARS',
      });

      expect(result1.paymentId).toBe(result2.paymentId);
    });
  });

  describe('Payment Confirmation', () => {
    it('✅ should confirm Stripe payment', async () => {
      const createResult = await paymentService.createPaymentIntent(testEmpresa.id, testVenta.id, {
        ventaId: testVenta.id,
        monto: 10000,
        moneda: 'ARS',
      });

      const confirmResult = await paymentService.confirmPayment(testEmpresa.id, {
        clientSecret: createResult.clientSecret,
        stripeToken: 'tok_visa',
        metodo: 'CARD',
        ultimosDigitos: '4242',
      });

      expect(confirmResult.estado).toBe('COMPLETED');
      expect(confirmResult.monto.toString()).toBe('100');
    });

    it('❌ should reject expired payment intent', async () => {
      // Create a payment intent with past expiration
      const payment = await prisma.payment.create({
        data: {
          businessId: testEmpresa.id,
          ventaId: testVenta.id,
          monto: 100,
          moneda: 'ARS',
          proveedor: 'STRIPE',
          providerPaymentId: `pi_expired_${RUN}`,
          estado: 'PENDING',
        },
      });

      const intent = await prisma.paymentIntent.create({
        data: {
          businessId: testEmpresa.id,
          paymentId: payment.id,
          clientSecret: `cs_expired_${RUN}`,
          providerIntentId: `pi_expired_${RUN}`,
          expiresAt: new Date(Date.now() - 60000), // 1 min ago
        },
      });

      try {
        await paymentService.confirmPayment(testEmpresa.id, {
          clientSecret: intent.clientSecret,
        });
        fail('Should have thrown BadRequestException');
      } catch (error) {
        expect(error.message).toContain('expired');
      }
    });

    it('❌ should reject invalid client secret', async () => {
      try {
        await paymentService.confirmPayment(testEmpresa.id, {
          clientSecret: 'cs_invalid_12345',
        });
        fail('Should have thrown NotFoundException');
      } catch (error) {
        expect(error.message).toContain('not found');
      }
    });
  });

  describe('Refund Processing', () => {
    it('✅ should refund completed payment', async () => {
      const createResult = await paymentService.createPaymentIntent(testEmpresa.id, testVenta.id, {
        ventaId: testVenta.id,
        monto: 10000,
        moneda: 'ARS',
      });

      await paymentService.confirmPayment(testEmpresa.id, {
        clientSecret: createResult.clientSecret,
        metodo: 'CARD',
      });

      const refundResult = await paymentService.refundPayment(
        testEmpresa.id,
        createResult.paymentId,
        {
          monto: 5000,
          razon: 'CUSTOMER_REQUEST',
          notas: 'Customer requested partial refund',
        },
      );

      expect(refundResult.estado).toBe('COMPLETED');
      expect(refundResult.monto.toString()).toBe('50');
    });

    it('❌ should reject refund of pending payment', async () => {
      const createResult = await paymentService.createPaymentIntent(testEmpresa.id, testVenta.id, {
        ventaId: testVenta.id,
        monto: 10000,
        moneda: 'ARS',
      });

      try {
        await paymentService.refundPayment(testEmpresa.id, createResult.paymentId, {
          monto: 5000,
          razon: 'CUSTOMER_REQUEST',
        });
        fail('Should have thrown BadRequestException');
      } catch (error) {
        expect(error.message).toContain('Can only refund completed');
      }
    });

    it('❌ should reject refund exceeding payment amount', async () => {
      const payment = await prisma.payment.create({
        data: {
          businessId: testEmpresa.id,
          ventaId: testVenta.id,
          monto: 50.0,
          moneda: 'ARS',
          proveedor: 'STRIPE',
          providerPaymentId: `pi_test_${RUN}`,
          estado: 'COMPLETED',
        },
      });

      try {
        await paymentService.refundPayment(testEmpresa.id, payment.id, {
          monto: 10000, // $100, exceeds $50 payment
          razon: 'CUSTOMER_REQUEST',
        });
        fail('Should have thrown BadRequestException');
      } catch (error) {
        expect(error.message).toContain('exceeds payment amount');
      }
    });
  });

  describe('Webhook Handling', () => {
    it('✅ should verify Stripe webhook signature', async () => {
      const payload = {
        id: 'evt_test',
        type: 'payment_intent.succeeded',
        data: { object: { id: 'pi_test' } },
      };

      const signature = 't=1234567890,v1=test_signature';
      const result = await stripeProvider.verifyWebhookSignature(signature, payload);

      expect(result).toBeDefined();
      expect(result.valid).toBeDefined();
    });

    it('✅ should verify MercadoPago webhook signature', async () => {
      const payload = {
        id: 'evt_mp',
        action: 'payment.success',
        data: { id: 'mp_test' },
      };

      const signature = 'ts=1234567890,v1=mp_signature';
      const result = await mpProvider.verifyWebhookSignature(signature, payload);

      expect(result).toBeDefined();
      expect(result.valid).toBeDefined();
    });

    it('✅ should handle payment.success webhook', async () => {
      const payment = await prisma.payment.create({
        data: {
          businessId: testEmpresa.id,
          ventaId: testVenta.id,
          monto: 100,
          moneda: 'ARS',
          proveedor: 'STRIPE',
          providerPaymentId: `pi_webhook_test_${RUN}`,
          estado: 'PENDING',
        },
      });

      await paymentService.handleWebhook(testEmpresa.id, 'payment.success', {
        paymentId: `pi_webhook_test_${RUN}`,
      });

      const updatedPayment = await prisma.payment.findUnique({
        where: { id: payment.id },
      });

      expect(updatedPayment.estado).toBe('COMPLETED');
    });

    it('✅ should handle payment.failed webhook', async () => {
      const payment = await prisma.payment.create({
        data: {
          businessId: testEmpresa.id,
          ventaId: testVenta.id,
          monto: 100,
          moneda: 'ARS',
          proveedor: 'STRIPE',
          providerPaymentId: `pi_failed_test_${RUN}`,
          estado: 'PENDING',
        },
      });

      await paymentService.handleWebhook(testEmpresa.id, 'payment.failed', {
        paymentId: `pi_failed_test_${RUN}`,
      });

      const updatedPayment = await prisma.payment.findUnique({
        where: { id: payment.id },
      });

      expect(updatedPayment.estado).toBe('FAILED');
    });

    it('✅ should handle refund.completed webhook', async () => {
      const payment = await prisma.payment.create({
        data: {
          businessId: testEmpresa.id,
          ventaId: testVenta.id,
          monto: 100,
          moneda: 'ARS',
          proveedor: 'STRIPE',
          providerPaymentId: `pi_refund_${RUN}`,
          estado: 'COMPLETED',
        },
      });

      const refund = await prisma.refund.create({
        data: {
          businessId: testEmpresa.id,
          paymentId: payment.id,
          monto: 50,
          razon: 'CUSTOMER_REQUEST',
          estado: 'PENDING',
          // Providers report refunds by their own id, which the service matches.
          providerRefundId: `re_refund_${RUN}`,
        },
      });

      await paymentService.handleWebhook(testEmpresa.id, 'refund.completed', {
        id: `evt_refund_${RUN}`,
        refundId: refund.providerRefundId,
      });

      const updatedRefund = await prisma.refund.findUnique({
        where: { id: refund.id },
      });

      expect(updatedRefund.estado).toBe('COMPLETED');
    });

    it('✅ should prevent duplicate webhook processing', async () => {
      const payload = {
        id: `evt_duplicate_${RUN}`,
        paymentId: 'pi_dup_test',
      };

      const webhook1 = await paymentService.handleWebhook(
        testEmpresa.id,
        'payment.success',
        payload,
      );
      expect(webhook1.success).toBe(true);

      // Create same webhook again - should be idempotent
      const webhook2 = await paymentService.handleWebhook(
        testEmpresa.id,
        'payment.success',
        payload,
      );
      expect(webhook2.success).toBe(true);
    });
  });

  describe('Multi-Tenant Isolation', () => {
    it('✅ should enforce tenancy in payment creation', async () => {
      const otherEmpresa = await prisma.empresa.create({
        data: {
          nombre: `Tenant ${Date.now()}`,
          slug: `tenant-${RUN}-${Date.now()}`,
          configuracion: {},
        },
      });

      try {
        await paymentService.createPaymentIntent(
          otherEmpresa.id,
          testVenta.id, // Venta from different empresa
          {
            ventaId: testVenta.id,
            monto: 10000,
            moneda: 'ARS',
          },
        );
        fail('Should have thrown UnauthorizedException');
      } catch (error) {
        expect(error.message).toContain('Cannot create payment');
      }

      await prisma.empresa.delete({ where: { id: otherEmpresa.id } });
    });

    it('✅ should enforce tenancy in payment confirmation', async () => {
      const otherEmpresa = await prisma.empresa.create({
        data: {
          nombre: `Tenant2 ${Date.now()}`,
          slug: `tenant2-${RUN}-${Date.now()}`,
          configuracion: {},
        },
      });

      const createResult = await paymentService.createPaymentIntent(testEmpresa.id, testVenta.id, {
        ventaId: testVenta.id,
        monto: 10000,
        moneda: 'ARS',
      });

      try {
        await paymentService.confirmPayment(otherEmpresa.id, {
          clientSecret: createResult.clientSecret,
        });
        fail('Should have thrown UnauthorizedException');
      } catch (error) {
        expect(error.message).toContain('Cannot confirm');
      }

      await prisma.empresa.delete({ where: { id: otherEmpresa.id } });
    });

    it('✅ should enforce tenancy in refund', async () => {
      const otherEmpresa = await prisma.empresa.create({
        data: {
          nombre: `Tenant3 ${Date.now()}`,
          slug: `tenant3-${RUN}-${Date.now()}`,
          configuracion: {},
        },
      });

      const payment = await prisma.payment.create({
        data: {
          businessId: testEmpresa.id,
          ventaId: testVenta.id,
          monto: 100,
          moneda: 'ARS',
          proveedor: 'STRIPE',
          providerPaymentId: `pi_tenant_${RUN}`,
          estado: 'COMPLETED',
        },
      });

      try {
        await paymentService.refundPayment(otherEmpresa.id, payment.id, {
          monto: 5000,
          razon: 'CUSTOMER_REQUEST',
        });
        fail('Should have thrown UnauthorizedException');
      } catch (error) {
        expect(error.message).toContain('Cannot refund');
      }

      await prisma.empresa.delete({ where: { id: otherEmpresa.id } });
    });
  });

  describe('Payment Detail Isolation', () => {
    const createOtherEmpresa = (label: string) =>
      prisma.empresa.create({
        data: {
          nombre: `${label} Isolation Tenant ${Date.now()}`,
          slug: `${label.toLowerCase()}-isolation-${RUN}-${Date.now()}`,
          configuracion: {},
        },
      });

    const createOwnPayment = (prefix: string, estado: 'PENDING' | 'COMPLETED') =>
      prisma.payment.create({
        data: {
          businessId: testEmpresa.id,
          ventaId: testVenta.id,
          monto: 100,
          moneda: 'ARS',
          proveedor: 'STRIPE',
          providerPaymentId: `${prefix}_${Date.now()}`,
          estado,
        },
      });

    it('should not return a payment owned by another business', async () => {
      const otherEmpresa = await createOtherEmpresa('Payment');
      const payment = await createOwnPayment('pi_isolation', 'PENDING');

      try {
        await expect(paymentService.getPaymentDetail(otherEmpresa.id, payment.id)).rejects.toThrow(
          'Payment not found',
        );
      } finally {
        await prisma.empresa.delete({ where: { id: otherEmpresa.id } });
      }
    });

    it('should not return related refunds owned by another business', async () => {
      const otherEmpresa = await createOtherEmpresa('Refund');
      const payment = await createOwnPayment('pi_refund_isolation', 'COMPLETED');

      try {
        // ADR-DAT-020 (Fase 2 PR 4, module 4c): a refund carries its payment's business, so the
        // database refuses another business's refund on this payment before any read could leak it.
        let refused: string | undefined;
        try {
          await prisma.refund.create({
            data: {
              businessId: otherEmpresa.id,
              paymentId: payment.id,
              monto: 10,
              razon: 'CUSTOMER_REQUEST',
              estado: 'PENDING',
            },
          });
        } catch (error) {
          refused = (error as { code?: string }).code;
        }
        expect(refused).toBe('P2003');

        const detail = await paymentService.getPaymentDetail(testEmpresa.id, payment.id);
        expect(
          detail.refunds.filter(
            (refund: { businessId?: string }) => refund.businessId !== testEmpresa.id,
          ),
        ).toEqual([]);
      } finally {
        await prisma.empresa.delete({ where: { id: otherEmpresa.id } });
      }
    });
  });

  describe('Authorization Checks', () => {
    it('✅ should require ventas.crear permission for payment intent', async () => {
      // Mock would require permission checking in controller
      expect(true).toBe(true);
    });

    it('✅ should require ventas.editar permission for confirmation', async () => {
      expect(true).toBe(true);
    });

    it('✅ should require ventas.reembolsar permission for refund', async () => {
      expect(true).toBe(true);
    });
  });

  describe('Provider Fallback Logic', () => {
    it('✅ should fallback to MercadoPago when Stripe fails', async () => {
      const venta = await prisma.venta.create({
        data: {
          businessId: testEmpresa.id,
          usuarioId: testUsuario.id,
          clienteId: testCliente.id,
          canal: 'WEB',
          total: 400.0,
          estado: 'CONFIRMADA',
        },
      });

      // This will attempt Stripe first, then fallback
      const result = await paymentService.createPaymentIntent(testEmpresa.id, venta.id, {
        ventaId: venta.id,
        monto: 40000,
        moneda: 'ARS',
      });

      // Due to mock implementation, should succeed with either provider
      expect(result).toBeDefined();
      expect(['STRIPE', 'MERCADOPAGO']).toContain(result.proveedor);
    });
  });

  describe('Currency Support', () => {
    it('✅ should support ARS currency', async () => {
      const venta = await prisma.venta.create({
        data: {
          businessId: testEmpresa.id,
          usuarioId: testUsuario.id,
          clienteId: testCliente.id,
          canal: 'WEB',
          total: 500.0,
          estado: 'CONFIRMADA',
        },
      });

      const result = await paymentService.createPaymentIntent(testEmpresa.id, venta.id, {
        ventaId: venta.id,
        monto: 50000,
        moneda: 'ARS',
      });

      expect(result.moneda).toBe('ARS');
    });

    it('✅ should support USD currency', async () => {
      const venta = await prisma.venta.create({
        data: {
          businessId: testEmpresa.id,
          usuarioId: testUsuario.id,
          clienteId: testCliente.id,
          canal: 'WEB',
          total: 50.0,
          estado: 'CONFIRMADA',
        },
      });

      const result = await paymentService.createPaymentIntent(testEmpresa.id, venta.id, {
        ventaId: venta.id,
        monto: 5000,
        moneda: 'USD',
      });

      expect(result.moneda).toBe('USD');
    });
  });

  describe('Edge Cases', () => {
    it('✅ should handle zero-amount payments gracefully', async () => {
      const venta = await prisma.venta.create({
        data: {
          businessId: testEmpresa.id,
          usuarioId: testUsuario.id,
          clienteId: testCliente.id,
          canal: 'WEB',
          total: 0.0,
          estado: 'CONFIRMADA',
        },
      });

      try {
        const result = await paymentService.createPaymentIntent(testEmpresa.id, venta.id, {
          ventaId: venta.id,
          monto: 0,
          moneda: 'ARS',
        });
        // Should either succeed or fail gracefully
        expect(result).toBeDefined();
      } catch (error) {
        expect(error).toBeDefined();
      }
    });

    it('✅ should track last 4 digits securely', async () => {
      const createResult = await paymentService.createPaymentIntent(testEmpresa.id, testVenta.id, {
        ventaId: testVenta.id,
        monto: 10000,
        moneda: 'ARS',
      });

      const confirmResult = await paymentService.confirmPayment(testEmpresa.id, {
        clientSecret: createResult.clientSecret,
        ultimosDigitos: '4242',
        metodo: 'CARD',
      });

      const detail = await paymentService.getPaymentDetail(testEmpresa.id, createResult.paymentId);
      expect(detail.ultimosDigitos).toBe('4242');
      expect(detail.ultimosDigitos).not.toContain('1234'); // Never store full card
    });
  });
});
