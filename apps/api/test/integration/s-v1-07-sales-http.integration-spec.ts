import bcrypt from 'bcryptjs';
import { createHmac, randomUUID } from 'crypto';
import type { ChildProcess } from 'child_process';
import * as net from 'net';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  deleteUsuarioPermissionsForCompanies,
  replaceUsuarioPermissions,
  seedUsuarioPermissions,
  withRevokedUsuarioPermissions,
  AUTHZ_ENFORCE,
  NO_STAFF_ROLE,
  withUsuarioRole,
} from './helpers/usuario-permissions.fixture';
import { spawnApi } from './helpers/api-server.fixture';

// S-V1-07 — HTTP boundary of SALES and PAYMENTS against the REAL compiled
// stack (dist/src/main.js, the same production binary):
//
//   HTTP → JwtAuthGuard(global) → JwtStrategy → PermissionsGuard(global)
//        → ApprovedDossierGuard → SalesController / PaymentsController
//        → BusinessContextService → User → Membership ACTIVE → businessId
//        → resolveCompanyId() → CompanyScopedPrismaService.forCompany()
//        → companyScopeExtension → response
//
// Real HTTP instead of a TestingModule for the same reason documented in
// s-v1-04-catalog-http.integration-spec.ts (@nestjs/jwt v12 is ESM and does
// not load under jest CJS).
//
// The claims are LEGACY (empresaId travels in the token). The tests prove
// that this claim is NOT the tenant authority for these surfaces. Everything
// about sale/payment business behavior CHARACTERIZES the current code
// (S-V1-07 SAL-007-*); it is not adopted as TO-BE.
//
// Route facts verified against the compiled app (dist route dump): the
// Sales handler `POST /ventas/:id/pagos` is registered BEFORE the Payments
// handler `POST /ventas/:ventaId/pagos`, so Express routes every POST to
// Sales and the Payments POST handler is unreachable over HTTP. Payments
// only contributes `GET /ventas/:ventaId/pagos`.
describe('S-V1-07 — Ventas y Pagos (HTTP, stack real)', () => {
  const PORT = '3393';
  const BASE = `http://127.0.0.1:${PORT}`;
  let server: ChildProcess;
  let prisma: PrismaService;
  let suffix: number;
  let counter = 0;

  let companyA: { id: string };
  let companyB: { id: string };
  let legacyUserA: { id: string };
  let legacyUserB: { id: string };
  let legacyUserWithoutMemberships: { id: string };
  let legacySuspendedUser: { id: string };
  let legacyCrossUser: { id: string };
  let userIds: string[];

  let customerA: { id: string };
  let customerB: { id: string };
  let hierA: Awaited<ReturnType<typeof mkHierarchy>>;
  let hierB: Awaited<ReturnType<typeof mkHierarchy>>;
  let cashRegisterA: { id: string };
  let openingA: { id: string };

  const b64url = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString('base64url');

  const tokenFor = (
    userId: string,
    tokenCompanyId: string,
    permissions: string[] = ['ventas.crear', 'ventas.ver'],
    type: 'usuario' | 'cliente' = 'usuario',
  ) => {
    const header = b64url({ alg: 'HS256', typ: 'JWT' });
    const payload = b64url({
      sub: userId,
      email: `s-v1-07-${userId}@example.test`,
      nombre: 'S V1-07',
      // Legacy claim: it still travels in the token and is NOT used as the
      // tenant authority for this surface.
      empresaId: tokenCompanyId,
      permisos: permissions,
      rol: 'OWNER',
      estadoLegajo: 'APROBADO',
      type,
      mfa: true, // OR-B4-044: a session that passed the second factor
      exp: Math.floor(Date.now() / 1000) + 3600,
    });
    const signature = createHmac('sha256', process.env.JWT_SECRET as string)
      .update(`${header}.${payload}`)
      .digest('base64url');
    return `${header}.${payload}.${signature}`;
  };

  const bearer = (...args: Parameters<typeof tokenFor>) => `Bearer ${tokenFor(...args)}`;

  const waitPort = (port: number, attempts = 60) =>
    new Promise<void>((resolve, reject) => {
      const probe = (remaining: number) => {
        const socket = net.connect(port, '127.0.0.1');
        socket.on('connect', () => {
          socket.end();
          resolve();
        });
        socket.on('error', () => {
          if (remaining <= 0) reject(new Error(`puerto ${port} sin respuesta`));
          else setTimeout(() => probe(remaining - 1), 1000);
        });
      };
      probe(attempts);
    });

  const mkHierarchy = async (companyId: string, tag: string) => {
    const family = await prisma.familia.create({
      data: { businessId: companyId, nombre: `S-V1-07 H Fam ${tag} ${suffix}`, prefijo: `F${tag}` },
      select: { id: true },
    });
    const subfamily = await prisma.subfamilia.create({
      data: {
        businessId: companyId,
        familiaId: family.id,
        nombre: `S-V1-07 H Sub ${tag} ${suffix}`,
        prefijo: `S${tag}`,
      },
      select: { id: true },
    });
    const type = await prisma.tipo.create({
      data: {
        businessId: companyId,
        subfamiliaId: subfamily.id,
        nombre: `S-V1-07 H Tip ${tag} ${suffix}`,
        prefijo: `T${tag}`,
      },
      select: { id: true },
    });
    const subtype = await prisma.subtipo.create({
      data: {
        businessId: companyId,
        tipoId: type.id,
        nombre: `S-V1-07 H Subt ${tag} ${suffix}`,
        prefijo: `U${tag}`,
      },
      select: { id: true },
    });
    return { family, subfamily, type, subtype };
  };

  // A fresh product per scenario keeps per-batch assertions deterministic
  // (FIFO deduction spans every batch of the same product).
  const mkProduct = async (
    companyId: string,
    hier: Awaited<ReturnType<typeof mkHierarchy>>,
    extra: { marca?: string; activo?: boolean } = {},
  ) => {
    counter += 1;
    return prisma.producto.create({
      data: {
        businessId: companyId,
        nombre: `S-V1-07 HProd ${counter} ${suffix}`,
        codigoInterno: `SV7H-${counter}-${suffix}`,
        familiaId: hier.family.id,
        subfamiliaId: hier.subfamily.id,
        tipoId: hier.type.id,
        subtipoId: hier.subtype.id,
        unidadBase: 'UNIDAD',
        costo: 5,
        precioMinorista: 10,
        ...extra,
      },
      select: { id: true, nombre: true },
    });
  };

  const mkBatch = async (companyId: string, productId: string, quantity: number) => {
    counter += 1;
    return prisma.lote.create({
      data: {
        businessId: companyId,
        productoId: productId,
        numeroLote: `S7H-LOTE-${counter}-${suffix}`,
        vencimiento: new Date('2030-01-01T00:00:00.000Z'),
        cantidad: quantity,
      },
      select: { id: true },
    });
  };

  // Direct DB sale (bypasses HTTP) to seed tenant-owned rows.
  const mkSale = async (
    companyId: string,
    usuarioId: string,
    productId: string,
    options: { total?: number; estado?: 'CONFIRMADA' | 'ANULADA'; clienteId?: string } = {},
  ) => {
    counter += 1;
    return prisma.venta.create({
      data: {
        businessId: companyId,
        usuarioId,
        clienteId: options.clienteId,
        canal: 'presencial',
        total: options.total ?? 20,
        numero: 800000 + counter,
        estado: options.estado ?? 'CONFIRMADA',
        VentaItem: { create: [{ productoId: productId, cantidad: 2, precioUnitario: 10 }] },
      },
      select: { id: true },
    });
  };

  const batchQuantity = async (batchId: string) =>
    Number((await prisma.lote.findUniqueOrThrow({ where: { id: batchId } })).cantidad);

  const setCashOpen = (open: boolean) =>
    prisma.aperturaCaja.update({
      where: { id: openingA.id },
      data: { fechaCierre: open ? null : new Date() },
    });

  const cashMovements = (paymentId: string) =>
    prisma.movimientoCaja.findMany({ where: { referenciaId: paymentId } });

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();

    companyA = await prisma.empresa.create({
      data: {
        nombre: `S-V1-07 HTTP A ${suffix}`,
        slug: `s-v1-07-sales-http-a-${suffix}`,
        configuracion: {},
      },
      select: { id: true },
    });
    companyB = await prisma.empresa.create({
      data: {
        nombre: `S-V1-07 HTTP B ${suffix}`,
        slug: `s-v1-07-sales-http-b-${suffix}`,
        configuracion: {},
      },
      select: { id: true },
    });

    const mkLegacyUser = (companyId: string, tag: string) =>
      prisma.usuario.create({
        data: {
          businessId: companyId,
          nombre: `S-V1-07 HTTP ${tag} ${suffix}`,
          email: `s-v1-07-http-${tag}-${suffix}@example.test`,
          activo: true,
          rol: 'OWNER',
        },
        select: { id: true },
      });

    legacyUserA = await mkLegacyUser(companyA.id, 'a');
    legacyUserB = await mkLegacyUser(companyB.id, 'b');
    legacyUserWithoutMemberships = await mkLegacyUser(companyA.id, 'sinnmemb');
    legacySuspendedUser = await mkLegacyUser(companyA.id, 'susp');
    // Legacy Usuario of company B whose User holds the ACTIVE Membership of A.
    legacyCrossUser = await mkLegacyUser(companyB.id, 'cross');
    await seedUsuarioPermissions(
      prisma,
      [
        legacyUserA.id,
        legacyUserB.id,
        legacyUserWithoutMemberships.id,
        legacySuspendedUser.id,
        legacyCrossUser.id,
      ],
      ['ventas.crear', 'ventas.ver'],
    );

    const mkUser = (usuarioId: string, tag: string) =>
      prisma.user.create({
        data: {
          email: `s-v1-07-http-user-${tag}-${suffix}@example.test`,
          nombre: `S V1-07 HTTP ${tag}`,
          usuarioId,
        },
        select: { id: true },
      });

    const userA = await mkUser(legacyUserA.id, 'a');
    const userB = await mkUser(legacyUserB.id, 'b');
    const userWithoutMemberships = await mkUser(legacyUserWithoutMemberships.id, 'sinnmemb');
    const suspendedUser = await mkUser(legacySuspendedUser.id, 'susp');
    const crossUser = await mkUser(legacyCrossUser.id, 'cross');
    userIds = [userA.id, userB.id, userWithoutMemberships.id, suspendedUser.id, crossUser.id];

    await prisma.membership.create({
      data: { userId: userA.id, businessId: companyA.id, role: 'OWNER', status: 'ACTIVE' },
    });
    await prisma.membership.create({
      data: { userId: userB.id, businessId: companyB.id, role: 'OWNER', status: 'ACTIVE' },
    });
    await prisma.membership.create({
      data: {
        userId: suspendedUser.id,
        businessId: companyA.id,
        role: 'OWNER',
        status: 'SUSPENDED',
      },
    });
    await prisma.membership.create({
      data: { userId: crossUser.id, businessId: companyA.id, role: 'OWNER', status: 'ACTIVE' },
    });
    // userWithoutMemberships is deliberately left without a Membership.

    hierA = await mkHierarchy(companyA.id, 'A');
    hierB = await mkHierarchy(companyB.id, 'B');

    customerA = await prisma.cliente.create({
      data: { businessId: companyA.id, nombre: `S-V1-07 HTTP Cli A ${suffix}` },
      select: { id: true },
    });
    customerB = await prisma.cliente.create({
      data: { businessId: companyB.id, nombre: `S-V1-07 HTTP Cli B ${suffix}` },
      select: { id: true },
    });

    cashRegisterA = await prisma.caja.create({
      data: { businessId: companyA.id, fondoFijo: 0 },
      select: { id: true },
    });
    openingA = await prisma.aperturaCaja.create({
      data: {
        businessId: companyA.id,
        cajaId: cashRegisterA.id,
        usuarioId: legacyUserA.id,
        montoInicial: 0,
      },
      select: { id: true },
    });

    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    try {
      await cleanUp();
    } finally {
      // Never leave the API running: a failed clean-up must not keep the shard waiting.
      if (server && !server.killed) server.kill();
    }
  });

  async function cleanUp() {
    const companies = [companyA.id, companyB.id];
    await prisma.movimientoCaja.deleteMany({ where: { cajaId: cashRegisterA.id } });
    await prisma.aperturaCaja.deleteMany({ where: { cajaId: cashRegisterA.id } });
    await prisma.caja.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.movimientoStock.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.pago.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.ventaItem.deleteMany({ where: { Venta: { businessId: { in: companies } } } });
    await prisma.venta.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.reglaFidelizacion.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.cliente.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.lote.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.producto.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.subtipo.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.tipo.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.subfamilia.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.familia.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.membership.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await deleteUsuarioPermissionsForCompanies(prisma, companies);
    // D-SAL-06: the discount authorizations point at the Owner who granted them.
    await prisma.autorizacion.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.ventaContadorDiario.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.usuario.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.empresa.deleteMany({ where: { id: { in: companies } } });
    await prisma.$disconnect();
  }

  // ------------------------------------------------------------------ auth

  it('SV7-H-01: sin token → 401 en todas las rutas (JwtAuthGuard global intacto)', async () => {
    await request(BASE).get('/ventas/productos?search=ab').expect(401);
    await request(BASE).post('/ventas/cotizacion').send({}).expect(401);
    await request(BASE).post('/ventas').send({}).expect(401);
    await request(BASE).get('/ventas').expect(401);
    await request(BASE).get('/ventas/cualquier-id').expect(401);
    await request(BASE).get('/ventas/cualquier-id/comprobante').expect(401);
    await request(BASE).post('/ventas/cualquier-id/pagos').send({}).expect(401);
    await request(BASE).get('/ventas/cualquier-id/pagos').expect(401);
  });

  // -------------------------------------------------- Sales: read endpoints

  it('SV7-H-02: GET /ventas/productos con claim B + Membership A → solo productos de A', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const productB = await mkProduct(companyB.id, hierB);

    const res = await request(BASE)
      .get('/ventas/productos?search=S-V1-07 HProd')
      .set('Authorization', bearer(legacyUserA.id, companyB.id))
      .expect(200);

    const ids = res.body.map((p: { id: string }) => p.id);
    expect(ids).toContain(productA.id);
    expect(ids).not.toContain(productB.id);
  });

  it('SV7-H-03: POST /ventas/cotizacion → 200 con catálogo de A; producto de B → 404', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const productB = await mkProduct(companyB.id, hierB);
    const auth = bearer(legacyUserA.id, companyB.id);

    const ok = await request(BASE)
      .post('/ventas/cotizacion')
      .set('Authorization', auth)
      .send({ canal: 'presencial', items: [{ productoId: productA.id, cantidad: 3 }] })
      .expect(200);
    expect(ok.body.total).toBe('30');

    const res = await request(BASE)
      .post('/ventas/cotizacion')
      .set('Authorization', auth)
      .send({ canal: 'presencial', items: [{ productoId: productB.id, cantidad: 1 }] })
      .expect(404);
    expect(res.body.message).toBe('PRODUCTO_NO_ENCONTRADO');
  });

  it('SV7-H-04: GET /ventas, /ventas/:id y /comprobante con claim B + Membership A → solo A', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const productB = await mkProduct(companyB.id, hierB);
    const filterCustomer = await prisma.cliente.create({
      data: { businessId: companyA.id, nombre: `S-V1-07 HTTP Cli filtro ${suffix}` },
      select: { id: true },
    });
    const withCustomer = await mkSale(companyA.id, legacyUserA.id, productA.id, {
      clienteId: filterCustomer.id,
    });
    const plain = await mkSale(companyA.id, legacyUserA.id, productA.id);
    const saleB = await mkSale(companyB.id, legacyUserB.id, productB.id, {
      clienteId: customerB.id,
    });
    const auth = bearer(legacyUserA.id, companyB.id);

    const list = await request(BASE)
      .get('/ventas?pageSize=50')
      .set('Authorization', auth)
      .expect(200);
    const ids = list.body.data.map((s: { id: string }) => s.id);
    expect(ids).toEqual(expect.arrayContaining([withCustomer.id, plain.id]));
    expect(ids).not.toContain(saleB.id);
    expect(list.body.data.every((s: { businessId: string }) => s.businessId === companyA.id)).toBe(
      true,
    );

    const byCustomer = await request(BASE)
      .get(`/ventas?clienteId=${filterCustomer.id}`)
      .set('Authorization', auth)
      .expect(200);
    expect(byCustomer.body.data.map((s: { id: string }) => s.id)).toEqual([withCustomer.id]);

    const byCustomerB = await request(BASE)
      .get(`/ventas?clienteId=${customerB.id}`)
      .set('Authorization', auth)
      .expect(200);
    expect(byCustomerB.body.data).toEqual([]);

    const byUserB = await request(BASE)
      .get(`/ventas?usuarioId=${legacyUserB.id}`)
      .set('Authorization', auth)
      .expect(200);
    expect(byUserB.body.data).toEqual([]);

    const pending = await request(BASE)
      .get('/ventas?estadoCobro=PENDIENTE&pageSize=50')
      .set('Authorization', auth)
      .expect(200);
    expect(pending.body.data.map((s: { id: string }) => s.id)).toContain(plain.id);

    const detail = await request(BASE)
      .get(`/ventas/${plain.id}`)
      .set('Authorization', auth)
      .expect(200);
    expect(detail.body).toMatchObject({
      id: plain.id,
      businessId: companyA.id,
      saldo: '20',
      estadoCobro: 'PENDIENTE',
    });
    expect(detail.body.numeroFormateado).toMatch(/^#\d{8}$/);
    expect(detail.body.ventaItems).toHaveLength(1);

    const receipt = await request(BASE)
      .get(`/ventas/${plain.id}/comprobante`)
      .set('Authorization', auth)
      .expect(200);
    expect(receipt.body.id).toBe(plain.id);
  });

  it('SV7-H-05: GET /ventas/:id y /comprobante de otro tenant → 404 con ambos claims', async () => {
    const productB = await mkProduct(companyB.id, hierB);
    const saleB = await mkSale(companyB.id, legacyUserB.id, productB.id);

    for (const claim of [companyA.id, companyB.id]) {
      const auth = bearer(legacyUserA.id, claim);
      await request(BASE).get(`/ventas/${saleB.id}`).set('Authorization', auth).expect(404);
      await request(BASE)
        .get(`/ventas/${saleB.id}/comprobante`)
        .set('Authorization', auth)
        .expect(404);
    }
  });

  // ---------------------------------------------------- Sales: create (POST)

  it('SV7-H-06: POST /ventas con claim B + Membership A → venta en A, stock de A, B intacto', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const productB = await mkProduct(companyB.id, hierB);
    const batchA = await mkBatch(companyA.id, productA.id, 10);
    const batchB = await mkBatch(companyB.id, productB.id, 10);

    const res = await request(BASE)
      .post('/ventas')
      .set('Authorization', bearer(legacyUserA.id, companyB.id))
      // D-SAL-05: the sale is left owing (saldo 40), so it goes to a known customer.
      .send({
        canal: 'presencial',
        clienteId: customerA.id,
        items: [{ productoId: productA.id, cantidad: 4 }],
      })
      .expect(201);

    expect(res.body).toMatchObject({
      businessId: companyA.id,
      usuarioId: legacyUserA.id,
      estado: 'CONFIRMADA',
      saldo: '40',
    });
    expect(Number(res.body.total)).toBe(40);
    expect(res.body.advertenciasStockVencido).toEqual([]);
    expect(await batchQuantity(batchA.id)).toBe(6);
    expect(await batchQuantity(batchB.id)).toBe(10);

    const movements = await prisma.movimientoStock.findMany({
      where: { referenciaId: res.body.id },
    });
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({
      businessId: companyA.id,
      productoId: productA.id,
      loteId: batchA.id,
      tipoMovimiento: 'Salida',
      motivo: 'Venta',
      usuarioId: legacyUserA.id,
    });
    expect(Number(movements[0].cantidad)).toBe(4);
    expect(
      await prisma.auditLog.count({
        where: { entidadId: res.body.id, accion: 'CREATE', businessId: companyA.id },
      }),
    ).toBe(1);
  });

  it('SV7-H-07: POST /ventas con producto o cliente de B → 404 y no persiste nada', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const productB = await mkProduct(companyB.id, hierB);
    const batchA = await mkBatch(companyA.id, productA.id, 10);
    const batchB = await mkBatch(companyB.id, productB.id, 10);
    const keyProduct = randomUUID();
    const keyCustomer = randomUUID();
    const auth = bearer(legacyUserA.id, companyB.id);

    await request(BASE)
      .post('/ventas')
      .set('Authorization', auth)
      .send({
        canal: 'presencial',
        items: [{ productoId: productB.id, cantidad: 1 }],
        idempotencyKey: keyProduct,
      })
      .expect(404);
    await request(BASE)
      .post('/ventas')
      .set('Authorization', auth)
      .send({
        canal: 'presencial',
        clienteId: customerB.id,
        items: [{ productoId: productA.id, cantidad: 1 }],
        idempotencyKey: keyCustomer,
      })
      .expect(404);

    expect(
      await prisma.venta.count({ where: { idempotencyKey: { in: [keyProduct, keyCustomer] } } }),
    ).toBe(0);
    expect(await batchQuantity(batchA.id)).toBe(10);
    expect(await batchQuantity(batchB.id)).toBe(10);
  });

  it('SV7-H-08: POST /ventas con stock insuficiente → 400 y rollback completo', async () => {
    const productOk = await mkProduct(companyA.id, hierA);
    const productShort = await mkProduct(companyA.id, hierA);
    const batchOk = await mkBatch(companyA.id, productOk.id, 10);
    const batchShort = await mkBatch(companyA.id, productShort.id, 1);
    const key = randomUUID();

    await request(BASE)
      .post('/ventas')
      .set('Authorization', bearer(legacyUserA.id, companyA.id))
      .send({
        canal: 'presencial',
        clienteId: customerA.id,
        items: [
          { productoId: productOk.id, cantidad: 2 },
          { productoId: productShort.id, cantidad: 999 },
        ],
        idempotencyKey: key,
      })
      .expect(400);

    expect(await prisma.venta.count({ where: { idempotencyKey: key } })).toBe(0);
    expect(await batchQuantity(batchOk.id)).toBe(10);
    expect(await batchQuantity(batchShort.id)).toBe(1);
    expect(
      await prisma.movimientoStock.count({
        where: { productoId: { in: [productOk.id, productShort.id] } },
      }),
    ).toBe(0);
  });

  it('SV7-H-09: idempotencyKey repetida en el mismo tenant devuelve la misma venta y descuenta una vez', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const batchA = await mkBatch(companyA.id, productA.id, 10);
    const key = randomUUID();
    const body = {
      canal: 'presencial',
      clienteId: customerA.id,
      items: [{ productoId: productA.id, cantidad: 2 }],
      idempotencyKey: key,
    };
    const auth = bearer(legacyUserA.id, companyB.id);

    const first = await request(BASE)
      .post('/ventas')
      .set('Authorization', auth)
      .send(body)
      .expect(201);
    const second = await request(BASE)
      .post('/ventas')
      .set('Authorization', auth)
      .send(body)
      .expect(201);

    expect(second.body.id).toBe(first.body.id);
    expect(await batchQuantity(batchA.id)).toBe(8);
    expect(await prisma.venta.count({ where: { idempotencyKey: key } })).toBe(1);
  });

  // D-SAL-08 (SSD-SAL-001 §37.3): every sale is born waiting for its receipt.
  it('SV7-H-09c: la venta nace con comprobante PENDIENTE; filtro y contador por negocio', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    await mkBatch(companyA.id, productA.id, 10);
    const auth = bearer(legacyUserA.id, companyA.id);

    const sale = await request(BASE)
      .post('/ventas')
      .set('Authorization', auth)
      .send({
        canal: 'presencial',
        clienteId: customerA.id,
        items: [{ productoId: productA.id, cantidad: 1 }],
      })
      .expect(201);
    expect(sale.body.estadoComprobante).toBe('PENDIENTE');

    const pendingA = await prisma.venta.count({
      where: { businessId: companyA.id, estadoComprobante: 'PENDIENTE', estado: 'CONFIRMADA' },
    });
    const list = await request(BASE)
      .get('/ventas?estadoComprobante=PENDIENTE&pageSize=50')
      .set('Authorization', auth)
      .expect(200);
    expect(list.body.sinComprobante).toBe(pendingA);
    expect(list.body.data.some((v: { id: string }) => v.id === sale.body.id)).toBe(true);
    expect(
      list.body.data.every(
        (v: { estadoComprobante: string }) => v.estadoComprobante === 'PENDIENTE',
      ),
    ).toBe(true);

    const issued = await request(BASE)
      .get('/ventas?estadoComprobante=EMITIDO')
      .set('Authorization', auth)
      .expect(200);
    expect(issued.body.data.some((v: { id: string }) => v.id === sale.body.id)).toBe(false);

    await request(BASE)
      .get('/ventas?estadoComprobante=OTRO')
      .set('Authorization', auth)
      .expect(400);
  });

  it('SV7-H-10: cliente + regla de fidelización de A se aplican; la regla (mayor) de B no', async () => {
    const marca = `S7HMARCA-${suffix}`;
    const productA = await mkProduct(companyA.id, hierA, { marca });
    const productB = await mkProduct(companyB.id, hierB, { marca });
    await mkBatch(companyA.id, productA.id, 10);
    await mkBatch(companyB.id, productB.id, 10);
    await prisma.reglaFidelizacion.create({
      data: {
        businessId: companyA.id,
        nombre: `S-V1-07 H regla A ${suffix}`,
        nivelRequerido: 'NUEVO',
        descuentoPorcentaje: 10,
        marca,
      },
    });
    await prisma.reglaFidelizacion.create({
      data: {
        businessId: companyB.id,
        nombre: `S-V1-07 H regla B ${suffix}`,
        nivelRequerido: 'NUEVO',
        descuentoPorcentaje: 50,
        marca,
      },
    });

    const res = await request(BASE)
      .post('/ventas')
      .set('Authorization', bearer(legacyUserA.id, companyB.id))
      .send({
        canal: 'presencial',
        clienteId: customerA.id,
        items: [{ productoId: productA.id, cantidad: 2 }],
      })
      .expect(201);

    expect(res.body.clienteId).toBe(customerA.id);
    expect(Number(res.body.total)).toBe(18);
    const item = await prisma.ventaItem.findFirstOrThrow({ where: { ventaId: res.body.id } });
    expect(Number(item.descuentoFidelizacionPorcentaje)).toBe(10);
    expect(item.reglaFidelizacionId).not.toBeNull();
  });

  it('SV7-H-11: descuento sin motivo → 400, mayor que la línea → 400; producto inactivo → 422', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const inactive = await mkProduct(companyA.id, hierA, { activo: false });
    const batchA = await mkBatch(companyA.id, productA.id, 10);
    await mkBatch(companyA.id, inactive.id, 10);
    const key = randomUUID();
    const auth = bearer(legacyUserA.id, companyA.id);

    // D-SAL-06: every manual discount carries its reason.
    const noReason = await request(BASE)
      .post('/ventas')
      .set('Authorization', auth)
      .send({
        canal: 'presencial',
        items: [{ productoId: productA.id, cantidad: 1, descuentoItem: 5 }],
        idempotencyKey: key,
      })
      .expect(400);
    expect(noReason.body.message).toBe('MOTIVO_DESCUENTO_REQUERIDO');
    const tooMuch = await request(BASE)
      .post('/ventas')
      .set('Authorization', auth)
      .send({
        canal: 'presencial',
        items: [
          { productoId: productA.id, cantidad: 1, descuentoItem: 11, motivoDescuento: 'Cliente' },
        ],
        idempotencyKey: key,
      })
      .expect(400);
    expect(tooMuch.body.message).toBe('DESCUENTO_EXCEDE_LINEA');
    expect(await prisma.venta.count({ where: { idempotencyKey: key } })).toBe(0);
    expect(await batchQuantity(batchA.id)).toBe(10);

    const unprocessable = await request(BASE)
      .post('/ventas')
      .set('Authorization', auth)
      .send({ canal: 'presencial', items: [{ productoId: inactive.id, cantidad: 1 }] })
      .expect(422);
    expect(unprocessable.body.message).toBe('PRODUCTO_INACTIVO');
  });

  // D-SAL-06 (SSD-SAL-001 §37.3): a seller discounts up to the business's cap; over it, an Owner,
  // Admin or Encargado authorizes with their own credentials. SALES_ADJUST needs nobody.
  it('SV7-H-11b: tope de descuento: el vendedor hasta el tope, por encima autoriza otro', async () => {
    const product = await mkProduct(companyA.id, hierA);
    await mkBatch(companyA.id, product.id, 100);
    const owner = bearer(legacyUserA.id, companyA.id);
    const line = (descuentoItem: number) => ({
      productoId: product.id,
      cantidad: 10, // $100
      descuentoItem,
      motivoDescuento: 'Cliente frecuente',
    });

    const vendedorUsuario = await prisma.usuario.create({
      data: {
        businessId: companyA.id,
        nombre: `S-V1-07 HTTP vendedor ${suffix}`,
        email: `s-v1-07-http-vendedor-${suffix}@example.test`,
        activo: true,
        rol: 'VENDEDOR',
      },
      select: { id: true },
    });
    await seedUsuarioPermissions(prisma, [vendedorUsuario.id], ['ventas.crear', 'ventas.ver']);
    const vendedorUser = await prisma.user.create({
      data: {
        email: `s-v1-07-http-user-vendedor-${suffix}@example.test`,
        nombre: 'S V1-07 HTTP vendedor',
        usuarioId: vendedorUsuario.id,
      },
      select: { id: true },
    });
    userIds.push(vendedorUser.id);
    await prisma.membership.create({
      data: {
        userId: vendedorUser.id,
        businessId: companyA.id,
        role: 'VENDEDOR',
        status: 'ACTIVE',
      },
    });
    const vendedor = bearer(vendedorUsuario.id, companyA.id);
    const ownerEmail = `s-v1-07-http-a-${suffix}@example.test`;
    const ownerSecret = randomUUID();
    await prisma.usuario.update({
      where: { id: legacyUserA.id },
      data: { passwordHash: await bcrypt.hash(ownerSecret, 4) },
    });

    try {
      await request(BASE)
        .put('/ventas/configuracion')
        .set('Authorization', owner)
        .send({ topeDescuentoManual: 10 })
        .expect(200);
      const settings = await request(BASE)
        .get('/ventas/configuracion')
        .set('Authorization', vendedor)
        .expect(200);
      expect(settings.body).toEqual({ topeDescuentoManual: 10 });
      if (AUTHZ_ENFORCE) {
        await request(BASE)
          .put('/ventas/configuracion')
          .set('Authorization', vendedor)
          .send({ topeDescuentoManual: 90 })
          .expect(403);
      }

      // Within the cap: 5 % of the line.
      const within = await request(BASE)
        .post('/ventas')
        .set('Authorization', vendedor)
        .send({ canal: 'presencial', clienteId: customerA.id, items: [line(5)] })
        .expect(201);
      expect(within.body.total).toBe('95');
      const item = await prisma.ventaItem.findFirstOrThrow({ where: { ventaId: within.body.id } });
      expect(item.motivoDescuento).toBe('Cliente frecuente');

      // Over the cap: the quote warns, the sale asks for someone else.
      const quote = await request(BASE)
        .post('/ventas/cotizacion')
        .set('Authorization', vendedor)
        .send({ canal: 'presencial', items: [line(50)] })
        .expect(200);
      expect(quote.body).toMatchObject({ topeDescuento: '10', descuentoSobreTope: true });
      const asks = await request(BASE)
        .post('/ventas')
        .set('Authorization', vendedor)
        .send({ canal: 'presencial', items: [line(50)] })
        .expect(403);
      expect(asks.body.message).toBe('DESCUENTO_REQUIERE_AUTORIZACION');
      await request(BASE)
        .post('/ventas')
        .set('Authorization', vendedor)
        .send({
          canal: 'presencial',
          items: [line(50)],
          autorizacionDescuento: { email: ownerEmail, password: randomUUID() },
        })
        .expect(401);

      const authorized = await request(BASE)
        .post('/ventas')
        .set('Authorization', vendedor)
        .send({
          canal: 'presencial',
          clienteId: customerA.id,
          items: [line(50)],
          autorizacionDescuento: { email: ownerEmail, password: ownerSecret },
        })
        .expect(201);
      expect(authorized.body.total).toBe('50');
      const authorization = await prisma.autorizacion.findFirstOrThrow({
        where: { entidadId: authorized.body.id },
      });
      expect(authorization).toMatchObject({
        operacion: 'ventas.descuentoSobreTope',
        autorizadorId: legacyUserA.id,
      });
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { entidadId: authorized.body.id, accion: 'CREATE' },
      });
      expect(audit.valoresPosteriores).toMatchObject({
        descuentoAutorizadoPor: legacyUserA.id,
        descuentos: [{ monto: '50', porcentaje: '50', motivo: 'Cliente frecuente' }],
      });

      // SALES_ADJUST (the Owner) discounts over the cap without anyone else.
      if (AUTHZ_ENFORCE) {
        await request(BASE)
          .post('/ventas')
          .set('Authorization', owner)
          .send({ canal: 'presencial', clienteId: customerA.id, items: [line(50)] })
          .expect(201);
      }
    } finally {
      await request(BASE)
        .put('/ventas/configuracion')
        .set('Authorization', owner)
        .send({ topeDescuentoManual: 0 });
      await prisma.usuario.update({ where: { id: legacyUserA.id }, data: { passwordHash: null } });
    }
  });

  it('SV7-H-12 (idempotencia cross-tenant, D-SAL-12): B reusando la key de A crea su propia venta y nada se filtra', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const productB = await mkProduct(companyB.id, hierB);
    const batchA = await mkBatch(companyA.id, productA.id, 10);
    const batchB = await mkBatch(companyB.id, productB.id, 10);
    const key = randomUUID();

    const saleA = await request(BASE)
      .post('/ventas')
      .set('Authorization', bearer(legacyUserA.id, companyA.id))
      .send({
        canal: 'presencial',
        clienteId: customerA.id,
        items: [{ productoId: productA.id, cantidad: 1 }],
        idempotencyKey: key,
      })
      .expect(201);

    // D-SAL-12 (SSD-SAL-001): the key is unique per business. B's lookup does not see A's sale
    // and B gets a sale of its own; nothing of A's comes back.
    const res = await request(BASE)
      .post('/ventas')
      .set('Authorization', bearer(legacyUserB.id, companyB.id))
      .send({
        canal: 'presencial',
        clienteId: customerB.id,
        items: [{ productoId: productB.id, cantidad: 1 }],
        idempotencyKey: key,
      })
      .expect(201);
    expect(res.body.businessId).toBe(companyB.id);
    expect(JSON.stringify(res.body)).not.toContain(saleA.body.id);

    expect(await prisma.venta.count({ where: { idempotencyKey: key } })).toBe(2);
    expect(await batchQuantity(batchA.id)).toBe(9);
    expect(await batchQuantity(batchB.id)).toBe(9);
  });

  // ----------------------------------- Payments over HTTP (route as registered)

  it('SV7-H-13: POST /ventas/:id/pagos (transferencia) con claim B → 201 { pago, saldo }, AuditLog PAGO, sin MovimientoCaja', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id);

    const res = await request(BASE)
      .post(`/ventas/${saleA.id}/pagos`)
      .set('Authorization', bearer(legacyUserA.id, companyB.id))
      .send({ medio: 'transferencia', monto: 5, referencia: 'REF-H1' })
      .expect(201);

    expect(res.body.saldo).toBe('15');
    expect(res.body.pago).toMatchObject({
      businessId: companyA.id,
      usuarioId: legacyUserA.id,
      ventaId: saleA.id,
      medio: 'transferencia',
      estado: 'APROBADO',
      referencia: 'REF-H1',
    });
    const audit = await prisma.auditLog.findMany({
      where: { entidadId: res.body.pago.id, accion: 'PAGO' },
    });
    expect(audit).toHaveLength(1);
    expect(audit[0].businessId).toBe(companyA.id);
    // Non-cash payments must not affect the cash drawer.
    expect(await cashMovements(res.body.pago.id)).toHaveLength(0);
  });

  it('SV7-H-14: POST /ventas/:id/pagos efectivo — registra Pago, vuelto y MovimientoCaja; caja cerrada: 409', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id);
    const auth = bearer(legacyUserA.id, companyA.id);

    await setCashOpen(true);
    const paid = await request(BASE)
      .post(`/ventas/${saleA.id}/pagos`)
      .set('Authorization', auth)
      .send({ medio: 'efectivo', monto: 10, montoRecibido: 15 })
      .expect(201);
    expect(paid.body.saldo).toBe('10');
    expect(Number(paid.body.pago.vuelto)).toBe(5);
    const movements = await cashMovements(paid.body.pago.id);
    expect(movements).toHaveLength(1);
    expect(movements[0]).toMatchObject({
      cajaId: cashRegisterA.id,
      aperturaCajaId: openingA.id,
      usuarioId: legacyUserA.id,
      tipo: 'Venta',
      referenciaId: paid.body.pago.id,
    });
    expect(Number(movements[0].monto)).toBe(10);

    await request(BASE)
      .post(`/ventas/${saleA.id}/pagos`)
      .set('Authorization', auth)
      .send({ medio: 'efectivo', monto: 5, montoRecibido: 1 })
      .expect(400);

    await setCashOpen(false);
    try {
      const closed = await request(BASE)
        .post(`/ventas/${saleA.id}/pagos`)
        .set('Authorization', auth)
        .send({ medio: 'efectivo', monto: 5 })
        .expect(409);
      expect(closed.body.message).toBe('CAJA_CERRADA');
    } finally {
      await setCashOpen(true);
    }
    expect(await prisma.pago.count({ where: { ventaId: saleA.id } })).toBe(1);
  });

  it('SV7-H-14b: con la caja en arqueo, un cobro en efectivo → 409 CAJA_CERRADA y no deja Pago ni MovimientoCaja', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id);
    const auth = bearer(legacyUserA.id, companyA.id);
    await setCashOpen(true);
    await prisma.caja.update({ where: { id: cashRegisterA.id }, data: { estado: 'EN_ARQUEO' } });
    try {
      const refused = await request(BASE)
        .post(`/ventas/${saleA.id}/pagos`)
        .set('Authorization', auth)
        .send({ medio: 'efectivo', monto: 5 })
        .expect(409);
      expect(refused.body.message).toBe('CAJA_CERRADA');
      expect(await prisma.pago.count({ where: { ventaId: saleA.id } })).toBe(0);

      // Non-cash payments do not touch the register and keep working.
      await request(BASE)
        .post(`/ventas/${saleA.id}/pagos`)
        .set('Authorization', auth)
        .send({ medio: 'transferencia', monto: 5 })
        .expect(201);
    } finally {
      await prisma.caja.update({ where: { id: cashRegisterA.id }, data: { estado: 'CERRADA' } });
    }
  });

  it('SV7-H-14c: dos cobros en efectivo simultáneos quedan serializados y ambos en la apertura', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id);
    const auth = bearer(legacyUserA.id, companyA.id);
    await setCashOpen(true);
    const pay = () =>
      request(BASE)
        .post(`/ventas/${saleA.id}/pagos`)
        .set('Authorization', auth)
        .send({ medio: 'efectivo', monto: 6 });
    const [first, second] = await Promise.all([pay(), pay()]);
    expect([first.status, second.status]).toEqual([201, 201]);
    const movements = await prisma.movimientoCaja.findMany({
      where: { referenciaId: { in: [first.body.pago.id, second.body.pago.id] } },
    });
    expect(movements).toHaveLength(2);
    expect(movements.every((m) => m.aperturaCajaId === openingA.id)).toBe(true);
  });

  it('SV7-H-14d: misma idempotencyKey → el mismo Pago, una sola vez; en otra venta → 409', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id);
    const otherSale = await mkSale(companyA.id, legacyUserA.id, productA.id);
    const auth = bearer(legacyUserA.id, companyA.id);
    const key = `retry-${saleA.id}`;
    const pay = (saleId: string) =>
      request(BASE)
        .post(`/ventas/${saleId}/pagos`)
        .set('Authorization', auth)
        .send({ medio: 'transferencia', monto: 7, idempotencyKey: key });

    // A double click: both at once, and a later retry.
    const [first, second] = await Promise.all([pay(saleA.id), pay(saleA.id)]);
    const retry = await pay(saleA.id);
    expect([first.status, second.status, retry.status]).toEqual([201, 201, 201]);
    expect(new Set([first.body.pago.id, second.body.pago.id, retry.body.pago.id]).size).toBe(1);
    expect(retry.body.saldo).toBe('13');
    expect(await prisma.pago.count({ where: { ventaId: saleA.id } })).toBe(1);

    const reused = await pay(otherSale.id).expect(409);
    expect(reused.body.message).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(await prisma.pago.count({ where: { ventaId: otherSale.id } })).toBe(0);
  });

  it('SV7-H-14e: dos cobros distintos simultáneos nunca suman más que la venta', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id); // total 20
    const auth = bearer(legacyUserA.id, companyA.id);
    const pay = () =>
      request(BASE)
        .post(`/ventas/${saleA.id}/pagos`)
        .set('Authorization', auth)
        .send({ medio: 'transferencia', monto: 15 });
    const statuses = (await Promise.all([pay(), pay()])).map((r) => r.status).sort();
    expect(statuses).toEqual([201, 400]);
    expect(await prisma.pago.count({ where: { ventaId: saleA.id } })).toBe(1);
  });

  it('SV7-H-15: POST /ventas/:id/pagos sobrepago → 400 PAGO_EXCEDE_SALDO; venta anulada → 409 VENTA_ANULADA', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id);
    const annulled = await mkSale(companyA.id, legacyUserA.id, productA.id, { estado: 'ANULADA' });
    const auth = bearer(legacyUserA.id, companyA.id);

    const over = await request(BASE)
      .post(`/ventas/${saleA.id}/pagos`)
      .set('Authorization', auth)
      .send({ medio: 'transferencia', monto: 21 })
      .expect(400);
    expect(over.body.message).toBe('PAGO_EXCEDE_SALDO');
    const gone = await request(BASE)
      .post(`/ventas/${annulled.id}/pagos`)
      .set('Authorization', auth)
      .send({ medio: 'transferencia', monto: 1 })
      .expect(409);
    expect(gone.body.message).toBe('VENTA_ANULADA');
    expect(await prisma.pago.count({ where: { ventaId: { in: [saleA.id, annulled.id] } } })).toBe(
      0,
    );
  });

  it('SV7-H-16: POST /ventas/:id/pagos de otro tenant → 404 y B intacto (ambos claims)', async () => {
    const productB = await mkProduct(companyB.id, hierB);
    const saleB = await mkSale(companyB.id, legacyUserB.id, productB.id);

    for (const claim of [companyA.id, companyB.id]) {
      await request(BASE)
        .post(`/ventas/${saleB.id}/pagos`)
        .set('Authorization', bearer(legacyUserA.id, claim))
        .send({ medio: 'transferencia', monto: 5 })
        .expect(404);
    }
    expect(await prisma.pago.count({ where: { ventaId: saleB.id } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { ventaId: saleB.id } })).toBe(0);
  });

  it('SV7-H-17: GET /ventas/:ventaId/pagos (handler de Payments) con claim B + Membership A; otro tenant → 404', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const productB = await mkProduct(companyB.id, hierB);
    const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id);
    const saleB = await mkSale(companyB.id, legacyUserB.id, productB.id);
    const auth = bearer(legacyUserA.id, companyB.id);

    await request(BASE)
      .post(`/ventas/${saleA.id}/pagos`)
      .set('Authorization', auth)
      .send({ medio: 'transferencia', monto: 5 })
      .expect(201);

    const res = await request(BASE)
      .get(`/ventas/${saleA.id}/pagos`)
      .set('Authorization', auth)
      .expect(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0]).toMatchObject({ businessId: companyA.id, ventaId: saleA.id });

    for (const claim of [companyA.id, companyB.id]) {
      await request(BASE)
        .get(`/ventas/${saleB.id}/pagos`)
        .set('Authorization', bearer(legacyUserA.id, claim))
        .expect(404);
    }
  });

  it('SV7-H-18: el POST de pagos registra MovimientoCaja y conserva el contrato { pago, saldo }', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id);
    await setCashOpen(true);

    // The canonical payment route keeps the POS response contract and must
    // register the cash collection against the active opening.
    const res = await request(BASE)
      .post(`/ventas/${saleA.id}/pagos`)
      .set('Authorization', bearer(legacyUserA.id, companyA.id))
      .send({ medio: 'efectivo', monto: 4 })
      .expect(201);
    expect(res.body).toHaveProperty('pago');
    expect(res.body).toHaveProperty('saldo', '16');
    const movements = await cashMovements(res.body.pago.id);
    expect(movements).toHaveLength(1);
    expect(movements[0].tipo).toBe('Venta');
    expect(Number(movements[0].monto)).toBe(4);
  });

  // D-SAL-02 (SSD-SAL-001): void a counter sale the same day, with a reason. The seed gives the
  // Owner ventas.anular (legacy rule, shadow); the role matrix gives SALES_CANCEL (enforce).
  const VOID_GRANTS = ['ventas.crear', 'ventas.ver', 'ventas.anular'];
  it('SV7-H-18e: POST /ventas/:id/anular → stock a su lote, efectivo sale de la caja, pagos cancelados, auditoría', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const batchA = await mkBatch(companyA.id, productA.id, 10);
    const auth = bearer(legacyUserA.id, companyA.id, VOID_GRANTS);
    await setCashOpen(true);
    const sale = await request(BASE)
      .post('/ventas')
      .set('Authorization', auth)
      .send({
        canal: 'presencial',
        clienteId: customerA.id,
        items: [{ productoId: productA.id, cantidad: 3 }],
      })
      .expect(201);
    await request(BASE)
      .post(`/ventas/${sale.body.id}/pagos`)
      .set('Authorization', auth)
      .send({ medio: 'efectivo', monto: 20 })
      .expect(201);
    await request(BASE)
      .post(`/ventas/${sale.body.id}/pagos`)
      .set('Authorization', auth)
      .send({ medio: 'transferencia', monto: 10, referencia: 'op-7' })
      .expect(201);
    expect(await batchQuantity(batchA.id)).toBe(7);

    // Legacy rule (shadow): without the ventas.anular grant the void is refused.
    if (!AUTHZ_ENFORCE) {
      await request(BASE)
        .post(`/ventas/${sale.body.id}/anular`)
        .set('Authorization', auth)
        .send({ motivo: 'sin permiso' })
        .expect(403);
    }
    await replaceUsuarioPermissions(prisma, legacyUserA.id, VOID_GRANTS);
    try {
      await request(BASE)
        .post(`/ventas/${sale.body.id}/anular`)
        .set('Authorization', auth)
        .send({ motivo: '' })
        .expect(400);

      const res = await request(BASE)
        .post(`/ventas/${sale.body.id}/anular`)
        .set('Authorization', auth)
        .send({ motivo: 'Cargué mal la cantidad' })
        .expect(200);
      expect(res.body).toMatchObject({
        estado: 'ANULADA',
        anuladaPorId: legacyUserA.id,
        motivoAnulacion: 'Cargué mal la cantidad',
        efectivoDevuelto: '20',
      });
      expect(res.body.reintegrosManuales).toEqual([
        expect.objectContaining({ medio: 'transferencia', monto: '10', referencia: 'op-7' }),
      ]);
      expect(await batchQuantity(batchA.id)).toBe(10);
      const back = await prisma.movimientoCaja.findMany({ where: { referenciaId: sale.body.id } });
      expect(back).toHaveLength(1);
      expect(back[0]).toMatchObject({ tipo: 'Devolucion', aperturaCajaId: openingA.id });
      expect(Number(back[0].monto)).toBe(20);
      expect(
        await prisma.pago.count({ where: { ventaId: sale.body.id, estado: 'APROBADO' } }),
      ).toBe(0);
      expect(
        await prisma.auditLog.count({
          where: { entidadId: sale.body.id, accion: 'VENTA_ANULADA', businessId: companyA.id },
        }),
      ).toBe(1);

      const again = await request(BASE)
        .post(`/ventas/${sale.body.id}/anular`)
        .set('Authorization', auth)
        .send({ motivo: 'otra vez' })
        .expect(409);
      expect(again.body.message).toBe('VENTA_ANULADA');
      expect(await batchQuantity(batchA.id)).toBe(10);
    } finally {
      await replaceUsuarioPermissions(prisma, legacyUserA.id, ['ventas.crear', 'ventas.ver']);
    }
  });

  it('SV7-H-18f: anular una venta de otro día → 409 ANULACION_FUERA_DE_PLAZO; de otro negocio → 404', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const productB = await mkProduct(companyB.id, hierB);
    const old = await mkSale(companyA.id, legacyUserA.id, productA.id);
    await replaceUsuarioPermissions(prisma, legacyUserA.id, VOID_GRANTS);
    try {
      await prisma.venta.update({
        where: { id: old.id },
        data: { createdAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000) },
      });
      const late = await request(BASE)
        .post(`/ventas/${old.id}/anular`)
        .set('Authorization', bearer(legacyUserA.id, companyA.id, VOID_GRANTS))
        .send({ motivo: 'tarde' })
        .expect(409);
      expect(late.body.message).toBe('ANULACION_FUERA_DE_PLAZO');

      const saleB = await mkSale(companyB.id, legacyUserB.id, productB.id);
      await request(BASE)
        .post(`/ventas/${saleB.id}/anular`)
        .set('Authorization', bearer(legacyUserA.id, companyA.id, VOID_GRANTS))
        .send({ motivo: 'ajena' })
        .expect(404);
      expect((await prisma.venta.findUniqueOrThrow({ where: { id: saleB.id } })).estado).toBe(
        'CONFIRMADA',
      );
    } finally {
      await replaceUsuarioPermissions(prisma, legacyUserA.id, ['ventas.crear', 'ventas.ver']);
    }
  });

  // D-SAL-04 (SSD-SAL-001): the sale and its payments in one transaction — all or nothing.
  it('SV7-H-18b: POST /ventas con pagos[] → venta cobrada en un paso, vuelto y MovimientoCaja', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const batchA = await mkBatch(companyA.id, productA.id, 10);
    await setCashOpen(true);

    const res = await request(BASE)
      .post('/ventas')
      .set('Authorization', bearer(legacyUserA.id, companyA.id))
      .send({
        canal: 'presencial',
        items: [{ productoId: productA.id, cantidad: 4 }],
        pagos: [
          { medio: 'efectivo', monto: 30, montoRecibido: 50 },
          { medio: 'transferencia', monto: 10, referencia: 'op-1' },
        ],
      })
      .expect(201);

    expect(res.body.saldo).toBe('0');
    expect(res.body.pagos).toHaveLength(2);
    expect(Number(res.body.pagos[0].vuelto)).toBe(20);
    expect(await prisma.pago.count({ where: { ventaId: res.body.id, estado: 'APROBADO' } })).toBe(
      2,
    );
    const movements = await cashMovements(res.body.pagos[0].id);
    expect(movements).toHaveLength(1);
    expect(Number(movements[0].monto)).toBe(30);
    expect(await cashMovements(res.body.pagos[1].id)).toHaveLength(0);
    expect(await batchQuantity(batchA.id)).toBe(6);
  });

  // D-SAL-05 (SSD-SAL-001 §37.3, C): until Cuenta corriente exists, what is left owed needs a
  // known customer; a walk-in customer pays the whole sale at once.
  it('SV7-H-18f: venta con saldo sin cliente → 422; consumidor final pagando todo o cliente con saldo → 201', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const batchA = await mkBatch(companyA.id, productA.id, 10);
    const auth = bearer(legacyUserA.id, companyA.id);
    const key = randomUUID();
    const items = [{ productoId: productA.id, cantidad: 2 }];

    const unpaid = await request(BASE)
      .post('/ventas')
      .set('Authorization', auth)
      .send({ canal: 'presencial', idempotencyKey: key, items })
      .expect(422);
    expect(unpaid.body.message).toBe('VENTA_CON_SALDO_REQUIERE_CLIENTE');
    const partly = await request(BASE)
      .post('/ventas')
      .set('Authorization', auth)
      .send({
        canal: 'presencial',
        idempotencyKey: key,
        items,
        pagos: [{ medio: 'transferencia', monto: 5 }],
      })
      .expect(422);
    expect(partly.body.message).toBe('VENTA_CON_SALDO_REQUIERE_CLIENTE');
    expect(await prisma.venta.count({ where: { idempotencyKey: key } })).toBe(0);
    expect(await batchQuantity(batchA.id)).toBe(10);

    const walkIn = await request(BASE)
      .post('/ventas')
      .set('Authorization', auth)
      .send({ canal: 'presencial', items, pagos: [{ medio: 'transferencia', monto: 20 }] })
      .expect(201);
    expect(walkIn.body).toMatchObject({ clienteId: null, saldo: '0' });
    const owing = await request(BASE)
      .post('/ventas')
      .set('Authorization', auth)
      .send({ canal: 'presencial', clienteId: customerA.id, items })
      .expect(201);
    expect(owing.body).toMatchObject({ clienteId: customerA.id, saldo: '20' });
  });

  it('SV7-H-18c: POST /ventas con pago en efectivo y caja cerrada → 409 y no queda ni venta ni stock descontado', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const batchA = await mkBatch(companyA.id, productA.id, 10);
    const key = randomUUID();

    await setCashOpen(false);
    try {
      const res = await request(BASE)
        .post('/ventas')
        .set('Authorization', bearer(legacyUserA.id, companyA.id))
        .send({
          canal: 'presencial',
          idempotencyKey: key,
          items: [{ productoId: productA.id, cantidad: 2 }],
          pagos: [{ medio: 'efectivo', monto: 20 }],
        })
        .expect(409);
      expect(res.body.message).toBe('CAJA_CERRADA');
    } finally {
      await setCashOpen(true);
    }
    expect(await prisma.venta.count({ where: { idempotencyKey: key } })).toBe(0);
    expect(await batchQuantity(batchA.id)).toBe(10);
  });

  // D-SAL-13 (SSD-SAL-001 §37.3, A): quotes and rejected payment attempts leave daily totals per
  // business — only counts, nothing about people — and each business sees only its own.
  it('SV7-H-18g: cotizaciones y cobros rechazados suman en el contador del día del negocio', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    await mkBatch(companyA.id, productA.id, 10);
    const auth = bearer(legacyUserA.id, companyA.id);
    const counter = () =>
      prisma.ventaContadorDiario.findMany({
        where: { businessId: { in: [companyA.id, companyB.id] } },
      });
    const before = await counter();
    const of = (rows: typeof before, id: string) =>
      rows.find((r) => r.businessId === id) ?? { cotizaciones: 0, cobrosRechazados: 0 };

    await request(BASE)
      .post('/ventas/cotizacion')
      .set('Authorization', auth)
      .send({ canal: 'presencial', items: [{ productoId: productA.id, cantidad: 1 }] })
      .expect(200);
    await request(BASE)
      .post('/ventas')
      .set('Authorization', auth)
      .send({
        canal: 'presencial',
        items: [{ productoId: productA.id, cantidad: 1 }],
        pagos: [{ medio: 'transferencia', monto: 11 }],
      })
      .expect(400);

    const after = await counter();
    expect(of(after, companyA.id).cotizaciones).toBe(of(before, companyA.id).cotizaciones + 1);
    expect(of(after, companyA.id).cobrosRechazados).toBe(
      of(before, companyA.id).cobrosRechazados + 1,
    );
    expect(of(after, companyB.id)).toMatchObject({
      cotizaciones: of(before, companyB.id).cotizaciones,
      cobrosRechazados: of(before, companyB.id).cobrosRechazados,
    });
    expect(Object.keys(after[0] ?? {}).sort((x, y) => x.localeCompare(y))).toEqual(
      ['businessId', 'cobrosRechazados', 'cotizaciones', 'dia', 'updatedAt'].sort((x, y) =>
        x.localeCompare(y),
      ),
    );
  });

  it('SV7-H-18d: POST /ventas con pagos que superan el total → 400 PAGO_EXCEDE_SALDO y nada persiste', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const batchA = await mkBatch(companyA.id, productA.id, 10);
    const key = randomUUID();

    const res = await request(BASE)
      .post('/ventas')
      .set('Authorization', bearer(legacyUserA.id, companyA.id))
      .send({
        canal: 'presencial',
        idempotencyKey: key,
        items: [{ productoId: productA.id, cantidad: 1 }],
        pagos: [{ medio: 'transferencia', monto: 11 }],
      })
      .expect(400);
    expect(res.body.message).toBe('PAGO_EXCEDE_SALDO');
    expect(await prisma.venta.count({ where: { idempotencyKey: key } })).toBe(0);
    expect(await batchQuantity(batchA.id)).toBe(10);
  });

  // ---------------------------------------------------------- fail-closed

  it('SV7-H-19: sin Membership ACTIVE o SUSPENDED → 403 fail-closed en todas las rutas', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id);

    for (const legacyId of [legacyUserWithoutMemberships.id, legacySuspendedUser.id]) {
      const auth = bearer(legacyId, companyA.id);
      const quoteBody = { canal: 'presencial', items: [{ productoId: productA.id, cantidad: 1 }] };
      await request(BASE).get('/ventas/productos?search=ab').set('Authorization', auth).expect(403);
      await request(BASE)
        .post('/ventas/cotizacion')
        .set('Authorization', auth)
        .send(quoteBody)
        .expect(403);
      await request(BASE).post('/ventas').set('Authorization', auth).send(quoteBody).expect(403);
      await request(BASE).get('/ventas').set('Authorization', auth).expect(403);
      await request(BASE).get(`/ventas/${saleA.id}`).set('Authorization', auth).expect(403);
      await request(BASE)
        .get(`/ventas/${saleA.id}/comprobante`)
        .set('Authorization', auth)
        .expect(403);
      await request(BASE)
        .post(`/ventas/${saleA.id}/pagos`)
        .set('Authorization', auth)
        .send({ medio: 'transferencia', monto: 1 })
        .expect(403);
      await request(BASE).get(`/ventas/${saleA.id}/pagos`).set('Authorization', auth).expect(403);
    }
    expect(await prisma.pago.count({ where: { ventaId: saleA.id } })).toBe(0);
  });

  it('SV7-H-20: token type=cliente → 403 en todas las rutas (con y sin permisos forjados)', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id);

    // A customer token carries no permissions in production (403 from
    // PermissionsGuard); the second variant forges the permissions to prove
    // BusinessContext rejects non-usuario identities on its own.
    for (const permissions of [[], ['ventas.crear', 'ventas.ver']]) {
      const auth = bearer(customerA.id, companyA.id, permissions, 'cliente');
      const body = { canal: 'presencial', items: [{ productoId: productA.id, cantidad: 1 }] };
      await request(BASE).get('/ventas/productos?search=ab').set('Authorization', auth).expect(403);
      await request(BASE)
        .post('/ventas/cotizacion')
        .set('Authorization', auth)
        .send(body)
        .expect(403);
      await request(BASE).post('/ventas').set('Authorization', auth).send(body).expect(403);
      await request(BASE).get('/ventas').set('Authorization', auth).expect(403);
      await request(BASE).get(`/ventas/${saleA.id}`).set('Authorization', auth).expect(403);
      await request(BASE)
        .get(`/ventas/${saleA.id}/comprobante`)
        .set('Authorization', auth)
        .expect(403);
      await request(BASE)
        .post(`/ventas/${saleA.id}/pagos`)
        .set('Authorization', auth)
        .send({ medio: 'transferencia', monto: 1 })
        .expect(403);
      await request(BASE).get(`/ventas/${saleA.id}/pagos`).set('Authorization', auth).expect(403);
    }
    expect(await prisma.pago.count({ where: { ventaId: saleA.id } })).toBe(0);
  });

  // -------------------------------------------------------- authorization

  it('SV7-H-21: sin asignaciones actuales → 403 en rutas protegidas; rutas sin permiso siguen abiertas', async () => {
    await withRevokedUsuarioPermissions(
      prisma,
      legacyUserA.id,
      ['ventas.crear', 'ventas.ver'],
      async () => {
        const productA = await mkProduct(companyA.id, hierA);
        await mkBatch(companyA.id, productA.id, 10);
        const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id);
        const auth = bearer(legacyUserA.id, companyA.id, []);
        const key = randomUUID();
        const body = {
          canal: 'presencial',
          items: [{ productoId: productA.id, cantidad: 1 }],
          idempotencyKey: key,
        };

        await request(BASE)
          .post('/ventas/cotizacion')
          .set('Authorization', auth)
          .send(body)
          .expect(403);
        await request(BASE).post('/ventas').set('Authorization', auth).send(body).expect(403);
        await request(BASE)
          .post(`/ventas/${saleA.id}/pagos`)
          .set('Authorization', auth)
          .send({ medio: 'transferencia', monto: 1 })
          .expect(403);
        const listResponse = await request(BASE).get('/ventas').set('Authorization', auth);
        if (listResponse.status !== 403) {
          throw new Error(
            `GET /ventas expected 403 after permission revocation; received ${listResponse.status}: ${JSON.stringify(listResponse.body)}`,
          );
        }
        await request(BASE).get(`/ventas/${saleA.id}`).set('Authorization', auth).expect(403);
        await request(BASE)
          .get(`/ventas/${saleA.id}/comprobante`)
          .set('Authorization', auth)
          .expect(403);
        expect(await prisma.venta.count({ where: { idempotencyKey: key } })).toBe(0);
        expect(await prisma.pago.count({ where: { ventaId: saleA.id } })).toBe(0);

        // No @RequirePermission on these two: in shadow mode Membership alone is enough.
        // In enforce mode they declare CATALOG_VIEW / PAYMENTS_VIEW (AUTH-10), which a role
        // without staff permissions does not hold (OR-B4-006, OR-B4-026).
        const openStatus = AUTHZ_ENFORCE ? 403 : 200;
        await request(BASE)
          .get('/ventas/productos?search=ab')
          .set('Authorization', auth)
          .expect(openStatus);
        await request(BASE)
          .get(`/ventas/${saleA.id}/pagos`)
          .set('Authorization', auth)
          .expect(openStatus);
      },
    );
  });

  it('SV7-H-22 (enforce): el rol en la base de datos, no el JWT, determina acceso de lectura', async () => {
    if (!AUTHZ_ENFORCE) return; // shadow mode: the legacy variant below
    const productA = await mkProduct(companyA.id, hierA);
    const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id);
    // The JWT claims ventas.ver; the database role decides (OR-B4-026).
    const auth = bearer(legacyUserA.id, companyA.id, ['ventas.ver']);
    const reads = ['/ventas', `/ventas/${saleA.id}`, `/ventas/${saleA.id}/comprobante`];

    await withUsuarioRole(prisma, legacyUserA.id, NO_STAFF_ROLE, async () => {
      for (const path of reads) {
        await request(BASE).get(path).set('Authorization', auth).expect(403);
      }
    });
    // ASISTENTE_LOCAL maps to VENDEDOR, which holds SALES_VIEW.
    await withUsuarioRole(prisma, legacyUserA.id, 'ASISTENTE_LOCAL', async () => {
      for (const path of reads) {
        await request(BASE).get(path).set('Authorization', auth).expect(200);
      }
    });
  });

  it('SV7-H-22 (ventas.ver): la base de datos, no el JWT, determina acceso de lectura', async () => {
    // Legacy rule (per-user assignments); in enforce mode the role decides (variant above).
    if (AUTHZ_ENFORCE) return;
    await replaceUsuarioPermissions(prisma, legacyUserA.id, ['ventas.crear']);
    const productA = await mkProduct(companyA.id, hierA);
    const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id);
    const seededOnly = bearer(legacyUserA.id, companyA.id, ['ventas.crear']);
    const withView = bearer(legacyUserA.id, companyA.id, ['ventas.ver']);

    // Seed catalog / AUTH-001 only carry ventas.crear and ventas.anular, so a
    // seeded user cannot read sales. NOT fixed here (SAL-007-04).
    await request(BASE).get('/ventas').set('Authorization', seededOnly).expect(403);
    await request(BASE).get(`/ventas/${saleA.id}`).set('Authorization', seededOnly).expect(403);
    await request(BASE)
      .get(`/ventas/${saleA.id}/comprobante`)
      .set('Authorization', seededOnly)
      .expect(403);

    // The DB grant, not the JWT claim, enables sales reads.
    await replaceUsuarioPermissions(prisma, legacyUserA.id, ['ventas.ver']);
    await request(BASE).get('/ventas').set('Authorization', withView).expect(200);
    await request(BASE).get(`/ventas/${saleA.id}`).set('Authorization', withView).expect(200);
    await request(BASE)
      .get(`/ventas/${saleA.id}/comprobante`)
      .set('Authorization', withView)
      .expect(200);
    await replaceUsuarioPermissions(prisma, legacyUserA.id, ['ventas.crear', 'ventas.ver']);
  });

  // ------------------------------------------------------------------ J1

  it('SV7-H-23 (J1): un Usuario legacy de otra empresa recibe 403 y no se registra nada (ADR-DAT-020)', async () => {
    // La Membership ACTIVE es de A, el Usuario legacy es de B. La venta registra a ese Usuario
    // como vendedor y, desde ADR-DAT-020, esa referencia lleva el negocio: se rechaza el contexto.
    const productA = await mkProduct(companyA.id, hierA);
    const batchA = await mkBatch(companyA.id, productA.id, 10);
    const legacy = await prisma.usuario.findUniqueOrThrow({ where: { id: legacyCrossUser.id } });
    expect(legacy.businessId).toBe(companyB.id);

    await request(BASE)
      .post('/ventas')
      .set('Authorization', bearer(legacyCrossUser.id, companyB.id))
      .send({ canal: 'presencial', items: [{ productoId: productA.id, cantidad: 2 }] })
      .expect(403);

    expect(await batchQuantity(batchA.id)).toBe(10);
    expect(await prisma.venta.count({ where: { usuarioId: legacyCrossUser.id } })).toBe(0);
  });

  // ------------------------------------------------------------- symmetry

  it('SV7-H-24: un miembro de B solo ve B (simetría B→A) y no puede mutar ventas de A', async () => {
    const productA = await mkProduct(companyA.id, hierA);
    const productB = await mkProduct(companyB.id, hierB);
    const saleA = await mkSale(companyA.id, legacyUserA.id, productA.id);
    const saleB = await mkSale(companyB.id, legacyUserB.id, productB.id);
    const auth = bearer(legacyUserB.id, companyA.id);

    const list = await request(BASE)
      .get('/ventas?pageSize=50')
      .set('Authorization', auth)
      .expect(200);
    const ids = list.body.data.map((s: { id: string }) => s.id);
    expect(ids).toContain(saleB.id);
    expect(ids).not.toContain(saleA.id);
    await request(BASE).get(`/ventas/${saleB.id}`).set('Authorization', auth).expect(200);
    await request(BASE).get(`/ventas/${saleA.id}`).set('Authorization', auth).expect(404);
    await request(BASE)
      .post(`/ventas/${saleA.id}/pagos`)
      .set('Authorization', auth)
      .send({ medio: 'transferencia', monto: 5 })
      .expect(404);
    await request(BASE).get(`/ventas/${saleA.id}/pagos`).set('Authorization', auth).expect(404);
    expect(await prisma.pago.count({ where: { ventaId: saleA.id } })).toBe(0);
  });
});
