import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteMessagingOf, deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * D-PAY-05 A + D-PAY-13 A (Owner, 2026-12-17) — the refunds tray: refunds of returns left to give
 * back by hand and Mercado Pago refunds of orders that failed every attempt, both in one list;
 * confirming one by hand needs the operation number, leaves who did it in the audit log and can
 * be done once. Owner and Admin only (PAYMENTS_REFUND), never another business's refunds.
 */
describe('P46 — Bandeja de reembolsos (D-PAY-05, D-PAY-13)', () => {
  const PORT = '3496';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  const businesses: string[] = [];
  const users: string[] = [];
  const usuarios: string[] = [];
  let shopA: string;
  let shopB: string;
  let ownerA: string;
  let adminA: string;
  let sellerA: string;
  let ownerB: string;
  let returnRefund: string;
  let orderRefund: string;
  let orderPayment: string;
  let otherRefund: string;

  async function business(tag: string) {
    const empresa = await prisma.empresa.create({
      data: { nombre: `P46 ${tag} ${suffix}`, slug: `p46-${tag}-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    businesses.push(empresa.id);
    return empresa.id;
  }

  async function staff(empresaId: string, role: 'OWNER' | 'ADMIN' | 'VENDEDOR', tag: string) {
    const email = `p46-${tag}-${role.toLowerCase()}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: empresaId, nombre: role, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: role, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: empresaId, role, status: 'ACTIVE' },
    });
    usuarios.push(usuario.id);
    users.push(user.id);
    return {
      id: usuario.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: role, businessId: empresaId, permisos: [] })}`,
    };
  }

  /** A return of a sale, refunded by transfer: left PENDIENTE_MANUAL, as devoluciones does. */
  async function manualReturnRefund(businessId: string, userId: string, tag: string) {
    const cliente = await prisma.cliente.create({
      data: { businessId, nombre: `P46 ${tag}`, email: `p46-c-${tag}-${suffix}@example.test` },
    });
    const venta = await prisma.venta.create({
      data: { businessId, usuarioId: userId, clienteId: cliente.id, canal: 'p46', total: 3000 },
    });
    const devolucion = await prisma.devolucionCliente.create({
      data: {
        businessId,
        clienteId: cliente.id,
        ventaId: venta.id,
        creadoPorId: userId,
        ventaFecha: new Date(),
        montoTotal: 3000,
        montoReembolsable: 3000,
        motivo: 'p46',
      },
    });
    const refund = await prisma.reembolso.create({
      data: {
        businessId,
        devolucionClienteId: devolucion.id,
        estado: 'PENDIENTE_MANUAL',
        montoReembolsable: 3000,
        montoActual: 3000,
        metodoReembolso: 'transferencia',
        resultado: 'A devolver por transferencia fuera de Wapsell',
      },
    });
    return refund.id;
  }

  /** A paid order not taken whose Mercado Pago refund failed every attempt. */
  async function failedOrderRefund(businessId: string, tag: string) {
    const cliente = await prisma.cliente.create({
      data: { businessId, nombre: `P46 O ${tag}`, email: `p46-o-${tag}-${suffix}@example.test` },
    });
    const pedido = await prisma.pedido.create({
      data: {
        businessId,
        clienteId: cliente.id,
        canalOrigen: 'tienda',
        total: 5000,
        estado: 'RECHAZADO',
      },
    });
    const pago = await prisma.pago.create({
      data: {
        businessId,
        pedidoId: pedido.id,
        medio: 'MERCADOPAGO',
        monto: 5000,
        estado: 'APROBADO',
        referencia: `mercadopago:${suffix}${tag.length}`,
      },
    });
    const refund = await prisma.reembolsoPedido.create({
      data: {
        businessId,
        pedidoId: pedido.id,
        pagoId: pago.id,
        monto: 5000,
        motivo: 'La tienda no aceptó el pedido a tiempo',
        estado: 'FALLIDO',
        intentos: 6,
        ultimoError: 'Mercado Pago respondió 500',
      },
    });
    return { refund: refund.id, payment: pago.id };
  }

  const tray = (auth: string, vista = 'pendientes') =>
    request(BASE).get(`/cobros/reembolsos?vista=${vista}`).set('Authorization', auth);

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    shopA = await business('a');
    shopB = await business('b');
    const owner = await staff(shopA, 'OWNER', 'a');
    ownerA = owner.auth;
    adminA = (await staff(shopA, 'ADMIN', 'a')).auth;
    sellerA = (await staff(shopA, 'VENDEDOR', 'a')).auth;
    const ownerBUser = await staff(shopB, 'OWNER', 'b');
    ownerB = ownerBUser.auth;
    returnRefund = await manualReturnRefund(shopA, owner.id, 'a');
    ({ refund: orderRefund, payment: orderPayment } = await failedOrderRefund(shopA, 'a'));
    otherRefund = await manualReturnRefund(shopB, ownerBUser.id, 'b');
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const scope = { where: { businessId: { in: businesses } } };
    await prisma.auditLog.deleteMany(scope);
    await prisma.reembolso.deleteMany(scope);
    await prisma.devolucionCliente.deleteMany(scope);
    await prisma.venta.deleteMany(scope);
    // BR-PAY-040: confirming an order refund tells the customer in their chat.
    await deleteMessagingOf(prisma, businesses);
    await prisma.membership.deleteMany(scope);
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarios } } });
    await deleteStoreCompanies(prisma, businesses);
    await prisma.$disconnect();
  });

  it('lists both kinds of pending refunds of the business, never another one', async () => {
    const res = await tray(ownerA).expect(200);
    const ids = res.body.map((r: { id: string }) => r.id);
    expect(ids).toEqual(expect.arrayContaining([returnRefund, orderRefund]));
    expect(ids).not.toContain(otherRefund);
    expect(res.body.find((r: { id: string }) => r.id === returnRefund)).toMatchObject({
      origen: 'devolucion',
      accion: 'manual',
      medio: 'transferencia',
      monto: '3000.00',
    });
    expect(res.body.find((r: { id: string }) => r.id === orderRefund)).toMatchObject({
      origen: 'pedido',
      accion: 'reintentar',
      motivo: 'Mercado Pago respondió 500',
    });
  });

  it('is for the Owner and the Admin only', async () => {
    await tray(adminA).expect(200);
    await tray(sellerA).expect(403);
    await request(BASE)
      .post(`/cobros/reembolsos/devolucion/${returnRefund}/confirmar`)
      .set('Authorization', sellerA)
      .send({ referencia: 'OP-123' })
      .expect(403);
  });

  it("does not touch another business's refund", async () => {
    await request(BASE)
      .post(`/cobros/reembolsos/devolucion/${otherRefund}/confirmar`)
      .set('Authorization', ownerA)
      .send({ referencia: 'OP-999' })
      .expect(404);
    const other = await prisma.reembolso.findUniqueOrThrow({ where: { id: otherRefund } });
    expect(other.estado).toBe('PENDIENTE_MANUAL');
    await tray(ownerB).expect(200);
  });

  it('confirms a return refund once, with its operation number and who did it', async () => {
    await request(BASE)
      .post(`/cobros/reembolsos/devolucion/${returnRefund}/confirmar`)
      .set('Authorization', ownerA)
      .send({ referencia: 'x' })
      .expect(400);
    const done = await request(BASE)
      .post(`/cobros/reembolsos/devolucion/${returnRefund}/confirmar`)
      .set('Authorization', adminA)
      .send({ referencia: ' OP-4455 ', nota: 'Transferí desde la cuenta del local' })
      .expect(200);
    expect(done.body).toMatchObject({ estado: 'EXITO', referencia: 'OP-4455' });
    const row = await prisma.reembolso.findUniqueOrThrow({ where: { id: returnRefund } });
    expect(row).toMatchObject({ estado: 'EXITO', referenceId: 'OP-4455' });
    expect(row.procesadoEn).not.toBeNull();
    const audit = await prisma.auditLog.findFirst({
      where: { businessId: shopA, entidadId: returnRefund, accion: 'REEMBOLSO_CONFIRMADO' },
    });
    expect(audit).not.toBeNull();
    await request(BASE)
      .post(`/cobros/reembolsos/devolucion/${returnRefund}/confirmar`)
      .set('Authorization', ownerA)
      .send({ referencia: 'OP-4455' })
      .expect(409);
    const hechos = await tray(ownerA, 'hechos').expect(200);
    expect(hechos.body.map((r: { id: string }) => r.id)).toContain(returnRefund);
  });

  it('puts a failed order refund back in the queue, and confirms one by hand marking the payment refunded', async () => {
    await request(BASE)
      .post(`/cobros/reembolsos/pedido/${orderRefund}/reintentar`)
      .set('Authorization', ownerA)
      .expect(200);
    expect(
      (await prisma.reembolsoPedido.findUniqueOrThrow({ where: { id: orderRefund } })).estado,
    ).toBe('PENDIENTE');
    // Only a failed one can be confirmed by hand.
    await request(BASE)
      .post(`/cobros/reembolsos/pedido/${orderRefund}/confirmar`)
      .set('Authorization', ownerA)
      .send({ referencia: 'OP-7788' })
      .expect(409);
    await prisma.reembolsoPedido.update({
      where: { id: orderRefund },
      data: { estado: 'FALLIDO' },
    });
    await request(BASE)
      .post(`/cobros/reembolsos/pedido/${orderRefund}/confirmar`)
      .set('Authorization', ownerA)
      .send({ referencia: 'OP-7788' })
      .expect(200);
    const refund = await prisma.reembolsoPedido.findUniqueOrThrow({ where: { id: orderRefund } });
    expect(refund).toMatchObject({ estado: 'REALIZADO', referenciaMp: 'manual:OP-7788' });
    const pago = await prisma.pago.findUniqueOrThrow({ where: { id: orderPayment } });
    expect(pago.estado).toBe('REEMBOLSADO_TOTAL');
  });
});
