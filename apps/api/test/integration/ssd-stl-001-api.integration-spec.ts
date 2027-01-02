import type { ChildProcess } from 'node:child_process';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { AttributionPersonReader } from '../../src/attribution/attribution-person.reader';
import { ensureRoleTemplates } from '../../src/authorization/business-roles';
import { toDate } from '../../src/collaborations/collaboration-rules';
import { CollaborationReader } from '../../src/collaborations/collaboration.reader';
import { SettlementNoticeService } from '../../src/network-settlements/settlement-notice.service';
import {
  dayOf,
  firstDay,
  monthOf,
  nextMonth,
} from '../../src/network-settlements/settlement-rules';
import { SettlementReader } from '../../src/network-settlements/settlement.reader';
import { SettlementsBuilderService } from '../../src/network-settlements/settlements-builder.service';
import { SettlementsProcessService } from '../../src/process-intelligence/settlements-process.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * SSD-STL-001, stage B — the account of a business with a creator: lines from the agreements and the
 * sales, the closing of the month, and the payment by its two sides. Real DB; the calendar's pass runs
 * here as the API runs it, on the day each test says.
 */
describe('SSD-STL-001 — liquidaciones', () => {
  let prisma: PrismaService;
  let app: TenantPrismaService;
  let builder: SettlementsBuilderService;
  let notices: SettlementNoticeService;
  const told: { to: string[]; title: string; url: string }[] = [];
  const mails: string[] = [];
  let suffix: string;
  let bar: string;
  let cafe: string;
  let seq = 0;
  const auth: Record<string, string> = {};
  const usuarios: Record<string, string> = {};
  const users: Record<string, string> = {};
  const codes: Record<string, string> = {};

  /** Noon in Argentina. */
  const noon = (day: string) => new Date(`${day}T12:00:00-03:00`);
  const pass = (day: string) => builder.tick(noon(day));

  type Terms = { honorarioTipo: string; honorarioMonto?: string; honorarioPorcentaje?: string };
  async function agreement(
    terms: Terms,
    desde: string,
    hasta: string,
    { estado = 'EN_CURSO', cumplido = hasta, who = 'juana' } = {},
  ) {
    const { id: campaignId } = await prisma.campaign.create({
      data: {
        businessId: bar,
        nombre: 'Cerveza de verano',
        desde: toDate(desde),
        hasta: toDate(hasta),
        estado: 'ABIERTA',
        creadoPorUsuarioId: usuarios.owner,
      },
    });
    const { id } = await prisma.campaignAgreement.create({
      data: {
        businessId: bar,
        campaignId,
        creadorUserId: users[who],
        codeId: codes[who],
        estado,
        aceptadoAt: noon(desde),
        ...(estado === 'CANCELADO'
          ? { canceladoPor: 'COMERCIO', motivoCodigo: 'OTRO', motivoTexto: 'Cambio de planes' }
          : {}),
      },
    });
    await prisma.agreementTerms.create({
      data: {
        businessId: bar,
        agreementId: id,
        version: 1,
        autor: 'COMERCIO',
        desde: toDate(desde),
        hasta: toDate(hasta),
        ...terms,
      },
    });
    await prisma.deliverable.create({
      data: {
        businessId: bar,
        agreementId: id,
        orden: 1,
        tipo: 'POST',
        descripcion: 'Una foto',
        fechaLimite: toDate(hasta),
        ...(estado === 'CUMPLIDO'
          ? {
              estado: 'APROBADO',
              evidenciaUrl: 'https://example.test/post',
              enviadoAt: noon(cumplido),
              revisadoAt: noon(cumplido),
            }
          : {}),
      },
    });
    return id;
  }
  async function sale(monto: string, at: Date, who = 'juana') {
    const { id: ventaId } = await prisma.venta.create({
      data: { businessId: bar, usuarioId: usuarios.owner, canal: 'presencial', total: monto },
    });
    const { id } = await prisma.attributionRecord.create({
      data: {
        businessId: bar,
        ventaId,
        codeId: codes[who],
        creadorUserId: users[who],
        montoAtribuido: monto,
        eventId: `venta:${ventaId}`,
        createdAt: at,
      },
    });
    return id;
  }
  const giveBack = (recordId: string, monto: string, at: Date) => {
    seq += 1;
    return prisma.attributionAdjustment.create({
      data: {
        businessId: bar,
        recordId,
        motivo: 'DEVOLUCION',
        origenId: `d${seq}`,
        monto,
        eventId: `devolucion:${seq}-${suffix}`,
        createdAt: at,
      },
    });
  };
  /** «3: A_PAGAR 100.00 [FIJO 100.00]», month by month. */
  const accounts = async (who = 'juana') =>
    (
      await prisma.settlement.findMany({
        where: { businessId: bar, creadorUserId: users[who] },
        include: { SettlementLine: { orderBy: [{ fecha: 'asc' }, { createdAt: 'asc' }] } },
        orderBy: [{ anio: 'asc' }, { mes: 'asc' }],
      })
    ).map(
      (s) =>
        `${s.mes}: ${s.estado} ${s.total.toFixed(2)} [${s.SettlementLine.map(
          (l) => `${l.tipo} ${l.monto?.toFixed(2) ?? '?'}`,
        ).join(', ')}]`,
    );

  beforeAll(async () => {
    prisma = new PrismaService();
    app = new TenantPrismaService();
    await Promise.all([prisma.$connect(), app.$connect()]);
    const scoped = new CompanyScopedPrismaService(app);
    const reader = new SettlementReader(prisma);
    type Push = { title: string; url: string };
    const pushed = (to: string[], { title, url }: Push) =>
      Promise.resolve(told.push({ to, title, url }));
    notices = new SettlementNoticeService(
      scoped,
      reader,
      new AttributionPersonReader(prisma),
      new CollaborationReader(prisma),
      { send: (to: string) => Promise.resolve(mails.push(to) > 0) } as never,
      {
        pushToBuyer: (id: string, notice: Push) => pushed([id], notice),
        pushToTeam: (_: string, ids: string[], notice: Push) => pushed(ids, notice),
      } as never,
    );
    builder = new SettlementsBuilderService(scoped, reader, notices);
    suffix = Date.now().toString(36);
    const business = async (tag: string) => {
      const { id } = await prisma.empresa.create({
        data: { nombre: `STLA ${tag} ${suffix}`, slug: `stla-${tag}-${suffix}`, configuracion: {} },
      });
      await prisma.$transaction((tx) => ensureRoleTemplates(tx, id));
      return id;
    };
    bar = await business('bar');
    cafe = await business('cafe');
    const staff = async (
      key: string,
      businessId: string,
      role: 'OWNER' | 'VENDEDOR',
      codigo?: string,
    ) => {
      const email = `stla-${key}-${suffix}@example.test`;
      const rolNegocioId = codigo
        ? (await prisma.rolNegocio.findFirstOrThrow({ where: { businessId, codigo } })).id
        : null;
      const usuario = await prisma.usuario.create({
        data: { businessId, nombre: key, email, activo: true, rol: role, rolNegocioId },
      });
      const user = await prisma.user.create({
        data: { email: `u-${email}`, nombre: key, usuarioId: usuario.id },
      });
      await prisma.membership.create({
        data: { userId: user.id, businessId, role, status: 'ACTIVE', rolNegocioId },
      });
      usuarios[key] = usuario.id;
      auth[key] =
        `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId, permisos: [] })}`;
    };
    await staff('owner', bar, 'OWNER');
    await staff('seller', bar, 'VENDEDOR');
    await staff('manager', bar, 'VENDEDOR', 'ENCARGADO_LOCAL');
    await staff('rival', cafe, 'OWNER');
    for (const key of ['juana', 'pedro']) {
      const email = `stla-${key}-${suffix}@example.test`;
      const { id: userId } = await prisma.user.create({ data: { email, nombre: key } });
      const { id: sub } = await prisma.comprador.create({
        data: { userId, email: `c-${email}`, nombre: key, emailVerificadoAt: new Date() },
      });
      await prisma.networkProfile.create({
        data: { userId, alias: `${key}_${suffix}`, nombreVisible: key, visibilidad: 'PUBLICO' },
      });
      users[key] = userId;
      codes[key] = (
        await prisma.attributionCode.create({
          data: {
            businessId: bar,
            creadorUserId: userId,
            codigo: `${key}${suffix}`.toUpperCase().slice(0, 16),
            aceptadoAt: new Date('2026-01-01T12:00:00Z'),
            estado: 'ACTIVO',
            creadoPorUsuarioId: usuarios.owner,
          },
        })
      ).id;
      const jwt = new JwtService({ secret: process.env.JWT_SECRET });
      auth[key] = `Bearer ${await jwt.signAsync({ sub, typ: 'comprador' })}`;
    }
  }, 60000);

  afterEach(async () => {
    const scope = { where: { businessId: bar } };
    told.length = 0;
    mails.length = 0;
    await prisma.settlementPayment.deleteMany(scope);
    await prisma.settlementLine.deleteMany(scope);
    await prisma.settlement.deleteMany(scope);
    await prisma.attributionAdjustment.deleteMany(scope);
    await prisma.attributionRecord.deleteMany(scope);
    await prisma.venta.deleteMany(scope);
    await prisma.deliverable.deleteMany(scope);
    await prisma.agreementTerms.deleteMany(scope);
    await prisma.campaignAgreement.deleteMany(scope);
    await prisma.campaign.deleteMany(scope);
  });

  afterAll(async () => {
    const companies = [bar, cafe];
    const scope = { where: { businessId: { in: companies } } };
    await prisma.attributionCode.deleteMany(scope);
    await prisma.auditLog.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.user.deleteMany({ where: { usuarioId: { in: Object.values(usuarios) } } });
    await prisma.usuario.deleteMany(scope);
    await prisma.rolNegocioPermiso.deleteMany(scope);
    await prisma.rolNegocio.deleteMany(scope);
    const people = { in: Object.values(users) };
    await prisma.networkProfile.deleteMany({ where: { userId: people } });
    await prisma.comprador.deleteMany({ where: { userId: people } });
    await prisma.user.deleteMany({ where: { id: people } });
    await deleteStoreCompanies(prisma, companies);
    await Promise.all([prisma.$disconnect(), app.$disconnect()]);
  });

  describe('the lines and the month', () => {
    const FIXED = { honorarioTipo: 'FIJO', honorarioMonto: '20000.00' };
    const TENTH = { honorarioTipo: 'POR_VENTA', honorarioPorcentaje: '10' };

    it('UAT: a fixed fee enters the month it was fulfilled in, once, and the month closes', async () => {
      await agreement(FIXED, '2026-02-20', '2026-03-31', {
        estado: 'CUMPLIDO',
        cumplido: '2026-03-12',
      });
      await agreement(FIXED, '2026-02-20', '2026-03-31', { who: 'pedro' }); // still running
      await pass('2026-03-15');
      await pass('2026-03-16');
      expect(await accounts()).toEqual(['3: ABIERTA 20000.00 [FIJO 20000.00]']);
      expect(await accounts('pedro')).toEqual([]);
      await pass('2026-04-01');
      expect(await accounts()).toEqual(['3: A_PAGAR 20000.00 [FIJO 20000.00]']);
      const closed = await prisma.auditLog.count({
        where: { businessId: bar, accion: 'LIQUIDACION_CERRADA' },
      });
      expect(closed).toBe(1);
    });

    it('UAT: 10 % of what was sold inside the days of the agreement, in Argentina', async () => {
      await agreement(TENTH, '2026-03-05', '2026-03-20');
      await sale('60000.00', noon('2026-03-10'));
      await sale('40000.00', new Date('2026-03-21T02:59:00Z')); // still the 20th
      await sale('999.00', new Date('2026-03-21T03:00:00Z')); // the 21st
      await sale('999.00', new Date('2026-03-05T02:59:00Z')); // the 4th
      await sale('999.00', noon('2026-03-10'), 'pedro'); // nothing agreed
      await pass('2026-03-25');
      expect(await accounts()).toEqual([
        '3: ABIERTA 10000.00 [PORCENTAJE 6000.00, PORCENTAJE 4000.00]',
      ]);
      expect(await accounts('pedro')).toEqual([]);
    });

    it('a mixed fee adds both; one cut short pays what it sold until that day', async () => {
      await agreement(
        { honorarioTipo: 'MIXTO', honorarioMonto: '500.00', honorarioPorcentaje: '5' },
        '2026-03-01',
        '2026-03-10',
        { estado: 'CUMPLIDO' },
      );
      const cut = await agreement(TENTH, '2026-03-11', '2026-03-30', { estado: 'CANCELADO' });
      await prisma.$executeRaw`UPDATE "CampaignAgreement" SET "updatedAt" = ${noon('2026-03-15')}
        WHERE "id" = ${cut}`;
      await sale('1000.00', noon('2026-03-05'));
      await sale('1000.00', noon('2026-03-15'));
      await sale('1000.00', noon('2026-03-16'));
      await pass('2026-03-20');
      expect(await accounts()).toEqual([
        '3: ABIERTA 650.00 [PORCENTAJE 50.00, FIJO 500.00, PORCENTAJE 100.00]',
      ]);
    });

    it('BR-STL-005: a late return leaves the closed month alone and takes off from the open one', async () => {
      await agreement(TENTH, '2026-03-01', '2026-04-30');
      const march = await sale('1000.00', noon('2026-03-10'));
      await pass('2026-04-01');
      await sale('3000.00', noon('2026-04-05'));
      await giveBack(march, '-400.00', noon('2026-04-06'));
      await giveBack(march, '-600.00', noon('2026-04-07'));
      await pass('2026-04-08');
      await pass('2026-04-09');
      expect(await accounts()).toEqual([
        '3: A_PAGAR 100.00 [PORCENTAJE 100.00]',
        '4: ABIERTA 200.00 [PORCENTAJE 300.00, REVERSION -40.00, REVERSION -60.00]',
      ]);
      const line = await prisma.settlementLine.findFirst({
        where: { businessId: bar, origenClave: `ATTR:${march}` },
      });
      expect(line?.estado).toBe('COMPENSADA');
    });

    it('a month against the creator has nothing to pay and goes on to the next, until it is made up for', async () => {
      await agreement(TENTH, '2026-03-01', '2026-06-30');
      const march = await sale('1000.00', noon('2026-03-10'));
      await pass('2026-04-01');
      await giveBack(march, '-1000.00', noon('2026-04-06'));
      await pass('2026-05-01');
      await pass('2026-06-01'); // May had only what came from April
      await sale('2500.00', noon('2026-06-02'));
      await pass('2026-07-01');
      expect(await accounts()).toEqual([
        '3: A_PAGAR 100.00 [PORCENTAJE 100.00]',
        '4: SIN_PAGO -100.00 [REVERSION -100.00]',
        '5: SIN_PAGO -100.00 [SALDO -100.00]',
        '6: A_PAGAR 150.00 [SALDO -100.00, PORCENTAJE 250.00]',
      ]);
      const saldo = await prisma.settlementLine.findFirst({
        where: { businessId: bar, tipo: 'SALDO' },
        orderBy: { fecha: 'asc' },
      });
      expect(saldo?.motivo).toBe('Saldo de abril de 2026');
    });

    it('a month at zero closes with nothing to pay and carries nothing', async () => {
      await agreement(TENTH, '2026-03-01', '2026-03-31');
      const one = await sale('1000.00', noon('2026-03-10'));
      await giveBack(one, '-1000.00', noon('2026-03-11'));
      await pass('2026-04-02');
      expect(await accounts()).toEqual(['3: SIN_PAGO 0.00 [PORCENTAJE 100.00, REVERSION -100.00]']);
    });
  });

  describe('the notices (§25, §32)', () => {
    const FIXED = { honorarioTipo: 'FIJO', honorarioMonto: '20000.00' };
    const done = { estado: 'CUMPLIDO' };
    const ownerUser = async () =>
      (await prisma.user.findFirstOrThrow({ where: { usuarioId: usuarios.owner } })).id;
    const ours = async () => {
      const id = await ownerUser();
      return told.filter((t) => t.to.includes(id));
    };

    it('what is to be paid is told by day, once, in one message for every account', async () => {
      await agreement(FIXED, '2026-03-01', '2026-03-10', done);
      await agreement(FIXED, '2026-03-01', '2026-03-10', { ...done, who: 'pedro' });
      await builder.tick(new Date('2026-04-01T01:30:00-03:00'));
      expect(await accounts()).toEqual(['3: A_PAGAR 20000.00 [FIJO 20000.00]']);
      expect(await ours()).toEqual([]);
      await pass('2026-04-01');
      await pass('2026-04-02');
      expect(await ours()).toEqual([
        {
          to: [await ownerUser()], // the manager sees the accounts but does not pay
          title: 'Tenés 2 cuentas con creadores para pagar',
          url: '/panel/liquidaciones?estado=A_PAGAR',
        },
      ]);
      expect(mails.filter((m) => m === `u-stla-owner-${suffix}@example.test`)).toHaveLength(1);
    });

    it('a month later it is reminded once, and only what is still to be paid', async () => {
      await agreement(FIXED, '2026-03-01', '2026-03-10', done);
      await agreement(FIXED, '2026-03-01', '2026-03-10', { ...done, who: 'pedro' });
      await pass('2026-04-01');
      told.length = 0;
      await pass('2026-04-02');
      expect(await ours()).toEqual([]);
      // The trail is never changed, so it is the pass that goes ahead of the real clock.
      const later = (days: number) => dayOf(new Date(Date.now() + days * 24 * 3_600_000));
      await prisma.settlement.updateMany({
        where: { businessId: bar, creadorUserId: users.pedro },
        data: { estado: 'PAGADA_INFORMADA' },
      });
      await pass(later(29));
      expect(await ours()).toEqual([]);
      await pass(later(32));
      await pass(later(33));
      expect((await ours()).map((t) => t.title)).toEqual([
        'Hace más de 30 días que tenés una cuenta con creadores sin pagar',
      ]);
    });

    it('each one is told what the other did; of another business there is nothing to tell', async () => {
      await agreement(FIXED, '2026-03-01', '2026-03-10', done);
      await pass('2026-04-01');
      told.length = 0;
      mails.length = 0;
      const { id } = await prisma.settlement.findFirstOrThrow({ where: { businessId: bar } });
      expect(await notices.tell(bar, id, 'PAGO_INFORMADO')).toBe(true);
      expect(await notices.tell(bar, id, 'NO_RECIBIDO')).toBe(true);
      expect(await notices.tell(cafe, id, 'CONFIRMADO')).toBe(false);
      expect(told.map((t) => [t.title, t.url])).toEqual([
        [`STLA bar ${suffix} informó que te pagó`, `/cuenta/red/cobros/${bar}/${id}`],
        [`@juana_${suffix} avisó que no le llegó el pago`, `/panel/liquidaciones/${id}`],
      ]);
      expect(mails).toEqual([
        `c-stla-juana-${suffix}@example.test`,
        `u-stla-owner-${suffix}@example.test`,
      ]);
    });
  });

  describe('the payment, by its two sides', () => {
    const PORT = '3573';
    const today = dayOf(new Date());
    const now = monthOf(today);
    const before = now.mes === 1 ? { anio: now.anio - 1, mes: 12 } : { ...now, mes: now.mes - 1 };
    const inBefore = `${firstDay(before).slice(0, 8)}10`;
    let server: ChildProcess;

    const as = (who: string, method: 'get' | 'post', path: string) =>
      request(`http://127.0.0.1:${PORT}`)[method](`/red${path}`).set('Authorization', auth[who]);
    const mine = (id: string, action = '') => `/creador/cobros/${bar}/${id}${action}`;
    const pay = (id: string, monto: string, over: object = {}) =>
      as('owner', 'post', `/liquidaciones/${id}/pagos`).send({ fecha: today, monto, ...over });
    /** An account of last month, closed, for a fee of $1.000 unless said otherwise. */
    const owed = async (agreed?: Terms) => {
      const terms = agreed ?? { honorarioTipo: 'FIJO', honorarioMonto: '1000.00' };
      await agreement(terms, inBefore, inBefore, { estado: 'CUMPLIDO' });
      await builder.tick();
      const where = { businessId: bar, creadorUserId: users.juana, ...before };
      return (await prisma.settlement.findFirstOrThrow({ where })).id;
    };

    beforeAll(async () => {
      server = spawnApi({ PORT });
      await waitPort(Number(PORT));
    }, 120000);

    afterAll(() => {
      if (server && !server.killed) server.kill();
    });

    it('told, confirmed, and the same numbers for both', async () => {
      const id = await owed();
      const early = await as('juana', 'post', mine(id, '/confirmar')).expect(409);
      expect(early.body.code).toBe('SIN_PAGO_INFORMADO');

      const { body: list } = await as('owner', 'get', `/liquidaciones?anio=${before.anio}`).expect(
        200,
      );
      expect(list.resumen.aPagar).toBe('1000.00');
      expect(list.items).toEqual([
        {
          id,
          ...before,
          estado: 'A_PAGAR',
          total: '1000.00',
          pagado: '0.00',
          faltaMonto: false,
          alias: `juana_${suffix}`,
        },
      ]);

      const paid = await pay(id, '1000', { referencia: 'Transferencia del viernes' }).expect(201);
      expect(paid.body).toMatchObject({ estado: 'PAGADA_INFORMADA', pagado: '1000.00' });
      const twice = await pay(id, '1000').expect(409);
      expect(twice.body.code).toBe('PAGO_YA_INFORMADO');

      const { body: hers } = await as('juana', 'get', mine(id)).expect(200);
      const { body: theirs } = await as('owner', 'get', `/liquidaciones/${id}`).expect(200);
      expect(hers.lineas).toEqual(theirs.lineas);
      expect(hers.lineas).toMatchObject([
        { tipo: 'FIJO', monto: '1000.00', campana: 'Cerveza de verano', fecha: inBefore },
      ]);
      expect(hers.comercio.nombre).toBe(`STLA bar ${suffix}`);

      await as('juana', 'post', mine(id, '/confirmar')).expect(200);
      const { body: done } = await as('juana', 'post', mine(id, '/confirmar')).expect(200);
      expect(done.estado).toBe('PAGADA_CONFIRMADA');
      expect(done.pagos[0].confirmadoAt).toBeTruthy();
      // §28: the process log says the same, without amounts.
      const process = new SettlementsProcessService(new CompanyScopedPrismaService(app));
      const log = (await process.eventLog(bar)).filter((e) => e.caseId === id);
      expect(log.map((e) => e.activity)).toEqual([
        'SettlementOpened',
        'SettlementDue',
        'PaymentReported',
        'PaymentConfirmed',
      ]);
      expect(await process.eventLog(cafe)).toEqual([]);
      const more = await pay(id, '1').expect(409);
      expect(more.body.code).toBe('NADA_A_PAGAR');
      const { body: year } = await as('juana', 'get', `/creador/cobros?anio=${before.anio}`).expect(
        200,
      );
      expect(year.items).toMatchObject([{ id, businessId: bar, estado: 'PAGADA_CONFIRMADA' }]);
      // Nothing was left over.
      expect(await prisma.settlement.count({ where: { businessId: bar } })).toBe(1);
    });

    it('what an earlier year left unsettled is there without asking for the year', async () => {
      await agreement(
        { honorarioTipo: 'FIJO', honorarioMonto: '800.00' },
        '2026-02-10',
        '2026-02-10',
        {
          estado: 'CUMPLIDO',
        },
      );
      await pass('2026-03-02');
      const where = { businessId: bar, creadorUserId: users.juana };
      const { id } = await prisma.settlement.findFirstOrThrow({ where });
      await prisma.settlement.update({ where: { id }, data: { anio: now.anio - 1 } });
      const seen = async (query = '') => [
        (await as('owner', 'get', `/liquidaciones${query}`).expect(200)).body.items.length,
        (await as('juana', 'get', `/creador/cobros${query}`).expect(200)).body.items.length,
      ];
      expect(await seen()).toEqual([1, 1]);
      expect(await seen(`?anio=${now.anio}`)).toEqual([0, 0]);
      await pay(id, '800').expect(201);
      expect(await seen()).toEqual([1, 1]);
      await as('juana', 'post', mine(id, '/confirmar')).expect(200);
      expect(await seen()).toEqual([0, 0]);
    });

    it('what was paid short goes on to this month, in sight of both', async () => {
      const id = await owed();
      await pay(id, '700.50').expect(201);
      await as('juana', 'post', mine(id, '/confirmar')).expect(200);
      const next = await prisma.settlement.findFirstOrThrow({
        where: { businessId: bar, ...now },
        include: { SettlementLine: true },
      });
      expect(next).toMatchObject({ estado: 'ABIERTA' });
      expect(next.total.toFixed(2)).toBe('299.50');
      const { body } = await as('juana', 'get', mine(next.id)).expect(200);
      expect(body.lineas).toMatchObject([{ tipo: 'SALDO', monto: '299.50' }]);
    });

    it('in two payments; not received, paid again and confirmed', async () => {
      const id = await owed();
      await pay(id, '400').expect(201);
      const both = await pay(id, '600').expect(201);
      expect(both.body.pagado).toBe('1000.00');
      const { body: dispute } = await as('juana', 'post', mine(id, '/no-recibido'))
        .send({ motivo: 'No me llegó nada' })
        .expect(200);
      expect(dispute).toMatchObject({ estado: 'EN_DISPUTA', pagado: '0.00' });
      await pay(id, '1000').expect(201);
      const { body: done } = await as('juana', 'post', mine(id, '/confirmar')).expect(200);
      expect(done).toMatchObject({ estado: 'PAGADA_CONFIRMADA', pagado: '1000.00' });
      expect(done.pagos.map((p: { confirmadoAt: string | null }) => !!p.confirmadoAt)).toEqual([
        false,
        false,
        true,
      ]);
    });

    it('not received, and then it did arrive', async () => {
      const id = await owed();
      await pay(id, '1000').expect(201);
      await as('juana', 'post', mine(id, '/no-recibido'))
        .send({ motivo: 'Todavía no' })
        .expect(200);
      const { body } = await as('juana', 'post', mine(id, '/confirmar')).expect(200);
      expect(body).toMatchObject({ estado: 'PAGADA_CONFIRMADA', pagado: '1000.00' });
    });

    it('two confirmations at once carry what is left only once', async () => {
      const id = await owed();
      await pay(id, '900').expect(201);
      const answers = await Promise.all(
        [1, 2].map(() => as('juana', 'post', mine(id, '/confirmar'))),
      );
      expect(answers.map((a) => a.status)).toEqual([200, 200]);
      const next = await prisma.settlement.findFirstOrThrow({ where: { businessId: bar, ...now } });
      expect(next.total.toFixed(2)).toBe('100.00');
    });

    it('a fee «a convenir» waits for its amount before it is paid', async () => {
      const id = await owed({ honorarioTipo: 'A_CONVENIR' });
      const { body } = await as('owner', 'get', `/liquidaciones/${id}`).expect(200);
      expect(body).toMatchObject({ estado: 'A_PAGAR', faltaMonto: true, total: '0.00' });
      const early = await pay(id, '10').expect(409);
      expect(early.body.code).toBe('FALTA_MONTO');
      const price = (monto: string) =>
        as('owner', 'post', `/liquidaciones/${id}/lineas/${body.lineas[0].id}/monto`).send({
          monto,
        });
      const { body: priced } = await price('1500').expect(200);
      expect(priced).toMatchObject({ estado: 'A_PAGAR', faltaMonto: false, total: '1500.00' });
      const again = await price('1').expect(409);
      expect(again.body.code).toBe('MONTO_YA_CARGADO');
    });

    it('CU-STL-05: an adjustment goes to the month that is open, and can be annulled there', async () => {
      const id = await owed();
      const adjust = (monto: string, motivo = 'Le di mercadería a cuenta') =>
        as('owner', 'post', `/liquidaciones/${id}/ajustes`).send({ monto, motivo });
      await adjust('-50', 'Corto').expect(400);
      await adjust('0').expect(400);
      const { body } = await adjust('-50').expect(201);
      expect(body).toMatchObject({ ...now, estado: 'ABIERTA', total: '-50.00' });
      const notYet = await pay(body.id, '10').expect(409);
      expect(notYet.body.code).toBe('LIQUIDACION_ABIERTA');
      const line = body.lineas[0].id;
      const annul = () => as('owner', 'post', `/liquidaciones/${body.id}/lineas/${line}/anular`);
      await annul().expect(200);
      const { body: after } = await annul().expect(200);
      expect(after.total).toBe('0.00');
      expect(after.lineas).toMatchObject([{ tipo: 'AJUSTE', anulada: true }]);
      const { body: old } = await as('owner', 'get', `/liquidaciones/${id}`).expect(200);
      expect(old.total).toBe('1000.00');
    });

    it('D-STL-07 A: sales go by day, with nothing of who bought', async () => {
      const last = firstDay(before);
      await agreement({ honorarioTipo: 'POR_VENTA', honorarioPorcentaje: '10' }, last, inBefore);
      await sale('100.00', noon(inBefore));
      await sale('250.00', noon(inBefore));
      await builder.tick();
      const { id } = await prisma.settlement.findFirstOrThrow({ where: { businessId: bar } });
      const { body } = await as('juana', 'get', mine(id)).expect(200);
      expect(body.lineas).toEqual([
        {
          id: null,
          tipo: 'PORCENTAJE',
          fecha: inBefore,
          acuerdoId: expect.any(String),
          campana: 'Cerveza de verano',
          monto: '35.00',
          cantidad: 2,
          motivo: null,
          anulada: false,
        },
      ]);
    });

    it('who may see and who may act', async () => {
      const id = await owed();
      await as('manager', 'get', `/liquidaciones/${id}`).expect(200);
      await as('manager', 'post', `/liquidaciones/${id}/pagos`)
        .send({ fecha: today, monto: '1000' })
        .expect(403);
      await as('seller', 'get', '/liquidaciones').expect(403);
      await as('rival', 'get', `/liquidaciones/${id}`).expect(404);
      await as('rival', 'post', `/liquidaciones/${id}/pagos`)
        .send({ fecha: today, monto: '1000' })
        .expect(404);
      await pay(id, '1000').expect(201);
      await as('pedro', 'get', mine(id)).expect(404);
      await as('pedro', 'post', mine(id, '/confirmar')).expect(404);
      await as('pedro', 'post', mine(id, '/no-recibido')).send({ motivo: 'No es mío' }).expect(404);
      await as('juana', 'post', `/creador/cobros/${cafe}/${id}/confirmar`).expect(404);
      await as('owner', 'get', mine(id)).expect(401);
      const still = await prisma.settlement.findFirstOrThrow({ where: { id } });
      expect(still.estado).toBe('PAGADA_INFORMADA');
    });

    it('BR-STL-009: no bank data and no payment to come', async () => {
      const id = await owed();
      const bank = await pay(id, '1000', { referencia: 'CBU 0170 0992 2000 0067 7973 70' }).expect(
        400,
      );
      expect(bank.body.code).toBe('DATOS_BANCARIOS');
      const soon = await pay(id, '1000', { fecha: firstDay(nextMonth(now)) }).expect(400);
      expect(soon.body.code).toBe('FECHA_FUTURA');
      await pay(id, '0').expect(400);
      await pay(id, '-5').expect(400);
      expect(await prisma.settlementPayment.count({ where: { businessId: bar } })).toBe(0);
    });
  });
});
