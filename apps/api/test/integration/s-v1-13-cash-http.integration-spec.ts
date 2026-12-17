import { createHmac, randomUUID } from 'crypto';
import type { ChildProcess } from 'child_process';
import { readFileSync } from 'fs';
import { join } from 'path';
import * as net from 'net';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { PrismaService } from '../../src/prisma/prisma.service';
import {
  replaceUsuarioPermissions,
  seedUsuarioPermissions,
  AUTHZ_ENFORCE,
  NO_STAFF_ROLE,
  withUsuarioRole,
} from './helpers/usuario-permissions.fixture';
import { spawnApi } from './helpers/api-server.fixture';

// S-V1-13 — Cash (/caja) + /autorizaciones: tenant boundary over real HTTP.
//
// Proves that CashRegisterController (7 handlers) and AuthorizationsController
// resolve the Business through BusinessContextService (ACTIVE Membership) and
// NOT through the legacy `empresaId` claim of the JWT:
//
//   token (legacy claim) → JwtAuthGuard → PermissionsGuard → ApprovedDossierGuard
//        → BusinessContextService (Membership ACTIVE → Business → Empresa)
//        → CashRegisterService / AuthorizationsService (untouched) → companyScopeExtension
//
// Real HTTP instead of a TestingModule for the same reason documented in
// s-v1-04-catalog-http.integration-spec.ts (@nestjs/jwt v12 is ESM and does
// not load under jest CJS). It spawns dist/src/main.js, so `nest build` must
// have run first and JWT_SECRET / GOOGLE_* / DATABASE_URL (DISPOSABLE DB) must
// be set.
//
// Everything about the cash business behavior CHARACTERIZES the current code;
// it is not adopted as TO-BE (multi-cash, D-05 threshold, D-06 mechanism and
// the sensitive-operation catalog are still open Owner decisions).
describe('S-V1-13 — Cash + /autorizaciones (HTTP, stack real)', () => {
  const PORT = '3391';
  const BASE = `http://127.0.0.1:${PORT}`;
  const PERM = 'caja.gastos';
  // D-CASH-05: every person of the suite has this cash PIN.
  const PIN = '1234';
  const PASSWORD = 'S-V1-13-password';
  const OPERATION = 'caja.cierreConDiferencia';
  // BR-CASH-043 / D-CASH-25: these tests reopen after earlier closings with an amount of their own.
  const REOPEN = 'Monto de la prueba';

  let server: ChildProcess;
  let prisma: PrismaService;
  let suffix: number;
  let passwordHash: string;

  let companyA: { id: string };
  let companyB: { id: string };
  // BR-CASH-041: a business where the person who counts works alone.
  let companyC: { id: string };
  let cashA: { id: string };
  let cashB: { id: string };
  let cashC: { id: string };
  let legacyUserC: { id: string; email: string };

  // legacy Usuario rows
  let legacyUserA: { id: string; email: string };
  let legacyUserA2: { id: string; email: string }; // incoming user of A
  let authorizerA: { id: string; email: string }; // has caja.gastos
  // company A, VENDEDOR: holds caja.gastos but not CASH_ADJUST (D-CASH-03, R-07)
  let authorizerNoPerm: { id: string; email: string };
  let legacyUserB: { id: string; email: string };
  let legacyUserB2: { id: string; email: string };
  let authorizerB: { id: string; email: string }; // has caja.gastos
  let legacyDivergent: { id: string; email: string }; // legacy empresaId = A, Membership = B
  let legacyNoMembership: { id: string };
  let legacySuspended: { id: string };
  let legacyUnlinked: { id: string };
  let legacyMulti: { id: string };
  let userIds: string[];

  // Fixtures created directly for B (open shift with an unauthorized cash count)
  let openingB: { id: string };
  let movementB: { id: string };
  let cashCountB: { id: string };

  // State produced by the HTTP cycles on A
  let cashCountA: { id: string };

  const b64url = (obj: unknown) => Buffer.from(JSON.stringify(obj)).toString('base64url');

  const tokenFor = (
    userId: string,
    tokenCompanyId: string,
    permissions: string[] = [PERM],
    type: 'usuario' | 'cliente' = 'usuario',
    estadoLegajo: 'APROBADO' | 'PENDIENTE' = 'APROBADO',
  ) => {
    const header = b64url({ alg: 'HS256', typ: 'JWT' });
    const payload = b64url({
      sub: userId,
      email: `s-v1-13-${userId}@example.test`,
      nombre: 'S V1-13',
      // Legacy claim: it still travels in the token and is NOT the tenant
      // authority for this surface.
      empresaId: tokenCompanyId,
      permisos: permissions,
      rol: 'OWNER',
      estadoLegajo,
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

  type Method = 'get' | 'post' | 'patch' | 'put';
  const call = (method: Method, path: string, auth?: string, body?: object) => {
    let req = request(BASE)[method](path);
    if (auth) req = req.set('Authorization', auth);
    return body ? req.send(body) : req;
  };
  // BR-CASH-043 / D-CASH-25: reopening after an earlier closing with an amount of its own.
  const reopen = (auth: string, montoInicial: number) =>
    call('post', '/caja/apertura', auth, { montoInicial, motivoMontoInicial: REOPEN });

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

  // Every persisted Cash resource of one Business (Caja, Apertura, Movimiento,
  // Arqueo, Cierre, Autorizacion), used to prove that a request did not touch it.
  const snapshotCash = async (companyId: string) => {
    const cash = await prisma.caja.findUniqueOrThrow({ where: { businessId: companyId } });
    return JSON.stringify({
      caja: cash,
      aperturas: await prisma.aperturaCaja.findMany({
        where: { cajaId: cash.id },
        orderBy: { id: 'asc' },
      }),
      movimientos: await prisma.movimientoCaja.findMany({
        where: { cajaId: cash.id },
        orderBy: { id: 'asc' },
      }),
      arqueos: await prisma.arqueoCaja.findMany({
        where: { cajaId: cash.id },
        orderBy: { id: 'asc' },
      }),
      cierres: await prisma.cierreCaja.findMany({
        where: { AperturaCaja: { cajaId: cash.id } },
        orderBy: { id: 'asc' },
      }),
      autorizaciones: await prisma.autorizacion.findMany({
        where: { businessId: companyId },
        orderBy: { id: 'asc' },
      }),
    });
  };

  const credentialsOf = (user: { email: string }) => ({ email: user.email, password: PASSWORD });

  // The 11 routes in scope (10 /caja handlers + POST /autorizaciones) with
  // VALID bodies, so a rejection is attributable to the guard/BusinessContext
  // and not to DTO validation.
  const allRoutes = (): Array<[Method, string, object | undefined]> => [
    ['get', '/caja/estado', undefined],
    ['post', '/caja/apertura', { montoInicial: 500 }],
    ['post', '/caja/movimientos', { tipo: 'Gasto', monto: 10, descripcion: 'Compra de hielo' }],
    ['get', '/caja/movimientos', undefined],
    ['get', '/caja/turno/candidatos', undefined],
    [
      'post',
      '/caja/arqueo',
      { usuarioEntranteId: randomUUID(), efectivoContado: 0, pinEntrante: '1234' },
    ],
    [
      'patch',
      `/caja/arqueo/${cashCountB.id}/autorizar`,
      { ...credentialsOf(authorizerA), motivo: 'x' },
    ],
    [
      'patch',
      `/caja/arqueo/${cashCountB.id}/rechazar`,
      { ...credentialsOf(authorizerA), motivo: 'S-V1-13 rechazo' },
    ],
    ['put', '/caja/configuracion', { umbralDiferencia: 5000 }],
    ['get', '/caja/turnos', undefined],
    ['get', '/caja/turnos/00000000-0000-4000-8000-000000000000', undefined],
    ['get', '/caja/pin', undefined],
    ['put', '/caja/pin', { pin: '1234', password: PASSWORD }],
    [
      'post',
      '/caja/movimientos/00000000-0000-4000-8000-000000000000/revertir',
      { motivo: 'S-V1-13 reversión' },
    ],
    ['post', '/caja/cierre', undefined],
    ['post', '/autorizaciones', { operacion: OPERATION, ...credentialsOf(authorizerA) }],
  ];

  const expectAllRoutesRejected = async (auth: string, status: number) => {
    const beforeA = await snapshotCash(companyA.id);
    const beforeB = await snapshotCash(companyB.id);
    for (const [method, path, body] of allRoutes()) {
      const res = await call(method, path, auth, body);
      expect([method, path, res.status]).toEqual([method, path, status]);
    }
    expect(await snapshotCash(companyA.id)).toBe(beforeA);
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    await prisma.$connect();
    suffix = Date.now();
    passwordHash = await bcrypt.hash(PASSWORD, 4);

    companyA = await prisma.empresa.create({
      data: {
        nombre: `S-V1-13 A ${suffix}`,
        slug: `s-v1-13-cash-http-a-${suffix}`,
        configuracion: {},
      },
      select: { id: true },
    });
    companyB = await prisma.empresa.create({
      data: {
        nombre: `S-V1-13 B ${suffix}`,
        slug: `s-v1-13-cash-http-b-${suffix}`,
        configuracion: {},
      },
      select: { id: true },
    });

    companyC = await prisma.empresa.create({
      data: {
        nombre: `S-V1-13 C ${suffix}`,
        slug: `s-v1-13-cash-http-c-${suffix}`,
        configuracion: {},
      },
      select: { id: true },
    });

    const mkLegacyUser = (companyId: string, tag: string, rol: 'OWNER' | 'VENDEDOR' = 'OWNER') =>
      prisma.usuario.create({
        data: {
          businessId: companyId,
          nombre: `S-V1-13 ${tag} ${suffix}`,
          email: `s-v1-13-${tag}-${suffix}@example.test`,
          passwordHash,
          activo: true,
          rol,
        },
        select: { id: true, email: true },
      });

    legacyUserA = await mkLegacyUser(companyA.id, 'a');
    legacyUserA2 = await mkLegacyUser(companyA.id, 'a2');
    authorizerA = await mkLegacyUser(companyA.id, 'authz-a');
    authorizerNoPerm = await mkLegacyUser(companyA.id, 'authz-noperm', 'VENDEDOR');
    legacyUserB = await mkLegacyUser(companyB.id, 'b');
    legacyUserB2 = await mkLegacyUser(companyB.id, 'b2');
    authorizerB = await mkLegacyUser(companyB.id, 'authz-b');
    legacyDivergent = await mkLegacyUser(companyA.id, 'divergent');
    legacyNoMembership = await mkLegacyUser(companyA.id, 'sinmemb');
    legacySuspended = await mkLegacyUser(companyA.id, 'susp');
    legacyUnlinked = await mkLegacyUser(companyA.id, 'sinuser'); // no canonical User
    legacyMulti = await mkLegacyUser(companyA.id, 'multi');
    legacyUserC = await mkLegacyUser(companyC.id, 'c');
    await seedUsuarioPermissions(
      prisma,
      [
        legacyUserA.id,
        legacyUserA2.id,
        authorizerA.id,
        authorizerNoPerm.id, // caja.gastos alone no longer authorizes (D-CASH-03)
        legacyUserB.id,
        legacyUserB2.id,
        authorizerB.id,
        legacyDivergent.id,
        legacyNoMembership.id,
        legacySuspended.id,
        legacyUnlinked.id,
        legacyMulti.id,
        legacyUserC.id,
      ],
      [PERM],
    );
    await prisma.usuario.updateMany({
      where: { businessId: { in: [companyA.id, companyB.id, companyC.id] } },
      data: { pinCajaHash: await bcrypt.hash(PIN, 4) },
    });

    const mkUser = (usuarioId: string, tag: string) =>
      prisma.user.create({
        data: {
          email: `s-v1-13-user-${tag}-${suffix}@example.test`,
          nombre: `S V1-13 ${tag}`,
          usuarioId,
        },
        select: { id: true },
      });

    const userA = await mkUser(legacyUserA.id, 'a');
    const userB = await mkUser(legacyUserB.id, 'b');
    const userDivergent = await mkUser(legacyDivergent.id, 'divergent');
    const userNoMembership = await mkUser(legacyNoMembership.id, 'sinmemb');
    const userSuspended = await mkUser(legacySuspended.id, 'susp');
    const userMulti = await mkUser(legacyMulti.id, 'multi');
    // The incoming user of A also asks for an authorization in CH-22 (D-CASH-03).
    const userA2 = await mkUser(legacyUserA2.id, 'a2');
    const userC = await mkUser(legacyUserC.id, 'c');
    userIds = [
      userC.id,
      userA.id,
      userB.id,
      userDivergent.id,
      userNoMembership.id,
      userSuspended.id,
      userMulti.id,
      userA2.id,
    ];

    const mkMembership = (userId: string, businessId: string, status: 'ACTIVE' | 'SUSPENDED') =>
      prisma.membership.create({ data: { userId, businessId, role: 'OWNER', status } });

    await mkMembership(userA.id, companyA.id, 'ACTIVE');
    await mkMembership(userB.id, companyB.id, 'ACTIVE');
    // legacy empresaId = A, but the canonical authority is Business B
    await mkMembership(userDivergent.id, companyB.id, 'ACTIVE');
    await mkMembership(userSuspended.id, companyA.id, 'SUSPENDED');
    await mkMembership(userMulti.id, companyA.id, 'ACTIVE');
    await mkMembership(userMulti.id, companyB.id, 'ACTIVE');
    await mkMembership(userA2.id, companyA.id, 'ACTIVE');
    await mkMembership(userC.id, companyC.id, 'ACTIVE');
    // userNoMembership: deliberately no Membership; legacyUnlinked: no canonical User.

    cashA = await prisma.caja.create({
      data: { businessId: companyA.id, fondoFijo: 1000 },
      select: { id: true },
    });
    cashC = await prisma.caja.create({
      data: { businessId: companyC.id, fondoFijo: 10000 },
      select: { id: true },
    });
    cashB = await prisma.caja.create({
      data: { businessId: companyB.id, fondoFijo: 2000, estado: 'EN_ARQUEO' },
      select: { id: true },
    });

    // Business B starts with an open shift, a movement and an UNAUTHORIZED cash
    // count (difference 10000 > 5000): cross-tenant targets for A.
    openingB = await prisma.aperturaCaja.create({
      data: {
        businessId: companyB.id,
        cajaId: cashB.id,
        usuarioId: legacyUserB.id,
        montoInicial: 2000,
      },
      select: { id: true },
    });
    movementB = await prisma.movimientoCaja.create({
      data: {
        businessId: companyB.id,
        cajaId: cashB.id,
        aperturaCajaId: openingB.id,
        usuarioId: legacyUserB.id,
        tipo: 'Ingreso',
        monto: 300,
        descripcion: `S-V1-13 B movement ${suffix}`,
      },
      select: { id: true },
    });
    cashCountB = await prisma.arqueoCaja.create({
      data: {
        businessId: companyB.id,
        cajaId: cashB.id,
        aperturaCajaId: openingB.id,
        usuarioId: legacyUserB.id,
        usuarioEntranteId: legacyUserB2.id,
        fondoFijoContado: 2000,
        efectivoVentasContado: 0,
        efectivoDeudasContado: 0,
        gastosRetirosRegistrados: 0,
        efectivoEsperado: 2300,
        efectivoContado: 12300,
        diferencia: 10000,
      },
      select: { id: true },
    });

    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterAll(async () => {
    const companies = [companyA.id, companyB.id, companyC.id];
    const cashIds = [cashA.id, cashB.id, cashC.id];
    // OR-B4-041: these operations leave audit entries, which restrict deleting the
    // authorizations they cite (ADR-DAT-020): they go first.
    await prisma.auditLog.deleteMany({ where: { businessId: { in: companies } } });
    // CH-39 inserts a payment for a sale; it restricts deleting that sale.
    await prisma.pago.deleteMany({ where: { businessId: { in: companies } } });
    // CH-38 inserts sales to measure the shift's sales KPI.
    await prisma.venta.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.arqueoCaja.deleteMany({ where: { cajaId: { in: cashIds } } });
    await prisma.cierreCaja.deleteMany({ where: { AperturaCaja: { cajaId: { in: cashIds } } } });
    await prisma.movimientoCaja.deleteMany({ where: { cajaId: { in: cashIds } } });
    await prisma.aperturaCaja.deleteMany({ where: { cajaId: { in: cashIds } } });
    await prisma.caja.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.autorizacion.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.usuarioPermiso.deleteMany({
      where: { Usuario: { businessId: { in: companies } } },
    });
    await prisma.membership.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.usuario.deleteMany({ where: { businessId: { in: companies } } });
    await prisma.empresa.deleteMany({ where: { id: { in: companies } } });
    await prisma.$disconnect();
    if (server && !server.killed) server.kill();
  });

  // ------------------------------------------------------------------ auth / guards

  it('CH-01: sin token → 401 en las 9 rutas (JwtAuthGuard global intacto)', async () => {
    for (const [method, path, body] of allRoutes()) {
      await call(method, path, undefined, body).expect(401);
    }
  });

  it('CH-02: guards y boundary intactos en el código fuente (INV-03/04/05/07)', () => {
    const read = (file: string) => readFileSync(join(process.cwd(), 'src', file), 'utf8');
    const cashController = read('cash-register/cash-register.controller.ts');
    const authzController = read('authorizations/authorizations.controller.ts');

    for (const source of [cashController, authzController]) {
      expect(source).not.toMatch(/user\.empresaId/);
      expect(source).toContain('BusinessContextService');
      expect(source).toContain('resolveForAuthenticatedUser');
      expect(source).toMatch(/@UseGuards\(ApprovedDossierGuard\)\s*(\/\/[^\n]*)?\s*export class/);
    }
    expect(read('cash-register/cash-register.module.ts')).toContain('BusinessContextModule');
    expect(read('authorizations/authorizations.module.ts')).toContain('BusinessContextModule');

    // `caja.gastos` exactly on POST movimientos; nowhere else (D-CASH-07 dropped it from cierre).
    const decorated = [
      ...cashController.matchAll(/@RequirePermission\('([^']+)'\)\s*@Post\('([^']+)'\)/g),
    ]
      .map((m) => `${m[1]}:${m[2]}`)
      .sort((a, b) => a.localeCompare(b));
    expect(decorated).toEqual([`${PERM}:movimientos`]);
    expect((cashController.match(/^\s*@RequirePermission\(/gm) ?? []).length).toBe(1);
    expect(authzController).not.toMatch(/^\s*@RequirePermission\(/m);
  });

  // ------------------------------------------------------------------ BusinessContext cases 1-3

  it('CH-03 (caso 1): usuario A + Membership A, claim A → opera sobre la Caja de A', async () => {
    const res = await call('get', '/caja/estado', bearer(legacyUserA.id, companyA.id)).expect(200);
    expect(res.body.caja.id).toBe(cashA.id);
    expect(res.body.caja.businessId).toBe(companyA.id);
    expect(res.body.caja.estado).toBe('CERRADA');
    expect(res.body.aperturaVigente).toBeNull();
  });

  it('CH-04 (caso 2): claim B + Membership A → opera sobre A (el claim no es autoridad)', async () => {
    const res = await call('get', '/caja/estado', bearer(legacyUserA.id, companyB.id)).expect(200);
    expect(res.body.caja.id).toBe(cashA.id);
    expect(res.body.caja.businessId).toBe(companyA.id);
    const movements = await call(
      'get',
      '/caja/movimientos',
      bearer(legacyUserA.id, companyB.id),
    ).expect(200);
    expect(movements.body).toEqual([]);
  });

  it('CH-05 (caso 3): Membership B con Usuario legacy de A → 403 en las 9 rutas, nada persistido (D7)', async () => {
    // ADR-DAT-020 / D7: caja, ventas y pedidos registran al Usuario que actuó y esa referencia
    // lleva el negocio. Un Usuario legacy de otro negocio no opera: se rechaza el contexto.
    await expectAllRoutesRejected(bearer(legacyDivergent.id, companyA.id), 403);
    const res = await call('get', '/caja/estado', bearer(legacyDivergent.id, companyA.id)).expect(
      403,
    );
    expect(res.body.message).toMatch(/Usuario de otro negocio/);
  });

  // ------------------------------------------------------------------ BusinessContext cases 4-7 (fail closed)

  it('CH-06 (caso 4): sin Membership ACTIVE → 403 en las 9 rutas, nada persistido', async () => {
    await expectAllRoutesRejected(bearer(legacyNoMembership.id, companyA.id), 403);
    const res = await call(
      'get',
      '/caja/estado',
      bearer(legacyNoMembership.id, companyA.id),
    ).expect(403);
    expect(res.body.message).toMatch(/Sin Membership activa/);
  });

  it('CH-07 (caso 5): Membership SUSPENDED → 403 en las 9 rutas, nada persistido', async () => {
    await expectAllRoutesRejected(bearer(legacySuspended.id, companyA.id), 403);
  });

  it('CH-08 (caso 6): varias Memberships ACTIVE → 409 en las 9 rutas, nada persistido', async () => {
    await expectAllRoutesRejected(bearer(legacyMulti.id, companyA.id), 409);
  });

  it('CH-09 (caso 7): token de cliente → 403 en las 9 rutas; usuario sin User vinculado → 404', async () => {
    await expectAllRoutesRejected(bearer(legacyUserA.id, companyA.id, [PERM], 'cliente'), 403);
    await expectAllRoutesRejected(bearer(legacyUnlinked.id, companyA.id), 404);
  });

  it('CH-10: legajo PENDIENTE → 403 (ApprovedDossierGuard) en las 9 rutas, nada persistido', async () => {
    const auth = bearer(legacyUserA.id, companyA.id, [PERM], 'usuario', 'PENDIENTE');
    await expectAllRoutesRejected(auth, 403);
    const res = await call('get', '/caja/estado', auth).expect(403);
    expect(res.body.message).toMatch(/legajo/i);
  });

  // ------------------------------------------------------------------ authorization regression

  it('CH-11: sin asignación actual de caja.gastos → 403 en POST movimientos; las demás rutas siguen abiertas', async () => {
    await replaceUsuarioPermissions(prisma, legacyUserA.id, []);
    const auth = bearer(legacyUserA.id, companyB.id, []);
    const before = await snapshotCash(companyA.id);
    const assertions = async () => {
      await call('post', '/caja/movimientos', auth, { tipo: 'Gasto', monto: 10 }).expect(403);
      expect(await snapshotCash(companyA.id)).toBe(before);

      // Shadow mode: no legacy permission on these, Membership is enough. Enforce mode: they
      // declare CASH_VIEW (AUTH-10), which a role without staff permissions does not hold.
      const openStatus = AUTHZ_ENFORCE ? 403 : 200;
      await call('get', '/caja/estado', auth).expect(openStatus);
      await call('get', '/caja/movimientos', auth).expect(openStatus);
    };
    // Enforce mode (OR-B4-026): access comes from the role, not from the assignments.
    if (AUTHZ_ENFORCE) await withUsuarioRole(prisma, legacyUserA.id, NO_STAFF_ROLE, assertions);
    else await assertions();
    await replaceUsuarioPermissions(prisma, legacyUserA.id, [PERM]);
  });

  // ------------------------------------------------------------------ cycle 1 on A (characterization)

  it('CH-12: sin apertura vigente → movimiento/arqueo/cierre 400 y listado vacío', async () => {
    const auth = bearer(legacyUserA.id, companyB.id);
    const before = await snapshotCash(companyA.id);

    const movement = await call('post', '/caja/movimientos', auth, {
      tipo: 'Gasto',
      monto: 10,
    }).expect(400);
    expect(movement.body.message).toMatch(/apertura de caja vigente/);
    await call('post', '/caja/arqueo', auth, {
      usuarioEntranteId: legacyUserA2.id,
      pinEntrante: PIN,
      efectivoContado: 0,
    }).expect(400);
    await call('post', '/caja/cierre', auth).expect(400);
    const list = await call('get', '/caja/movimientos', auth).expect(200);
    expect(list.body).toEqual([]);

    expect(await snapshotCash(companyA.id)).toBe(before);
  });

  it('CH-13: apertura (sin permiso especial) → 201 sobre A; B no se toca; segunda apertura → 409', async () => {
    const auth = bearer(legacyUserA.id, companyB.id, []);
    const beforeB = await snapshotCash(companyB.id);

    const res = await call('post', '/caja/apertura', auth, { montoInicial: 1000 }).expect(201);
    expect(res.body.cajaId).toBe(cashA.id);
    expect(res.body.usuarioId).toBe(legacyUserA.id);
    expect(Number(res.body.montoInicial)).toBe(1000);
    expect(res.body.fechaCierre).toBeNull();

    const cash = await prisma.caja.findUniqueOrThrow({ where: { id: cashA.id } });
    expect(cash.estado).toBe('ABIERTA');
    expect(await snapshotCash(companyB.id)).toBe(beforeB);

    await call('post', '/caja/apertura', auth, { montoInicial: -1 }).expect(400);
    const again = await call('post', '/caja/apertura', auth, { montoInicial: 1 }).expect(409);
    expect(again.body.message).toBe('Ya hay una apertura de caja vigente para esta empresa');
    expect(await prisma.aperturaCaja.count({ where: { cajaId: cashA.id } })).toBe(1);

    const status = await call('get', '/caja/estado', auth).expect(200);
    expect(status.body.aperturaVigente.id).toBe(res.body.id);
    expect(status.body.arqueoPendiente).toBeNull();
  });

  it('CH-14: movimiento → 201 en A con caja.gastos (claim B); datos inválidos → 400; B no se toca', async () => {
    const auth = bearer(legacyUserA.id, companyB.id);
    const beforeB = await snapshotCash(companyB.id);

    await call('post', '/caja/movimientos', auth, { tipo: 'Otro', monto: 10 }).expect(400);
    await call('post', '/caja/movimientos', auth, { tipo: 'Gasto', monto: 0 }).expect(400);
    // VAL-CASH-05 (D-CASH-24 batch, 2026-12-17): Gasto, Egreso and Retiro need a description.
    const noReason = await call('post', '/caja/movimientos', auth, {
      tipo: 'Gasto',
      monto: 10,
    }).expect(400);
    expect(noReason.body.message).toMatch(/descripción es obligatoria/);
    await call('post', '/caja/movimientos', auth, {
      tipo: 'Retiro',
      monto: 10,
      descripcion: '  ab ',
    }).expect(400);
    // VAL-CASH-04: at most 200 characters.
    await call('post', '/caja/movimientos', auth, {
      tipo: 'Egreso',
      monto: 10,
      descripcion: 'x'.repeat(201),
    }).expect(400);
    expect(await prisma.movimientoCaja.count({ where: { cajaId: cashA.id } })).toBe(0);

    const res = await call('post', '/caja/movimientos', auth, {
      tipo: 'Gasto',
      monto: 100,
      descripcion: 'S-V1-13',
    }).expect(201);
    expect(res.body.cajaId).toBe(cashA.id);
    expect(res.body.usuarioId).toBe(legacyUserA.id);
    expect(res.body.tipo).toBe('Gasto');
    expect(Number(res.body.monto)).toBe(100);
    expect(await snapshotCash(companyB.id)).toBe(beforeB);

    const list = await call(
      'get',
      '/caja/movimientos',
      bearer(legacyUserA.id, companyA.id, []),
    ).expect(200);
    const ids = list.body.map((m: { id: string }) => m.id);
    expect(ids).toEqual([res.body.id]);
    expect(ids).not.toContain(movementB.id);
  });

  it('CH-15: cierre sin arqueo → 400', async () => {
    const res = await call('post', '/caja/cierre', bearer(legacyUserA.id, companyB.id)).expect(400);
    expect(res.body.message).toBe('No se puede cerrar la caja sin un arqueo previo del turno');
  });

  it('CH-16: arqueo con datos inválidos o usuario entrante ajeno/inexistente → fail closed, nada persistido', async () => {
    const auth = bearer(legacyUserA.id, companyB.id, []);
    const before = await snapshotCash(companyA.id);
    const beforeB = await snapshotCash(companyB.id);

    const same = await call('post', '/caja/arqueo', auth, {
      usuarioEntranteId: legacyUserA.id,
      pinEntrante: PIN,
      efectivoContado: 900,
    }).expect(400);
    expect(same.body.message).toBe('El usuario entrante debe ser distinto del usuario saliente');

    const unknown = await call('post', '/caja/arqueo', auth, {
      usuarioEntranteId: randomUUID(),
      pinEntrante: PIN,
      efectivoContado: 900,
    }).expect(404);
    expect(unknown.body.message).toBe('Usuario entrante no encontrado');

    // Usuario of Business B as incoming user of A → not visible from A
    const crossTenant = await call('post', '/caja/arqueo', auth, {
      usuarioEntranteId: legacyUserB2.id,
      pinEntrante: PIN,
      efectivoContado: 900,
    }).expect(404);
    expect(crossTenant.body.message).toBe('Usuario entrante no encontrado');

    await call('post', '/caja/arqueo', auth, {
      usuarioEntranteId: legacyUserA2.id,
      pinEntrante: PIN,
      efectivoContado: -1,
    }).expect(400);

    expect(await snapshotCash(companyA.id)).toBe(before);
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
  });

  it('CH-17: arqueo válido (sin permiso especial) → 201 sin autorización requerida; caja EN_ARQUEO', async () => {
    const res = await call('post', '/caja/arqueo', bearer(legacyUserA.id, companyB.id, []), {
      usuarioEntranteId: legacyUserA2.id,
      pinEntrante: PIN,
      efectivoContado: 900,
    }).expect(201);

    expect(res.body.requiereAutorizacion).toBe(false);
    expect(res.body.arqueo.cajaId).toBe(cashA.id);
    expect(res.body.arqueo.usuarioId).toBe(legacyUserA.id);
    expect(res.body.arqueo.usuarioEntranteId).toBe(legacyUserA2.id);
    expect(Number(res.body.arqueo.efectivoEsperado)).toBe(900); // 1000 opening − 100 expense
    expect(Number(res.body.arqueo.diferencia)).toBe(0);
    expect(res.body.arqueo.autorizacionId).toBeNull();

    const cash = await prisma.caja.findUniqueOrThrow({ where: { id: cashA.id } });
    expect(cash.estado).toBe('EN_ARQUEO');
  });

  it('CH-17b: una caja en arqueo rechaza movimientos ordinarios y no persiste cambios', async () => {
    const auth = bearer(legacyUserA.id, companyB.id);
    const before = await snapshotCash(companyA.id);

    const res = await call('post', '/caja/movimientos', auth, {
      tipo: 'Gasto',
      monto: 1,
      descripcion: 'Debe rechazarse después del arqueo',
    }).expect(400);

    expect(res.body.message).toBe('La caja no está abierta para registrar movimientos');
    expect(await snapshotCash(companyA.id)).toBe(before);
  });

  it('CH-18: cierre con caja.gastos → 201; A queda CERRADA; B no se toca', async () => {
    const auth = bearer(legacyUserA.id, companyB.id);
    const beforeB = await snapshotCash(companyB.id);

    const res = await call('post', '/caja/cierre', auth).expect(201);
    expect(res.body.usuarioId).toBe(legacyUserA.id);
    expect(Number(res.body.montoFinal)).toBe(900);

    const opening = await prisma.aperturaCaja.findUniqueOrThrow({
      where: { id: res.body.aperturaCajaId },
    });
    expect(opening.cajaId).toBe(cashA.id);
    expect(opening.fechaCierre).not.toBeNull();
    const cash = await prisma.caja.findUniqueOrThrow({ where: { id: cashA.id } });
    expect(cash.estado).toBe('CERRADA');
    expect(await snapshotCash(companyB.id)).toBe(beforeB);

    await call('post', '/caja/cierre', auth).expect(400); // no open shift anymore
  });

  it('CH-18b: movimiento concurrente con arqueo queda serializado y reflejado en el efectivo esperado', async () => {
    const auth = bearer(legacyUserA.id, companyB.id, []);
    await reopen(auth, 1000).expect(201);

    const [movement, count] = await Promise.all([
      call('post', '/caja/movimientos', auth, {
        tipo: 'Ingreso',
        monto: 10,
        descripcion: 'Movimiento concurrente al arqueo',
      }),
      call('post', '/caja/arqueo', auth, {
        usuarioEntranteId: legacyUserA2.id,
        pinEntrante: PIN,
        efectivoContado: 1010,
      }),
    ]);

    expect([201, 400]).toContain(movement.status);
    expect(count.status).toBe(201);
    // If the movement wins the Caja row lock, it must be included in the
    // count. If the count wins, the movement must be rejected afterward.
    expect(Number(count.body.arqueo.efectivoEsperado)).toBe(movement.status === 201 ? 1010 : 1000);
    await call('post', '/caja/cierre', auth).expect(201);
  });

  it('CH-18c: en arqueo no entran movimientos, se puede volver a arquear y después cerrar', async () => {
    const auth = bearer(legacyUserA.id, companyB.id, []);
    await reopen(auth, 1000).expect(201);
    await call('post', '/caja/arqueo', auth, {
      usuarioEntranteId: legacyUserA2.id,
      pinEntrante: PIN,
      efectivoContado: 990,
    }).expect(201);

    // EN_ARQUEO: closed to movements (manual, and cash from sales or refunds — cash-lock.ts).
    await call('post', '/caja/movimientos', auth, {
      tipo: 'Ingreso',
      monto: 10,
      descripcion: 'Después del arqueo',
    }).expect(400);

    // A recount is still possible and the closing uses the latest one.
    const recount = await call('post', '/caja/arqueo', auth, {
      usuarioEntranteId: legacyUserA2.id,
      pinEntrante: PIN,
      efectivoContado: 1000,
    }).expect(201);
    expect(Number(recount.body.arqueo.diferencia)).toBe(0);
    const closing = await call('post', '/caja/cierre', auth).expect(201);
    expect(Number(closing.body.montoFinal)).toBe(1000);
  });

  // ------------------------------------------------------------------ cycle 2 on A: authorization + isolation

  it('CH-19: arqueo con diferencia > 5000 requiere autorización y bloquea el cierre', async () => {
    const auth = bearer(legacyUserA.id, companyB.id);
    await reopen(auth, 1000).expect(201);

    const res = await call('post', '/caja/arqueo', auth, {
      usuarioEntranteId: legacyUserA2.id,
      pinEntrante: PIN,
      efectivoContado: 10000,
    }).expect(201);
    expect(res.body.requiereAutorizacion).toBe(true);
    expect(Number(res.body.arqueo.diferencia)).toBe(9000);
    expect(res.body.arqueo.autorizacionId).toBeNull();
    cashCountA = { id: res.body.arqueo.id };

    const before = await snapshotCash(companyA.id);
    const closing = await call('post', '/caja/cierre', auth).expect(400);
    expect(closing.body.message).toMatch(/supera el umbral y no tiene autorización/);
    expect(await snapshotCash(companyA.id)).toBe(before);

    // D-CASH-04: a new count does not replace the pending difference (R-02).
    const recount = await call('post', '/caja/arqueo', auth, {
      usuarioEntranteId: legacyUserA2.id,
      pinEntrante: PIN,
      efectivoContado: 1000,
    }).expect(409);
    expect(recount.body.message).toMatch(/diferencia de caja pendiente/);
    expect(await snapshotCash(companyA.id)).toBe(before);

    // The pending count is reported by GET /caja/estado, so the panel can offer it after a reload.
    const status = await call('get', '/caja/estado', auth).expect(200);
    expect(status.body.arqueoPendiente.id).toBe(cashCountA.id);
    expect(Number(status.body.arqueoPendiente.diferencia)).toBe(9000);
  });

  it('CH-20: aislamiento de lectura — cada Business ve solo su Caja y sus movimientos (simetría)', async () => {
    const asA = await call('get', '/caja/estado', bearer(legacyUserA.id, companyB.id)).expect(200);
    const asB = await call('get', '/caja/estado', bearer(legacyUserB.id, companyA.id)).expect(200);
    expect(asA.body.caja.id).toBe(cashA.id);
    expect(asB.body.caja.id).toBe(cashB.id);
    expect(asB.body.aperturaVigente.id).toBe(openingB.id);

    const listA = await call(
      'get',
      '/caja/movimientos',
      bearer(legacyUserA.id, companyB.id),
    ).expect(200);
    const listB = await call(
      'get',
      '/caja/movimientos',
      bearer(legacyUserB.id, companyA.id),
    ).expect(200);
    expect(listA.body.map((m: { id: string }) => m.id)).not.toContain(movementB.id);
    expect(listB.body.map((m: { id: string }) => m.id)).toEqual([movementB.id]);
  });

  it('CH-30: a quién pasar el turno — solo personas activas del propio Business, sin quien arquea, solo id, nombre y si tiene PIN', async () => {
    const res = await call(
      'get',
      '/caja/turno/candidatos',
      bearer(legacyUserA.id, companyB.id),
    ).expect(200);
    const ids = res.body.map((u: { id: string }) => u.id);
    expect(ids).toContain(legacyUserA2.id);
    expect(ids).not.toContain(legacyUserA.id);
    for (const foreign of [legacyUserB.id, legacyUserB2.id, authorizerB.id]) {
      expect(ids).not.toContain(foreign);
    }
    for (const user of res.body) {
      expect(Object.keys(user).sort((a, b) => a.localeCompare(b))).toEqual([
        'id',
        'nombre',
        'puedeAbrirCaja',
        'tienePin',
      ]); // never the PIN hash (D-CASH-05)
    }
    // BR-CASH-041: an OWNER may open the register, so they can relieve whoever counts.
    const a2 = res.body.find((u: { id: string }) => u.id === legacyUserA2.id);
    expect(a2.puedeAbrirCaja).toBe(true);
  });

  it('CH-21: aislamiento de mutación — A y B no se modifican entre sí (arqueo ajeno por id)', async () => {
    const beforeA = await snapshotCash(companyA.id);
    const beforeB = await snapshotCash(companyB.id);

    // A tries to authorize B's cash count (with valid credentials of A's authorizer)
    const aOnB = await call(
      'patch',
      `/caja/arqueo/${cashCountB.id}/autorizar`,
      bearer(legacyUserA.id, companyB.id, []),
      credentialsOf(authorizerA),
    ).expect(404);
    expect(aOnB.body.message).toBe('Arqueo no encontrado');

    // B tries to authorize A's cash count (with valid credentials of B's authorizer)
    const bOnA = await call(
      'patch',
      `/caja/arqueo/${cashCountA.id}/autorizar`,
      bearer(legacyUserB.id, companyA.id, []),
      credentialsOf(authorizerB),
    ).expect(404);
    expect(bOnA.body.message).toBe('Arqueo no encontrado');

    // A cannot register a cash count whose incoming user belongs to B (and vice-versa)
    await call('post', '/caja/arqueo', bearer(legacyUserA.id, companyB.id), {
      usuarioEntranteId: legacyUserB2.id,
      pinEntrante: PIN,
      efectivoContado: 1,
    }).expect(404);
    await call('post', '/caja/arqueo', bearer(legacyUserB.id, companyA.id), {
      usuarioEntranteId: legacyUserA2.id,
      pinEntrante: PIN,
      efectivoContado: 1,
    }).expect(404);

    expect(await snapshotCash(companyA.id)).toBe(beforeA);
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
    const stillBlockedB = await prisma.arqueoCaja.findUniqueOrThrow({
      where: { id: cashCountB.id },
    });
    expect(stillBlockedB.autorizacionId).toBeNull();
  });

  it('CH-22: autorización de arqueo — credenciales inválidas, auto-autorización, sin permiso y de otra empresa → fail closed', async () => {
    const auth = bearer(legacyUserA.id, companyB.id, []);
    const before = await snapshotCash(companyA.id);
    const beforeB = await snapshotCash(companyB.id);
    const path = `/caja/arqueo/${cashCountA.id}/autorizar`;

    await call('patch', path, auth, { email: authorizerA.email, password: 'wrong' }).expect(401);
    const self = await call('patch', path, auth, credentialsOf(legacyUserA)).expect(403);
    expect(self.body.message).toMatch(/propia operación/);
    const noPerm = await call('patch', path, auth, credentialsOf(authorizerNoPerm)).expect(403);
    expect(noPerm.body.message).toMatch(/permiso requerido \('CASH_ADJUST'\)/);
    // D-CASH-03: whoever counted cannot authorize their own difference, even when someone else asks.
    const counter = await call(
      'patch',
      path,
      bearer(legacyUserA2.id, companyB.id, []),
      credentialsOf(legacyUserA),
    ).expect(403);
    expect(counter.body.message).toMatch(/propia operación/);
    // D-CASH-24: whoever receives the shift cannot authorize the difference of that count.
    const incoming = await call('patch', path, auth, credentialsOf(legacyUserA2)).expect(403);
    expect(incoming.body.message).toMatch(/recibe el turno/);
    const otherCompany = await call('patch', path, auth, credentialsOf(authorizerB)).expect(403);
    expect(otherCompany.body.message).toBe('El autorizador debe pertenecer a la misma empresa.');

    expect(await snapshotCash(companyA.id)).toBe(before);
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
  });

  it('CH-23: autorización de arqueo válida → 200, Autorizacion en A y vínculo con el arqueo; segunda vez → 400', async () => {
    const auth = bearer(legacyUserA.id, companyB.id, []);
    const beforeB = await snapshotCash(companyB.id);
    const path = `/caja/arqueo/${cashCountA.id}/autorizar`;

    const res = await call('patch', path, auth, {
      ...credentialsOf(authorizerA),
      motivo: 'S-V1-13 diferencia aprobada',
    }).expect(200);
    expect(res.body.id).toBe(cashCountA.id);
    expect(res.body.autorizacionId).toEqual(expect.any(String));

    const authorization = await prisma.autorizacion.findUniqueOrThrow({
      where: { id: res.body.autorizacionId },
    });
    expect(authorization.businessId).toBe(companyA.id);
    expect(authorization.autorizadorId).toBe(authorizerA.id);
    expect(authorization.operacion).toBe(OPERATION);
    expect(authorization.entidadAfectada).toBe('ArqueoCaja');
    expect(authorization.entidadId).toBe(cashCountA.id);
    expect(authorization.motivo).toBe('S-V1-13 diferencia aprobada');
    expect(await snapshotCash(companyB.id)).toBe(beforeB);

    const again = await call('patch', path, auth, credentialsOf(authorizerA)).expect(400);
    expect(again.body.message).toBe('Este arqueo ya tiene una autorización registrada.');
  });

  it('CH-24: con el arqueo autorizado el cierre de A es 201; B sigue abierta y sin cambios', async () => {
    const beforeB = await snapshotCash(companyB.id);
    const res = await call('post', '/caja/cierre', bearer(legacyUserA.id, companyB.id)).expect(201);
    expect(Number(res.body.montoFinal)).toBe(10000);

    const cash = await prisma.caja.findUniqueOrThrow({ where: { id: cashA.id } });
    expect(cash.estado).toBe('CERRADA');
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
  });

  // ------------------------------------------------------------------ /autorizaciones

  it('CH-25: POST /autorizaciones — cualquier usuario autenticado solicita; se crea en el Business de la Membership', async () => {
    const auth = bearer(legacyUserA.id, companyB.id, []);
    const beforeB = await snapshotCash(companyB.id);

    const res = await call('post', '/autorizaciones', auth, {
      operacion: OPERATION,
      ...credentialsOf(authorizerA),
      entidadAfectada: 'ArqueoCaja',
      entidadId: cashCountA.id,
      motivo: 'S-V1-13 directa',
    }).expect(201);
    expect(res.body.businessId).toBe(companyA.id);
    expect(res.body.autorizadorId).toBe(authorizerA.id);
    expect(res.body.operacion).toBe(OPERATION);
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
  });

  it('CH-26: POST /autorizaciones — validaciones y fail closed del autorizador, sin persistir', async () => {
    const auth = bearer(legacyUserA.id, companyB.id, []);
    const before = await snapshotCash(companyA.id);
    const beforeB = await snapshotCash(companyB.id);
    const body = (extra: object) => ({ operacion: OPERATION, ...extra });

    await call(
      'post',
      '/autorizaciones',
      auth,
      body({ email: 'no-es-mail', password: 'x' }),
    ).expect(400);
    await call('post', '/autorizaciones', auth, {
      operacion: 'otra.operacion',
      ...credentialsOf(authorizerA),
    }).expect(400);
    await call(
      'post',
      '/autorizaciones',
      auth,
      body({ email: authorizerA.email, password: 'wrong' }),
    ).expect(401);
    const self = await call(
      'post',
      '/autorizaciones',
      auth,
      body(credentialsOf(legacyUserA)),
    ).expect(403);
    expect(self.body.message).toMatch(/propia operación/);
    await call('post', '/autorizaciones', auth, body(credentialsOf(authorizerNoPerm))).expect(403);
    const other = await call(
      'post',
      '/autorizaciones',
      auth,
      body(credentialsOf(authorizerB)),
    ).expect(403);
    expect(other.body.message).toBe('El autorizador debe pertenecer a la misma empresa.');

    // Reverse direction: B requests with A's authorizer
    await call(
      'post',
      '/autorizaciones',
      bearer(legacyUserB.id, companyA.id, []),
      body(credentialsOf(authorizerA)),
    ).expect(403);

    expect(await snapshotCash(companyA.id)).toBe(before);
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
  });

  it('CH-27: POST /autorizaciones con Membership B y Usuario legacy de A → 403, nada persistido (D7)', async () => {
    const auth = bearer(legacyDivergent.id, companyA.id, []);
    const beforeA = await snapshotCash(companyA.id);
    const beforeB = await snapshotCash(companyB.id);

    for (const authorizer of [authorizerA, authorizerB]) {
      await call('post', '/autorizaciones', auth, {
        operacion: OPERATION,
        ...credentialsOf(authorizer),
      }).expect(403);
    }
    expect(await snapshotCash(companyA.id)).toBe(beforeA);
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
  });

  it('CH-28 (caracterización): entidadId de otro Business no se valida ni se muta — solo queda en la Autorizacion de A', async () => {
    const beforeB = await snapshotCash(companyB.id);
    const res = await call('post', '/autorizaciones', bearer(legacyUserA.id, companyB.id, []), {
      operacion: OPERATION,
      ...credentialsOf(authorizerA),
      entidadAfectada: 'ArqueoCaja',
      entidadId: cashCountB.id,
    }).expect(201);
    expect(res.body.businessId).toBe(companyA.id);
    expect(res.body.entidadId).toBe(cashCountB.id);

    const untouched = await prisma.arqueoCaja.findUniqueOrThrow({ where: { id: cashCountB.id } });
    expect(untouched.autorizacionId).toBeNull();
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
  });

  // ------------------------------------------------------------------ reverse direction: B operates, A untouched

  it('CH-29: simetría — B (claim A) rechaza movimiento tras arqueo y autoriza/cierra solo B; A no se toca', async () => {
    const auth = bearer(legacyUserB.id, companyA.id);
    const beforeA = await snapshotCash(companyA.id);
    const beforeB = await snapshotCash(companyB.id);

    const movement = await call('post', '/caja/movimientos', auth, {
      tipo: 'Retiro',
      monto: 50,
    }).expect(400);
    expect(movement.body.message).toBe('La caja no está abierta para registrar movimientos');
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
    expect(await snapshotCash(companyA.id)).toBe(beforeA);

    const blocked = await call('post', '/caja/cierre', auth).expect(400);
    expect(blocked.body.message).toMatch(/supera el umbral y no tiene autorización/);

    const authorized = await call(
      'patch',
      `/caja/arqueo/${cashCountB.id}/autorizar`,
      bearer(legacyUserB.id, companyA.id, []),
      credentialsOf(authorizerB),
    ).expect(200);
    expect(authorized.body.autorizacionId).toEqual(expect.any(String));
    const authorization = await prisma.autorizacion.findUniqueOrThrow({
      where: { id: authorized.body.autorizacionId },
    });
    expect(authorization.businessId).toBe(companyB.id);

    const closing = await call('post', '/caja/cierre', auth).expect(201);
    expect(Number(closing.body.montoFinal)).toBe(12300);
    const cash = await prisma.caja.findUniqueOrThrow({ where: { id: cashB.id } });
    expect(cash.estado).toBe('CERRADA');

    expect(await snapshotCash(companyA.id)).toBe(beforeA);
  });

  // ------------------------------------------------------------------ D-CASH-02 / D-CASH-04 on A

  it('CH-30: rechazar una diferencia — permiso, quien contó, motivo; después hay que recontar para cerrar', async () => {
    const auth = bearer(legacyUserA.id, companyB.id, []);
    const beforeB = await snapshotCash(companyB.id);
    await reopen(auth, 0).expect(201); // D-CASH-06
    const counted = await call('post', '/caja/arqueo', auth, {
      usuarioEntranteId: legacyUserA2.id,
      pinEntrante: PIN,
      efectivoContado: 9000,
    }).expect(201);
    expect(counted.body.requiereAutorizacion).toBe(true);
    const path = `/caja/arqueo/${counted.body.arqueo.id}/rechazar`;
    const reason = { motivo: 'Faltan comprobantes' };

    await call('patch', path, auth, { ...credentialsOf(authorizerA) }).expect(400); // no reason
    const noPerm = await call('patch', path, auth, {
      ...credentialsOf(authorizerNoPerm),
      ...reason,
    }).expect(403);
    expect(noPerm.body.message).toMatch(/permiso requerido/);
    const counter = await call('patch', path, auth, { ...credentialsOf(legacyUserA), ...reason });
    expect(counter.status).toBe(403);
    // D-CASH-24: nor reject it.
    const incoming = await call('patch', path, auth, {
      ...credentialsOf(legacyUserA2),
      ...reason,
    }).expect(403);
    expect(incoming.body.message).toMatch(/recibe el turno/);

    const rejected = await call('patch', path, auth, {
      ...credentialsOf(authorizerA),
      ...reason,
    }).expect(200);
    expect(rejected.body.rechazadoPorId).toBe(authorizerA.id);
    expect(rejected.body.motivoRechazo).toBe('Faltan comprobantes');
    expect(rejected.body.autorizacionId).toBeNull();
    const cash = await prisma.caja.findUniqueOrThrow({ where: { id: cashA.id } });
    expect(cash.estado).toBe('ABIERTA');
    const audit = await prisma.auditLog.findFirst({
      where: {
        businessId: companyA.id,
        accion: 'CAJA_ARQUEO_RECHAZADO',
        entidadId: counted.body.arqueo.id,
      },
    });
    expect(audit).not.toBeNull();

    // Decided already: neither authorize nor reject again; the closing asks for a new count.
    await call('patch', path, auth, { ...credentialsOf(authorizerA), ...reason }).expect(400);
    const status = await call('get', '/caja/estado', auth).expect(200);
    expect(status.body.arqueoPendiente).toBeNull();
    const blocked = await call('post', '/caja/cierre', auth).expect(400);
    expect(blocked.body.message).toMatch(/fue rechazada/);

    await call('post', '/caja/arqueo', auth, {
      usuarioEntranteId: legacyUserA2.id,
      pinEntrante: PIN,
      efectivoContado: 0,
    }).expect(201);
    await call('post', '/caja/cierre', auth).expect(201);
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
  });

  it('CH-31: tope de diferencia por negocio — valida, audita y cambia qué necesita autorización; B no se toca', async () => {
    const auth = bearer(legacyUserA.id, companyB.id, []);
    const beforeB = await snapshotCash(companyB.id);
    await call('put', '/caja/configuracion', auth, { umbralDiferencia: -1 }).expect(400);
    await call('put', '/caja/configuracion', auth, { umbralDiferencia: 10.123 }).expect(400);

    const updated = await call('put', '/caja/configuracion', auth, {
      umbralDiferencia: 20000,
    }).expect(200);
    expect(Number(updated.body.umbralDiferencia)).toBe(20000);
    const audit = await prisma.auditLog.findFirst({
      where: { businessId: companyA.id, accion: 'CAJA_CONFIGURADA' },
    });
    expect(audit).not.toBeNull();

    await reopen(auth, 1000).expect(201);
    const counted = await call('post', '/caja/arqueo', auth, {
      usuarioEntranteId: legacyUserA2.id,
      pinEntrante: PIN,
      efectivoContado: 10000,
    }).expect(201);
    expect(Number(counted.body.arqueo.diferencia)).toBe(9000);
    expect(counted.body.requiereAutorizacion).toBe(false);
    await call('post', '/caja/cierre', auth).expect(201);

    const cashB = await prisma.caja.findUniqueOrThrow({ where: { businessId: companyB.id } });
    expect(Number(cashB.umbralDiferencia)).toBe(5000);
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
    await call('put', '/caja/configuracion', auth, { umbralDiferencia: 5000 }).expect(200);
  });
  it('CH-32: historial de turnos — CASH_ADJUST ve todos; el vendedor solo los suyos; B no se ve', async () => {
    const owner = bearer(legacyUserA.id, companyB.id, []);
    // A shift of A in which A2 takes no part.
    await reopen(owner, 0).expect(201);
    const all = await call('get', '/caja/turnos', owner).expect(200);
    expect(all.body.length).toBeGreaterThan(1);
    const cashA = await prisma.caja.findUniqueOrThrow({ where: { businessId: companyA.id } });
    const shiftsA = await prisma.aperturaCaja.count({ where: { cajaId: cashA.id } });
    expect(all.body.length).toBe(Math.min(shiftsA, 50));
    const ownShiftIds = new Set(
      (
        await prisma.aperturaCaja.findMany({
          where: { cajaId: cashA.id, ArqueoCaja: { some: { usuarioEntranteId: legacyUserA2.id } } },
          select: { id: true },
        })
      ).map((shift) => shift.id),
    );
    const latest = all.body[0];
    expect(latest.fechaCierre).toBeNull();
    expect(ownShiftIds.has(latest.id)).toBe(false);

    const membership = await prisma.membership.findFirstOrThrow({
      where: { businessId: companyA.id, User: { usuarioId: legacyUserA2.id } },
    });
    await prisma.membership.update({ where: { id: membership.id }, data: { role: 'VENDEDOR' } });
    try {
      const seller = await call(
        'get',
        '/caja/turnos',
        bearer(legacyUserA2.id, companyA.id, []),
      ).expect(200);
      const ids = seller.body.map((shift: { id: string }) => shift.id);
      expect(ids.length).toBeGreaterThan(0);
      expect(ids.length).toBeLessThan(all.body.length);
      expect(ids).not.toContain(latest.id);
      for (const id of ids) expect(ownShiftIds.has(id)).toBe(true);
    } finally {
      await prisma.membership.update({ where: { id: membership.id }, data: { role: 'OWNER' } });
    }
    // Leave A closed for the next case.
    await call('post', '/caja/arqueo', owner, {
      usuarioEntranteId: legacyUserA2.id,
      pinEntrante: PIN,
      efectivoContado: 0,
    }).expect(201);
    await call('post', '/caja/cierre', owner).expect(201);
  });
  it('CH-33: revertir un movimiento manual (una vez, con motivo) y contar por billete', async () => {
    const auth = bearer(legacyUserA.id, companyB.id, []);
    const beforeB = await snapshotCash(companyB.id);
    await reopen(auth, 21000).expect(201);
    const gasto = await call('post', '/caja/movimientos', auth, {
      tipo: 'Gasto',
      monto: 300,
      descripcion: 'Compra de hielo',
    }).expect(201);
    const path = `/caja/movimientos/${gasto.body.id}/revertir`;
    await call('post', path, auth, { motivo: 'x' }).expect(400);
    const reversal = await call('post', path, auth, { motivo: 'Cargado dos veces' }).expect(201);
    expect(reversal.body.tipo).toBe('Ingreso');
    expect(Number(reversal.body.monto)).toBe(300);
    expect(reversal.body.revierteMovimientoId).toBe(gasto.body.id);
    await call('post', path, auth, { motivo: 'Otra vez' }).expect(409);
    await call('post', `/caja/movimientos/${reversal.body.id}/revertir`, auth, {
      motivo: 'Revertir la reversión',
    }).expect(400);
    const audit = await prisma.auditLog.findFirst({
      where: {
        businessId: companyA.id,
        accion: 'CAJA_MOVIMIENTO_REVERTIDO',
        entidadId: gasto.body.id,
      },
    });
    expect(audit).not.toBeNull();

    const bills = [
      { denominacion: 20000, cantidad: 1 },
      { denominacion: 1000, cantidad: 1 },
    ];
    await call('post', '/caja/arqueo', auth, {
      usuarioEntranteId: legacyUserA2.id,
      pinEntrante: PIN,
      efectivoContado: 20000,
      detalleBilletes: bills,
    }).expect(400);
    const counted = await call('post', '/caja/arqueo', auth, {
      usuarioEntranteId: legacyUserA2.id,
      pinEntrante: PIN,
      efectivoContado: 21000,
      detalleBilletes: bills,
    }).expect(201);
    // The reversal cancels the expense: expected = 21000.
    expect(Number(counted.body.arqueo.diferencia)).toBe(0);
    expect(counted.body.arqueo.detalleBilletes).toEqual(bills);
    await call('post', '/caja/cierre', auth).expect(201);
    // A closed shift's movements are not reversed anymore.
    const other = await prisma.movimientoCaja.findFirstOrThrow({
      where: {
        businessId: companyA.id,
        tipo: 'Gasto',
        revierteMovimientoId: null,
        RevertidoPor: null,
      },
    });
    await call('post', `/caja/movimientos/${other.id}/revertir`, auth, {
      motivo: 'Turno cerrado',
    }).expect(400);
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
  });
  it('CH-35: detalle de un turno (misma visibilidad que el historial) y alertas sobre turnos', async () => {
    const owner = bearer(legacyUserA.id, companyB.id, []);
    const cashA = await prisma.caja.findUniqueOrThrow({ where: { businessId: companyA.id } });
    const closed = await prisma.aperturaCaja.findFirstOrThrow({
      where: { cajaId: cashA.id, fechaCierre: { not: null }, MovimientoCaja: { some: {} } },
      orderBy: { fechaApertura: 'asc' },
    });
    const detail = await call('get', `/caja/turnos/${closed.id}`, owner).expect(200);
    expect(detail.body.id).toBe(closed.id);
    expect(detail.body.movimientos.length).toBeGreaterThan(0);
    expect(detail.body.cierre).not.toBeNull();
    for (const count of detail.body.arqueos) {
      expect(['AUTORIZADO', 'RECHAZADO', 'SIN_DECISION']).toContain(count.estado);
    }

    // Another business's shift does not exist from A.
    const cashB = await prisma.caja.findUniqueOrThrow({ where: { businessId: companyB.id } });
    const shiftB = await prisma.aperturaCaja.findFirstOrThrow({ where: { cajaId: cashB.id } });
    await call('get', `/caja/turnos/${shiftB.id}`, owner).expect(404);

    // A seller only sees the shifts they took part in: one A2 never touched.
    const notTheirs = await prisma.aperturaCaja.create({
      data: {
        businessId: companyA.id,
        cajaId: cashA.id,
        usuarioId: legacyUserA.id,
        montoInicial: 0,
        fechaApertura: new Date(Date.now() - 60 * 60 * 1000),
        fechaCierre: new Date(),
      },
    });
    const membership = await prisma.membership.findFirstOrThrow({
      where: { businessId: companyA.id, User: { usuarioId: legacyUserA2.id } },
    });
    await prisma.membership.update({ where: { id: membership.id }, data: { role: 'VENDEDOR' } });
    try {
      const seller = bearer(legacyUserA2.id, companyA.id, []);
      await call('get', `/caja/turnos/${notTheirs.id}`, seller).expect(404);
      const own = await call('get', '/caja/turnos', seller).expect(200);
      if (own.body.length > 0) {
        await call('get', `/caja/turnos/${own.body[0].id}`, seller).expect(200);
      }
    } finally {
      await prisma.membership.update({ where: { id: membership.id }, data: { role: 'OWNER' } });
      await prisma.aperturaCaja.delete({ where: { id: notTheirs.id } });
    }

    // A shift open for more than 24 hours raises TURNO_LARGO.
    await reopen(owner, 0).expect(201);
    const opening = await prisma.aperturaCaja.findFirstOrThrow({
      where: { cajaId: cashA.id, fechaCierre: null },
    });
    await prisma.aperturaCaja.update({
      where: { id: opening.id },
      data: { fechaApertura: new Date(Date.now() - 25 * 60 * 60 * 1000) },
    });
    const status = await call('get', '/caja/estado', owner).expect(200);
    const codes = status.body.alertas.map((alert: { codigo: string }) => alert.codigo);
    expect(codes).toContain('TURNO_LARGO');
    for (const code of codes) expect(['TURNO_LARGO', 'DIFERENCIAS_REPETIDAS']).toContain(code);
    // Leave A closed: the empty test shift is removed.
    await prisma.aperturaCaja.delete({ where: { id: opening.id } });
    await prisma.caja.update({ where: { id: cashA.id }, data: { estado: 'CERRADA' } });
  });

  it('CH-34: PIN de quien recibe la caja (sin PIN, incorrecto, bloqueo) e inicio del día', async () => {
    const owner = bearer(legacyUserA.id, companyB.id, []);
    const incoming = bearer(legacyUserA2.id, companyA.id, []);
    const beforeB = await snapshotCash(companyB.id);
    await prisma.usuario.update({ where: { id: legacyUserA2.id }, data: { pinCajaHash: null } });
    await reopen(owner, 0).expect(201);
    const count = (pin: string) =>
      call('post', '/caja/arqueo', owner, {
        usuarioEntranteId: legacyUserA2.id,
        efectivoContado: 0,
        pinEntrante: pin,
      });

    const candidates = await call('get', '/caja/turno/candidatos', owner).expect(200);
    const a2 = candidates.body.find((person: { id: string }) => person.id === legacyUserA2.id);
    expect(a2).toEqual({
      id: legacyUserA2.id,
      nombre: expect.any(String),
      tienePin: false,
      puedeAbrirCaja: true,
    });
    const noPin = await count('1234').expect(400);
    expect(noPin.body.message).toMatch(/todavía no creó su PIN/);

    await call('put', '/caja/pin', incoming, { pin: '5678' }).expect(400);
    await call('put', '/caja/pin', incoming, { pin: '12a4', password: PASSWORD }).expect(400);
    await call('put', '/caja/pin', incoming, { pin: '5678', password: PASSWORD }).expect(200);
    const status = await call('get', '/caja/pin', incoming).expect(200);
    expect(status.body).toEqual({ tienePin: true });

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const wrong = await count('0000').expect(400);
      expect(wrong.body.message).toMatch(/no es correcto/);
    }
    const locking = await count('0000').expect(400);
    expect(locking.body.message).toMatch(/bloqueado por 15 minutos/);
    const locked = await count('5678').expect(400);
    expect(locked.body.message).toMatch(/bloqueado/);
    await prisma.usuario.update({
      where: { id: legacyUserA2.id },
      data: { pinCajaBloqueadoHasta: null },
    });
    await count('5678').expect(201);
    await call('post', '/caja/cierre', owner).expect(201);

    await call('put', '/caja/configuracion', owner, { inicioDiaHora: 24 }).expect(400);
    await call('put', '/caja/configuracion', owner, {}).expect(400);
    const updated = await call('put', '/caja/configuracion', owner, { inicioDiaHora: 6 }).expect(
      200,
    );
    expect(updated.body.inicioDiaHora).toBe(6);
    const shifts = await call('get', '/caja/turnos', owner).expect(200);
    expect(shifts.body[0].diaNegocio).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await call('put', '/caja/configuracion', owner, { inicioDiaHora: 0 }).expect(200);
    // The fixed float is set from the same settings and suggested when opening.
    await call('put', '/caja/configuracion', owner, { fondoFijo: -1 }).expect(400);
    const float = await call('put', '/caja/configuracion', owner, { fondoFijo: 15000 }).expect(200);
    expect(Number(float.body.fondoFijo)).toBe(15000);
    expect(Number(float.body.umbralDiferencia)).toBe(5000);
    await prisma.usuario.update({
      where: { id: legacyUserA2.id },
      data: { pinCajaHash: await bcrypt.hash(PIN, 4) },
    });
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
  });

  it('CH-36: arqueo sin relevo (BR-CASH-041) — solo sin otra persona habilitada, motivo si supera el tope, cierra sin autorización', async () => {
    // With someone else able to open the register, the two-person count stays (BR-CASH-017).
    const withRelief = await call('post', '/caja/arqueo', bearer(legacyUserA.id, companyA.id, []), {
      sinRelevo: true,
      efectivoContado: 0,
    }).expect(400);
    expect(withRelief.body.message).toMatch(/otra persona del equipo/);

    const alone = bearer(legacyUserC.id, companyC.id, []);
    const beforeA = await snapshotCash(companyA.id);
    const beforeB = await snapshotCash(companyB.id);
    const mixed = await call('post', '/caja/arqueo', alone, {
      sinRelevo: true,
      efectivoContado: 0,
      usuarioEntranteId: legacyUserC.id,
      pinEntrante: PIN,
    }).expect(400);
    expect(mixed.body.message).toMatch(/no lleva quien recibe ni PIN/);
    const stray = await call('post', '/caja/arqueo', alone, {
      usuarioEntranteId: randomUUID(),
      pinEntrante: PIN,
      efectivoContado: 0,
      motivoSinRelevo: 'Sin relevo',
    }).expect(400);
    expect(stray.body.message).toMatch(/solo corresponde a un arqueo sin relevo/);

    await call('post', '/caja/apertura', alone, { montoInicial: 10000 }).expect(201);
    const candidates = await call('get', '/caja/turno/candidatos', alone).expect(200);
    expect(candidates.body).toEqual([]);

    // Difference −10000 is over the 5000 threshold: the reason is required (3 to 200 characters).
    const count = (body: object) =>
      call('post', '/caja/arqueo', alone, { sinRelevo: true, efectivoContado: 0, ...body });
    const noReason = await count({}).expect(400);
    expect(noReason.body.message).toMatch(/escribí el motivo/);
    await count({ motivoSinRelevo: 'ab' }).expect(400);
    await count({ motivoSinRelevo: 'x'.repeat(201) }).expect(400);
    const res = await count({ motivoSinRelevo: '  Faltante del vuelto  ' }).expect(201);
    expect(res.body.requiereAutorizacion).toBe(false);
    expect(res.body.arqueo.sinRelevo).toBe(true);
    expect(res.body.arqueo.motivoSinRelevo).toBe('Faltante del vuelto');
    expect(res.body.arqueo.usuarioId).toBe(legacyUserC.id);
    expect(res.body.arqueo.usuarioEntranteId).toBe(legacyUserC.id);
    expect(Number(res.body.arqueo.diferencia)).toBe(-10000);

    const status = await call('get', '/caja/estado', alone).expect(200);
    expect(status.body.arqueoPendiente).toBeNull();
    const decision = await call('patch', `/caja/arqueo/${res.body.arqueo.id}/autorizar`, alone, {
      ...credentialsOf(legacyUserC),
      motivo: 'S-V1-13 sin relevo',
    }).expect(400);
    expect(decision.body.message).toMatch(/sin relevo/);

    const closing = await call('post', '/caja/cierre', alone).expect(201);
    expect(Number(closing.body.montoFinal)).toBe(0);
    const shifts = await call('get', '/caja/turnos', alone).expect(200);
    expect(shifts.body[0].ultimoArqueo.sinRelevo).toBe(true);
    const detail = await call('get', `/caja/turnos/${shifts.body[0].id}`, alone).expect(200);
    expect(detail.body.arqueos[0]).toMatchObject({
      sinRelevo: true,
      motivoSinRelevo: 'Faltante del vuelto',
      estado: 'SIN_DECISION',
    });
    expect(await snapshotCash(companyA.id)).toBe(beforeA);
    expect(await snapshotCash(companyB.id)).toBe(beforeB);
  });

  it('CH-37: apertura precargada (BR-CASH-043) — sugiere el último cierre y pide motivo si cambia', async () => {
    // CH-36 left company C closed with a final amount of 0.
    const alone = bearer(legacyUserC.id, companyC.id, []);
    const beforeA = await snapshotCash(companyA.id);
    const closed = await call('get', '/caja/estado', alone).expect(200);
    expect(closed.body.montoSugerido).toBe(0);

    // Same amount as the last closing: no reason asked, none stored.
    const same = await call('post', '/caja/apertura', alone, { montoInicial: 0 }).expect(201);
    expect(same.body.motivoMontoInicial).toBeNull();
    const open = await call('get', '/caja/estado', alone).expect(200);
    expect(open.body.montoSugerido).toBeNull();
    await call('post', '/caja/arqueo', alone, { sinRelevo: true, efectivoContado: 0 }).expect(201);
    await call('post', '/caja/cierre', alone).expect(201);

    // A different amount needs a reason (3 to 200 characters); nothing opens without it.
    const noReason = await call('post', '/caja/apertura', alone, { montoInicial: 500 }).expect(400);
    expect(noReason.body.message).toMatch(/no coincide con el último cierre/);
    await call('post', '/caja/apertura', alone, {
      montoInicial: 500,
      motivoMontoInicial: ' ab ',
    }).expect(400);
    await call('post', '/caja/apertura', alone, {
      montoInicial: 500,
      motivoMontoInicial: 'x'.repeat(201),
    }).expect(400);
    const stillClosed = await call('get', '/caja/estado', alone).expect(200);
    expect(stillClosed.body.caja.estado).toBe('CERRADA');

    const changed = await call('post', '/caja/apertura', alone, {
      montoInicial: 500,
      motivoMontoInicial: '  Cambio traído del banco  ',
    }).expect(201);
    expect(changed.body.motivoMontoInicial).toBe('Cambio traído del banco');
    const audit = await prisma.auditLog.findFirst({
      where: { businessId: companyC.id, accion: 'CAJA_ABIERTA', entidadId: changed.body.id },
    });
    expect(audit?.valoresPosteriores).toMatchObject({
      montoInicial: 500,
      montoUltimoCierre: 0,
      motivoMontoInicial: 'Cambio traído del banco',
    });
    const detail = await call('get', `/caja/turnos/${changed.body.id}`, alone).expect(200);
    expect(detail.body.motivoMontoInicial).toBe('Cambio traído del banco');
    expect(await snapshotCash(companyA.id)).toBe(beforeA);
  });

  it('CH-38: ventas del turno (presenciales y online), filtro de turnos por día y quién hizo cada movimiento', async () => {
    // CH-37 left company C open.
    const alone = bearer(legacyUserC.id, companyC.id, []);
    const beforeA = await snapshotCash(companyA.id);
    const status = await call('get', '/caja/estado', alone).expect(200);
    const opening = status.body.aperturaVigente;
    expect(status.body.ventasTurno).toEqual({ cantidad: 0, total: '0.00', canales: [] });

    // Two sales in the shift count; a voided one and one from before the opening don't.
    function sale(canal: string, total: number, extra: object = {}) {
      return prisma.venta.create({
        data: { businessId: companyC.id, usuarioId: legacyUserC.id, canal, total, ...extra },
      });
    }
    await sale('presencial', 1500);
    await sale('online', 2500.5);
    await sale('presencial', 999, {
      estado: 'ANULADA',
      anuladaAt: new Date(),
      anuladaPorId: legacyUserC.id,
      motivoAnulacion: 'Venta de prueba anulada',
    });
    await sale('presencial', 777, {
      createdAt: new Date(new Date(opening.fechaApertura).getTime() - 60_000),
    });
    const withSales = await call('get', '/caja/estado', alone).expect(200);
    expect(withSales.body.ventasTurno).toEqual({
      cantidad: 2,
      total: '4000.50',
      canales: [
        { canal: 'online', cantidad: 1, total: '2500.50' },
        { canal: 'presencial', cantidad: 1, total: '1500.00' },
      ],
    });

    // Each movement says who registered it.
    await call('post', '/caja/movimientos', alone, {
      tipo: 'Ingreso',
      monto: 100,
      descripcion: 'Cambio para el turno',
    }).expect(201);
    const movements = await call('get', '/caja/movimientos', alone).expect(200);
    expect(movements.body).toHaveLength(1);
    expect(movements.body[0].Usuario.nombre).toMatch(/^S-V1-13 c /);

    // Shifts by business day: the current one is in its own day and not in the next one.
    const all = await call('get', '/caja/turnos', alone).expect(200);
    const current = all.body.find((shift: { id: string }) => shift.id === opening.id);
    const day: string = current.diaNegocio;
    const sameDay = await call('get', `/caja/turnos?desde=${day}&hasta=${day}`, alone).expect(200);
    expect(sameDay.body.map((shift: { id: string }) => shift.id)).toContain(opening.id);
    const days = sameDay.body.map((shift: { diaNegocio: string }) => shift.diaNegocio);
    expect(new Set(days)).toEqual(new Set([day]));
    const next = new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    const later = await call('get', `/caja/turnos?desde=${next}`, alone).expect(200);
    expect(later.body).toEqual([]);
    const until = await call('get', `/caja/turnos?hasta=${day}`, alone).expect(200);
    expect(until.body.map((shift: { id: string }) => shift.id)).toContain(opening.id);
    await call('get', '/caja/turnos?desde=17-12-2026', alone).expect(400);
    await call('get', `/caja/turnos?desde=${next}&hasta=${day}`, alone).expect(400);
    expect(await snapshotCash(companyA.id)).toBe(beforeA);
  });
  it('CH-39: cada movimiento dice su canal y su comprobante de origen', async () => {
    // CH-37 left company C open; CH-38 registered one manual income in it.
    const alone = bearer(legacyUserC.id, companyC.id, []);
    const beforeA = await snapshotCash(companyA.id);
    const status = await call('get', '/caja/estado', alone).expect(200);
    const openingId: string = status.body.aperturaVigente.id;
    const sold = await prisma.venta.create({
      data: {
        businessId: companyC.id,
        usuarioId: legacyUserC.id,
        canal: 'online',
        total: 300,
        numero: 501,
      },
    });
    const payment = await prisma.pago.create({
      data: { businessId: companyC.id, ventaId: sold.id, monto: 300, medio: 'efectivo' },
    });
    // The collection points at the payment, the refund of a voided sale at the sale, and a
    // supplier payment whose row is gone has no origin to show.
    const base = {
      businessId: companyC.id,
      cajaId: cashC.id,
      aperturaCajaId: openingId,
      usuarioId: legacyUserC.id,
    };
    await prisma.movimientoCaja.create({
      data: { ...base, tipo: 'Venta', monto: 300, referenciaId: payment.id },
    });
    await prisma.movimientoCaja.create({
      data: { ...base, tipo: 'Devolucion', monto: -300, referenciaId: sold.id },
    });
    await prisma.movimientoCaja.create({
      data: { ...base, tipo: 'PagoProveedor', monto: -50, referenciaId: 'pago-borrado' },
    });

    const listed = await call('get', '/caja/movimientos', alone).expect(200);
    const byType = (rows: { tipo: string; origen: unknown }[], tipo: string) =>
      rows.find((row) => row.tipo === tipo)?.origen;
    const fromSale = {
      canal: 'online',
      ventaId: sold.id,
      ventaNumero: 501,
      devolucionNumero: null,
      facturaProveedor: null,
    };
    expect(listed.body).toHaveLength(4);
    expect(byType(listed.body, 'Venta')).toEqual(fromSale);
    expect(byType(listed.body, 'Devolucion')).toEqual(fromSale);
    expect(byType(listed.body, 'PagoProveedor')).toBeNull();
    expect(byType(listed.body, 'Ingreso')).toBeNull();

    const detail = await call('get', `/caja/turnos/${openingId}`, alone).expect(200);
    expect(byType(detail.body.movimientos, 'Venta')).toEqual(fromSale);
    expect(byType(detail.body.movimientos, 'Ingreso')).toBeNull();
    expect(await snapshotCash(companyA.id)).toBe(beforeA);
  });
});
