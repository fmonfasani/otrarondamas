import bcrypt from 'bcryptjs';
import type { ChildProcess } from 'node:child_process';
import request from 'supertest';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { OrderIntegrityService } from '../../src/process-intelligence/order-integrity.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';
import { seedUsuarioPermissions } from './helpers/usuario-permissions.fixture';

/**
 * D-CASH-23 / BR-CASH-042 (Owner, 2026-12-17), end to end against the real API and database:
 * a supplier paid in cash leaves the open register as a 'PagoProveedor' movement that points at
 * the payment, and the shift count takes it out of the expected cash (BR-CASH-015). With the
 * register counted (EN_ARQUEO) or closed a cash payment is refused with CAJA_CERRADA and writes
 * nothing; other payment methods do not touch the register.
 */
describe('D-CASH-23 — pago a proveedor en efectivo desde la caja', () => {
  const PORT = '3414';
  const BASE = `http://127.0.0.1:${PORT}`;
  let prisma: PrismaService;
  let server: ChildProcess;
  let suffix: number;
  let company: { id: string };
  const people: Record<string, { usuarioId: string; userId: string; auth: string }> = {};
  let supplier: { id: string; nombre: string };
  let purchase: { id: string };
  let caja: { id: string };
  let opening: { id: string };

  async function person(role: 'OWNER' | 'VENDEDOR', key: string) {
    const email = `d-cash-23-${key}-${suffix}@example.test`;
    const usuario = await prisma.usuario.create({
      data: { businessId: company.id, nombre: key, email, activo: true, rol: role },
      select: { id: true },
    });
    const user = await prisma.user.create({
      data: { email: `user-${email}`, nombre: key, usuarioId: usuario.id },
      select: { id: true },
    });
    await prisma.membership.create({
      data: { userId: user.id, businessId: company.id, role, status: 'ACTIVE' },
    });
    const legacy = role === 'OWNER' ? ['compras.gestionar', 'compras.ver', 'caja.gastos'] : [];
    await seedUsuarioPermissions(prisma, [usuario.id], legacy);
    people[key] = {
      usuarioId: usuario.id,
      userId: user.id,
      auth: `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId: company.id, permisos: legacy })}`,
    };
  }

  const pay = (medioPago: string, monto: number) =>
    request(BASE)
      .post(`/compras/${purchase.id}/pagos`)
      .set('Authorization', people.owner.auth)
      // BR-PROC-033 (D-PROC-07): a cheque or a transfer carries its number.
      .send({ monto, medioPago, referencia: 'REF-1' });

  const balance = async () =>
    Number((await prisma.compra.findUniqueOrThrow({ where: { id: purchase.id } })).saldo);
  const supplierPayments = () => prisma.pagoProveedor.count({ where: { compraId: purchase.id } });
  const cashMovements = () =>
    prisma.movimientoCaja.count({ where: { cajaId: caja.id, tipo: 'PagoProveedor' } });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    company = await prisma.empresa.create({
      data: { nombre: `D-CASH-23 ${suffix}`, slug: `d-cash-23-${suffix}`, configuracion: {} },
      select: { id: true },
    });
    await person('OWNER', 'owner');
    await person('VENDEDOR', 'vendedor');
    supplier = await prisma.proveedor.create({
      data: { businessId: company.id, nombre: `Distribuidora ${suffix}` },
      select: { id: true, nombre: true },
    });
    purchase = await prisma.compra.create({
      data: {
        businessId: company.id,
        proveedorId: supplier.id,
        usuarioId: people.owner.usuarioId,
        estado: 'RECIBIDA',
        total: 1000,
        saldo: 1000,
        numeroFactura: 'A-0001',
      },
      select: { id: true },
    });
    caja = await prisma.caja.create({
      data: { businessId: company.id, fondoFijo: 0, estado: 'ABIERTA' },
      select: { id: true },
    });
    opening = await prisma.aperturaCaja.create({
      data: {
        businessId: company.id,
        cajaId: caja.id,
        usuarioId: people.owner.usuarioId,
        montoInicial: 5000,
      },
      select: { id: true },
    });

    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [company.id];
    const usuarioIds = Object.values(people).map((p) => p.usuarioId);
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.arqueoCaja.deleteMany({ where: { Caja: { businessId: { in: companies } } } });
    await prisma.movimientoCaja.deleteMany({ where: { Caja: { businessId: { in: companies } } } });
    await prisma.cierreCaja.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.aperturaCaja.deleteMany({ where: { Caja: { businessId: { in: companies } } } });
    await prisma.caja.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.pagoProveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.compra.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.proveedor.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.user.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuarioPermiso.deleteMany({ where: { usuarioId: { in: usuarioIds } } });
    await prisma.usuario.deleteMany({ where: { id: { in: usuarioIds } } });
    await deleteStoreCompanies(prisma, companies);
    await prisma.$disconnect();
  });

  it('PP-01: a transfer pays the supplier without touching the register', async () => {
    await pay('Transferencia', 100).expect(201);
    expect(await cashMovements()).toBe(0);
    expect(await balance()).toBe(900);
  });

  it('PP-02: a cash payment leaves the open register as a PagoProveedor movement', async () => {
    const res = await pay(' efectivo ', 300).expect(201);
    const movement = await prisma.movimientoCaja.findFirstOrThrow({
      where: { referenciaId: res.body.id },
    });
    expect(movement).toMatchObject({
      tipo: 'PagoProveedor',
      cajaId: caja.id,
      aperturaCajaId: opening.id,
      usuarioId: people.owner.usuarioId,
      descripcion: `Pago a ${supplier.nombre}, factura A-0001`,
    });
    expect(Number(movement.monto)).toBe(300);
    expect(await balance()).toBe(600);
  });

  it('PP-03: with the register counted (EN_ARQUEO) a cash payment is refused and writes nothing', async () => {
    await prisma.caja.update({ where: { id: caja.id }, data: { estado: 'EN_ARQUEO' } });
    const payments = await supplierPayments();
    const refused = await pay('Efectivo', 50).expect(409);
    expect(refused.body.message).toBe('CAJA_CERRADA');
    expect(await supplierPayments()).toBe(payments);
    expect(await cashMovements()).toBe(1);
    expect(await balance()).toBe(600);
    // Other methods do not touch the register, so they are still accepted.
    await pay('Cheque', 50).expect(201);
    expect(await cashMovements()).toBe(1);
    expect(await balance()).toBe(550);
    await prisma.caja.update({ where: { id: caja.id }, data: { estado: 'ABIERTA' } });
  });

  it('PP-04: the shift count takes the supplier payment out of the expected cash', async () => {
    // D-CASH-05: whoever receives the cash confirms with their own PIN.
    await prisma.usuario.update({
      where: { id: people.vendedor.usuarioId },
      data: { pinCajaHash: await bcrypt.hash('4321', 4) },
    });
    const res = await request(BASE)
      .post('/caja/arqueo')
      .set('Authorization', people.owner.auth)
      .send({
        usuarioEntranteId: people.vendedor.usuarioId,
        efectivoContado: 4700,
        pinEntrante: '4321',
      })
      .expect(201);
    // 5000 opening − 300 supplier paid in cash (BR-CASH-015).
    expect(Number(res.body.arqueo.efectivoEsperado)).toBe(4700);
    expect(Number(res.body.arqueo.gastosRetirosRegistrados)).toBe(300);
    expect(Number(res.body.arqueo.diferencia)).toBe(0);

    // INV-7: the cash movement names a supplier payment of this Business.
    const scoped = new CompanyScopedPrismaService(prisma);
    const violations = await new OrderIntegrityService(scoped).check(company.id);
    expect(violations.filter((v) => v.invariant === 'INV-7')).toEqual([]);
  });

  it('PP-05: with the register closed a cash payment is refused and writes nothing', async () => {
    await request(BASE).post('/caja/cierre').set('Authorization', people.owner.auth).expect(201);
    const payments = await supplierPayments();
    const refused = await pay('Efectivo', 50).expect(409);
    expect(refused.body.message).toBe('CAJA_CERRADA');
    expect(await supplierPayments()).toBe(payments);
    expect(await cashMovements()).toBe(1);
    expect(await balance()).toBe(550);
  });
});
