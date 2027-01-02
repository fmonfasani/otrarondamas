import { createHmac } from 'node:crypto';
import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { parseReference, referenceOf, SuscripcionService } from './suscripcion.service';

type Row = Record<string, unknown> & { id: string };

/** A tiny in-memory stand-in for the tables the service touches. */
function fakeDb(businessId: string) {
  const subs: Row[] = [];
  const pagos: Row[] = [];
  const audit: Row[] = [];
  const grants: Row[] = [];
  const empresa: Record<string, unknown> = {
    id: businessId,
    plan: 'NEGOCIO',
    planDesde: new Date('2026-01-01T00:00:00Z'),
    pausadaPorPagoAt: null,
    // OR-B4-075: a Business that registered itself, so it pays its plan.
    cobroPlanDesde: new Date('2026-12-31T00:00:00Z'),
  };
  let seq = 0;
  const matches = (row: Row, where: Record<string, unknown>): boolean =>
    Object.entries(where).every(([key, value]) => {
      if (key === 'OR') return (value as Record<string, unknown>[]).some((w) => matches(row, w));
      if (value && typeof value === 'object' && 'in' in (value as object)) {
        return (value as { in: unknown[] }).in.includes(row[key]);
      }
      if (value && typeof value === 'object' && 'not' in (value as object)) {
        return row[key] !== (value as { not: unknown }).not;
      }
      return row[key] === value;
    });
  const db = {
    suscripcionWapsell: {
      findFirst: jest.fn(async ({ where }: { where: Record<string, unknown> }) => {
        const found = subs.filter((r) => matches(r, where));
        return found.at(-1) ?? null;
      }),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row: Row = {
          id: `sub-${++seq}`,
          estado: 'PENDIENTE',
          mpPreapprovalId: null,
          pagadoHasta: null,
          enMoraDesde: null,
          canceladaAt: null,
          ...data,
          montoMensual: new Prisma.Decimal(data.montoMensual as number),
        };
        subs.push(row);
        return row;
      }),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = subs.find((r) => r.id === where.id)!;
          Object.assign(row, data);
          return row;
        },
      ),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: Record<string, unknown>;
          data: Record<string, unknown>;
        }) => {
          const found = subs.filter((r) => matches(r, where));
          for (const r of found) Object.assign(r, data);
          return { count: found.length };
        },
      ),
    },
    pagoSuscripcion: {
      count: jest.fn(
        async ({ where }: { where: Record<string, unknown> }) =>
          pagos.filter((p) => matches(p, where)).length,
      ),
      findUnique: jest.fn(
        async ({
          where,
        }: {
          where: { proveedor_referenciaProveedor: { referenciaProveedor: string } };
        }) =>
          pagos.find(
            (p) =>
              p.referenciaProveedor === where.proveedor_referenciaProveedor.referenciaProveedor,
          ) ?? null,
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `pago-${++seq}`, ...data };
        pagos.push(row);
        return row;
      }),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
          const row = pagos.find((p) => p.id === where.id)!;
          Object.assign(row, data);
          return row;
        },
      ),
    },
    // SSD-SUC-001: the branches are fitted to the plan; here the business has none.
    sucursal: { findMany: jest.fn(async () => []) },
    empresa: {
      findUnique: jest.fn(async () => ({ ...empresa })),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) =>
        Object.assign(empresa, data),
      ),
    },
    // OR-B4-076: Wapsell's gratificaciones.
    gratificacionPlan: {
      findFirst: jest.fn(
        async ({ where }: { where: Record<string, unknown> }) =>
          grants.filter((g) => matches(g, where)).at(-1) ?? null,
      ),
      count: jest.fn(
        async ({ where }: { where: Record<string, unknown> }) =>
          grants.filter((g) => matches(g, where)).length,
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row: Row = { id: `grant-${++seq}`, finalizadaAt: null, motivo: null, ...data };
        grants.push(row);
        return row;
      }),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) =>
          Object.assign(
            grants.find((g) => g.id === where.id)!,
            data,
          ),
      ),
    },
    // The audit cites the person's Usuario, linked from the session's User.
    user: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => ({
        usuarioId: `usuario-of-${where.id}`,
      })),
    },
    auditLog: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `audit-${++seq}`, ...data };
        audit.push(row);
        return row;
      }),
    },
    $transaction: jest.fn(async (run: (tx: unknown) => unknown) => run(db)),
  };
  return { db, subs, pagos, audit, empresa, grants };
}

const BUSINESS = 'biz-1';

function setup() {
  const store = fakeDb(BUSINESS);
  const forCompany = jest.fn((id: string) => {
    if (id !== BUSINESS) throw new Error(`unexpected business ${id}`);
    return store.db;
  });
  const service = new SuscripcionService({ forCompany } as unknown as CompanyScopedPrismaService);
  return { ...store, service, forCompany };
}

/** Mercado Pago's API, answering by path. */
function mockMercadoPago(routes: Record<string, unknown>) {
  const calls: { url: string; method: string; body?: unknown }[] = [];
  global.fetch = jest.fn(async (url: string | URL, init?: RequestInit) => {
    const path = String(url).replace('https://mp.test', '');
    calls.push({
      url: path,
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    });
    const key = `${init?.method ?? 'GET'} ${path}`;
    if (!(key in routes)) return new Response('{}', { status: 404 });
    return new Response(JSON.stringify(routes[key]), { status: 200 });
  }) as unknown as typeof fetch;
  return calls;
}

function signed(dataId: string, secret: string) {
  const ts = '1700000000';
  const v1 = createHmac('sha256', secret)
    .update(`id:${dataId.toLowerCase()};request-id:req-1;ts:${ts};`)
    .digest('hex');
  return { signature: `ts=${ts},v1=${v1}`, requestId: 'req-1' };
}

describe('OR-B4-074 SuscripcionService', () => {
  const env = { ...process.env };
  beforeEach(() => {
    process.env.MERCADOPAGO_API_URL = 'https://mp.test';
    process.env.MERCADOPAGO_WAPSELL_ACCESS_TOKEN = 'token-wapsell';
    process.env.MERCADOPAGO_WAPSELL_WEBHOOK_SECRET = 'secreto';
    process.env.WEB_APP_URL = 'https://app.wapsell.test';
  });
  afterEach(() => {
    process.env = { ...env };
    jest.restoreAllMocks();
  });

  it('keeps whose and which subscription in the preapproval reference', () => {
    expect(parseReference(referenceOf('b', 's'))).toEqual({ businessId: 'b', subscriptionId: 's' });
    expect(parseReference('checkout:123')).toBeNull();
  });

  it('is not available without Wapsell’s Mercado Pago token', async () => {
    delete process.env.MERCADOPAGO_WAPSELL_ACCESS_TOKEN;
    const { service } = setup();
    expect((await service.status(BUSINESS)).disponible).toBe(false);
    await expect(service.subscribe(BUSINESS, 'u1', 'NEGOCIO', 'a@b.test')).rejects.toThrow(
      'todavía no están disponibles',
    );
  });

  it('refuses Holding (a consultar) and a bad email', async () => {
    const { service } = setup();
    await expect(service.subscribe(BUSINESS, 'u1', 'HOLDING', 'a@b.test')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.subscribe(BUSINESS, 'u1', 'CADENA', 'nope')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('creates a pending monthly preapproval at the plan price and returns where to enter the card', async () => {
    const { service, subs, audit } = setup();
    const calls = mockMercadoPago({
      'POST /preapproval': {
        id: 'pre-1',
        status: 'pending',
        init_point: 'https://mp.test/checkout/pre-1',
      },
    });
    await expect(
      service.subscribe(BUSINESS, 'u1', 'CADENA', 'Dueno@Example.test'),
    ).resolves.toEqual({
      url: 'https://mp.test/checkout/pre-1',
    });
    expect(calls[0].body).toMatchObject({
      payer_email: 'dueno@example.test',
      external_reference: referenceOf(BUSINESS, subs[0].id),
      back_url: 'https://app.wapsell.test/panel/plan',
      auto_recurring: {
        frequency: 1,
        frequency_type: 'months',
        transaction_amount: 89_000,
        currency_id: 'ARS',
      },
    });
    expect(subs[0]).toMatchObject({
      plan: 'CADENA',
      estado: 'PENDIENTE',
      mpPreapprovalId: 'pre-1',
    });
    expect(audit.map((a) => a.accion)).toEqual(['SUSCRIPCION_INICIADA']);
    expect(audit[0].usuarioId).toBe('usuario-of-u1');
  });

  it('does not take a second subscription while one is paying', async () => {
    const { service, subs } = setup();
    subs.push({ id: 'sub-x', businessId: BUSINESS, estado: 'ACTIVA', mpPreapprovalId: 'pre-x' });
    await expect(service.subscribe(BUSINESS, 'u1', 'NEGOCIO', 'a@b.test')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('refuses an unsigned notice', async () => {
    const { service } = setup();
    await expect(
      service.handleNotification({
        signature: 'ts=1,v1=bad',
        requestId: 'req-1',
        query: {},
        body: { type: 'subscription_preapproval', data: { id: 'pre-1' } },
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('an authorized card starts the plan; an approved debit pays a month; a repeat changes nothing', async () => {
    const { service, subs, empresa, pagos } = setup();
    // A Business from before that chose to pay: no free days (OR-B4-075), the month counts at once.
    empresa.cobroPlanDesde = null;
    subs.push({
      id: 'sub-1',
      businessId: BUSINESS,
      plan: 'CADENA',
      estado: 'PENDIENTE',
      mpPreapprovalId: 'pre-1',
      montoMensual: new Prisma.Decimal(89_000),
      pagadoHasta: null,
      enMoraDesde: null,
    });
    const preapproval = {
      id: 'pre-1',
      status: 'authorized',
      external_reference: referenceOf(BUSINESS, 'sub-1'),
    };
    mockMercadoPago({
      'GET /preapproval/pre-1': preapproval,
      'GET /authorized_payments/77': {
        id: 77,
        preapproval_id: 'pre-1',
        transaction_amount: 89_000,
        payment: { id: 9, status: 'approved' },
      },
    });
    await expect(
      service.handleNotification({
        ...signed('pre-1', 'secreto'),
        query: {},
        body: { type: 'subscription_preapproval', data: { id: 'pre-1' } },
      }),
    ).resolves.toEqual({ handled: true });
    expect(subs[0].estado).toBe('ACTIVA');
    expect(empresa.plan).toBe('CADENA');

    const now = new Date('2027-01-10T12:00:00Z');
    await service.syncAuthorizedPayment('77', now);
    await service.syncAuthorizedPayment('77', now);
    expect(pagos).toHaveLength(1);
    expect(pagos[0]).toMatchObject({ aprobado: true, referenciaProveedor: '77' });
    expect((subs[0].pagadoHasta as Date).toISOString()).toBe('2027-02-10T12:00:00.000Z');
  });

  it('a rejected debit puts it in mora; an approved retry opens the paused store again', async () => {
    const { service, subs, empresa, audit } = setup();
    subs.push({
      id: 'sub-1',
      businessId: BUSINESS,
      plan: 'NEGOCIO',
      estado: 'ACTIVA',
      mpPreapprovalId: 'pre-1',
      montoMensual: new Prisma.Decimal(39_000),
      pagadoHasta: new Date('2027-02-01T00:00:00Z'),
      enMoraDesde: null,
    });
    const routes: Record<string, unknown> = {
      'GET /preapproval/pre-1': {
        id: 'pre-1',
        status: 'authorized',
        external_reference: referenceOf(BUSINESS, 'sub-1'),
      },
      'GET /authorized_payments/80': {
        id: 80,
        preapproval_id: 'pre-1',
        payment: { status: 'rejected' },
      },
    };
    mockMercadoPago(routes);
    const failedAt = new Date('2027-02-01T10:00:00Z');
    await service.syncAuthorizedPayment('80', failedAt);
    expect(subs[0]).toMatchObject({ estado: 'EN_MORA', enMoraDesde: failedAt });

    // Not yet 7 days: the store stays open.
    await expect(service.pauseIfDue(BUSINESS, new Date('2027-02-07T10:00:00Z'))).resolves.toBe(
      false,
    );
    await expect(service.pauseIfDue(BUSINESS, new Date('2027-02-08T10:00:00Z'))).resolves.toBe(
      true,
    );
    expect(empresa.pausadaPorPagoAt).toEqual(new Date('2027-02-08T10:00:00Z'));
    // A second sweep does not pause again.
    await expect(service.pauseIfDue(BUSINESS, new Date('2027-02-09T10:00:00Z'))).resolves.toBe(
      false,
    );

    routes['GET /authorized_payments/80'] = {
      id: 80,
      preapproval_id: 'pre-1',
      payment: { status: 'approved' },
    };
    await service.syncAuthorizedPayment('80', new Date('2027-02-10T10:00:00Z'));
    expect(subs[0]).toMatchObject({ estado: 'ACTIVA', enMoraDesde: null });
    expect(empresa.pausadaPorPagoAt).toBeNull();
    expect(audit.map((a) => a.accion)).toEqual([
      'SUSCRIPCION_EN_MORA',
      'SUSCRIPCION_PAUSO_TIENDA',
      'SUSCRIPCION_ACTIVA',
    ]);
  });

  it('ignores a preapproval whose reference is not a Wapsell plan', async () => {
    const { service, forCompany } = setup();
    mockMercadoPago({
      'GET /preapproval/pre-9': {
        id: 'pre-9',
        status: 'authorized',
        external_reference: 'otra-cosa',
      },
    });
    await expect(service.syncPreapproval('pre-9')).resolves.toEqual({ handled: false });
    expect(forCompany).not.toHaveBeenCalled();
  });

  it('cancelling tells Mercado Pago first, then ends it here', async () => {
    const { service, subs } = setup();
    subs.push({ id: 'sub-1', businessId: BUSINESS, estado: 'ACTIVA', mpPreapprovalId: 'pre-1' });
    const calls = mockMercadoPago({
      'PUT /preapproval/pre-1': { id: 'pre-1', status: 'cancelled' },
    });
    await service.cancel(BUSINESS, 'u1');
    expect(calls).toEqual([
      { url: '/preapproval/pre-1', method: 'PUT', body: { status: 'cancelled' } },
    ]);
    expect(subs[0].estado).toBe('CANCELADA');
  });

  it('OR-B4-075: the first card of a new Business gets 14 free days, and the store opens with it', async () => {
    const { service, subs, empresa } = setup();
    empresa.pausadaPorPagoAt = new Date('2026-12-31T00:00:00Z'); // registered: paused until the card
    const calls = mockMercadoPago({
      'POST /preapproval': {
        id: 'pre-1',
        status: 'pending',
        init_point: 'https://mp.test/checkout/pre-1',
      },
    });
    const before = Date.now();
    await service.subscribe(BUSINESS, 'u1', 'NEGOCIO', 'dueno@example.test');
    const start = new Date(
      (calls[0].body as { auto_recurring: { start_date: string } }).auto_recurring.start_date,
    );
    const days = (start.getTime() - before) / (24 * 60 * 60 * 1000);
    expect(days).toBeGreaterThan(13.99);
    expect(days).toBeLessThan(14.01);
    expect((await service.status(BUSINESS)).conPrueba).toBe(true);

    mockMercadoPago({
      'GET /preapproval/pre-1': {
        id: 'pre-1',
        status: 'authorized',
        external_reference: referenceOf(BUSINESS, subs[0].id as string),
      },
    });
    await service.syncPreapproval('pre-1');
    expect(subs[0].estado).toBe('ACTIVA');
    expect((subs[0].pagadoHasta as Date).getTime()).toBeGreaterThan(Date.now() + 13 * 86_400_000);
    expect(empresa.pausadaPorPagoAt).toBeNull();
    const status = await service.status(BUSINESS);
    expect(status.suscripcion?.enPrueba).toBe(true);
    expect(status.aviso).toBeNull();
    expect(status.conPrueba).toBe(false);
  });

  it('OR-B4-075: without a card, a new Business pauses; a Business from before never does', async () => {
    const { service, empresa } = setup();
    const now = new Date('2027-01-05T00:00:00Z');
    await expect(service.pauseIfDue(BUSINESS, now)).resolves.toBe(true);
    expect(empresa.pausadaPorPagoAt).toEqual(now);

    const before = setup();
    before.empresa.cobroPlanDesde = null;
    await expect(before.service.pauseIfDue(BUSINESS, now)).resolves.toBe(false);
    expect(before.empresa.pausadaPorPagoAt).toBeNull();
    expect((await before.service.status(BUSINESS)).aviso).toBeNull();
  });

  it('OR-B4-075: an ended debit keeps the plan to the last paid day, then the store pauses', async () => {
    const { service, subs, empresa } = setup();
    subs.push({
      id: 'sub-1',
      businessId: BUSINESS,
      plan: 'NEGOCIO',
      estado: 'CANCELADA',
      mpPreapprovalId: 'pre-1',
      montoMensual: new Prisma.Decimal(39_000),
      pagadoHasta: new Date('2027-03-01T00:00:00Z'),
      enMoraDesde: null,
      canceladaAt: new Date('2027-02-10T00:00:00Z'),
    });
    const status = await service.status(BUSINESS);
    expect(status.aviso).toEqual({
      motivo: 'BAJA',
      pausada: false,
      pausaEl: new Date('2027-03-01T00:00:00Z'),
    });
    expect(status.conPrueba).toBe(false);
    await expect(service.pauseIfDue(BUSINESS, new Date('2027-02-28T00:00:00Z'))).resolves.toBe(
      false,
    );
    await expect(service.pauseIfDue(BUSINESS, new Date('2027-03-01T00:00:00Z'))).resolves.toBe(
      true,
    );
    expect(empresa.pausadaPorPagoAt).toEqual(new Date('2027-03-01T00:00:00Z'));
  });

  describe('OR-B4-076 gratificaciones and plan changes', () => {
    const now = new Date('2027-02-10T15:00:00Z');
    const paid = new Date('2027-02-20T12:00:00Z');
    const payingSub = () => ({
      id: 'sub-x',
      businessId: BUSINESS,
      plan: 'NEGOCIO',
      estado: 'ACTIVA',
      mpPreapprovalId: 'pre-x',
      montoMensual: new Prisma.Decimal(39_000),
      pagadoHasta: paid,
      enMoraDesde: null,
      canceladaAt: null,
    });

    it('the card is debited the plan less Wapsell’s share; with all of it there is no card', async () => {
      const { service, grants } = setup();
      grants.push({
        id: 'g1',
        businessId: BUSINESS,
        porcentaje: 50,
        hasta: paid,
        finalizadaAt: null,
      });
      const calls = mockMercadoPago({
        'POST /preapproval': { id: 'pre-1', status: 'pending', init_point: 'https://mp.test/c' },
      });
      await service.subscribe(BUSINESS, 'u1', 'CADENA', 'a@b.test');
      expect(calls[0].body).toMatchObject({ auto_recurring: { transaction_amount: 44_500 } });
      grants[0].porcentaje = 100;
      await expect(service.subscribe(BUSINESS, 'u1', 'CADENA', 'a@b.test')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('a plan chosen by the Owner applies on the next debit, with its new price', async () => {
      const { service, subs, empresa, audit } = setup();
      subs.push(payingSub());
      const calls = mockMercadoPago({ 'PUT /preapproval/pre-x': { id: 'pre-x' } });
      await expect(service.changePlan(BUSINESS, 'u1', 'CADENA', now)).resolves.toEqual({
        planSiguiente: 'CADENA',
        desde: paid,
      });
      expect(empresa).toMatchObject({
        plan: 'NEGOCIO',
        planSiguiente: 'CADENA',
        planSiguienteDesde: paid,
      });
      expect(calls[0]).toMatchObject({
        method: 'PUT',
        body: { auto_recurring: { transaction_amount: 89_000, currency_id: 'ARS' } },
      });
      expect(subs[0].montoMensual).toBe(89_000);
      expect(audit.map((a) => a.accion)).toContain('SUSCRIPCION_CAMBIO_PLAN');
      // Not before its day; then the plan changes.
      expect(await service.applyPlanChange(BUSINESS, now)).toBe(false);
      expect(await service.applyPlanChange(BUSINESS, paid)).toBe(true);
      expect(empresa).toMatchObject({ plan: 'CADENA', planSiguiente: null });
      expect(audit.map((a) => a.accion)).toContain('SUSCRIPCION_PLAN_APLICADO');
    });

    it('Holding is arranged with Wapsell, not chosen here', async () => {
      const { service } = setup();
      await expect(service.changePlan(BUSINESS, 'u1', 'HOLDING', now)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('a 100 % gratificación ends the debit; renewing the same share adds months after it', async () => {
      const { service, subs, grants, audit } = setup();
      subs.push(payingSub());
      const calls = mockMercadoPago({
        'PUT /preapproval/pre-x': { id: 'pre-x', status: 'cancelled' },
      });
      const first = await service.setGratification(BUSINESS, 'admin', { porcentaje: 100 }, now);
      expect(first?.hasta).toEqual(new Date('2027-08-10T15:00:00Z'));
      expect(calls[0]).toMatchObject({ method: 'PUT', body: { status: 'cancelled' } });
      expect(subs[0].estado).toBe('CANCELADA');
      const renewed = await service.setGratification(BUSINESS, 'admin', { porcentaje: 100 }, now);
      expect(renewed?.hasta).toEqual(new Date('2028-02-10T15:00:00Z'));
      expect(grants.filter((g) => g.finalizadaAt === null)).toHaveLength(1);
      expect(audit.filter((a) => a.accion === 'PLATFORM_GRATIFICACION')).toHaveLength(2);
    });

    it('removing it from a Business with no card gives 7 days for the card', async () => {
      const { service, grants, empresa } = setup();
      empresa.cobroPlanDesde = null;
      grants.push({
        id: 'g1',
        businessId: BUSINESS,
        porcentaje: 100,
        hasta: paid,
        finalizadaAt: null,
      });
      await expect(
        service.setGratification(BUSINESS, 'admin', { porcentaje: 0 }, now),
      ).resolves.toBeNull();
      expect(empresa.cobroPlanDesde).toEqual(new Date('2027-02-17T15:00:00Z'));
      expect(grants[0].finalizadaAt).toEqual(now);
      await expect(
        service.setGratification(BUSINESS, 'admin', { porcentaje: 101 }, now),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
