import type { ChildProcess } from 'node:child_process';
import { JwtService } from '@nestjs/jwt';
import request from 'supertest';
import { AttributionPersonReader } from '../../src/attribution/attribution-person.reader';
import { ensureRoleTemplates } from '../../src/authorization/business-roles';
import { AgreementsService } from '../../src/collaborations/agreements.service';
import { addDays, toDate } from '../../src/collaborations/collaboration-rules';
import { CollaborationNoticeService } from '../../src/collaborations/collaboration-notice.service';
import { CollaborationReader } from '../../src/collaborations/collaboration.reader';
import { CollaborationsUpkeepService } from '../../src/collaborations/collaborations-upkeep.service';
import { argentinaToday } from '../../src/payments/payments-query.service';
import { CompanyScopedPrismaService } from '../../src/prisma/company-scoped-prisma.service';
import { PrismaService } from '../../src/prisma/prisma.service';
import { TenantPrismaService } from '../../src/prisma/tenant-prisma.service';
import { CollaborationsProcessService } from '../../src/process-intelligence/collaborations-process.service';
import { collaborationsReport } from '../../src/process-intelligence/process-report';
import { spawnApi } from './helpers/api-server.fixture';
import { signStaffToken } from './helpers/staff-token.fixture';
import { deleteMessagingOf, deleteStoreCompanies, waitPort } from './helpers/store-catalog.fixture';

/**
 * SSD-COL-001, stage B — a campaign from the proposal to the last approval, by its two sides: turns
 * and versions, days that never overlap, what each role may do, and what nobody else may see. Real
 * API and DB; the calendar's pass runs here as the API runs it.
 */
describe('SSD-COL-001 — campañas, acuerdos y entregables', () => {
  const PORT = '3571';
  const BASE = `http://127.0.0.1:${PORT}`;
  const today = argentinaToday();
  const day = (n: number) => addDays(today, n);
  let prisma: PrismaService;
  let app: TenantPrismaService;
  let upkeep: CollaborationsUpkeepService;
  let notices: CollaborationNoticeService;
  /** What would have gone out: who by mail, and whose browsers. */
  const mails: string[] = [];
  const pushes: { to: string[]; title: string; url: string }[] = [];
  let server: ChildProcess;
  let suffix: string;
  let bar: string;
  let cafe: string;
  const auth: Record<string, string> = {};
  const staffIds: string[] = [];
  const userIds: Record<string, string> = {};

  const as = (who: string, method: 'get' | 'post' | 'patch', path: string) =>
    request(BASE)[method](`/red${path}`).set('Authorization', auth[who]);
  const aliasOf = (who: string) => `${who}_${suffix}`;

  async function staff(
    key: string,
    businessId: string,
    role: 'OWNER' | 'VENDEDOR',
    codigo?: string,
  ) {
    const email = `cola-${key}-${suffix}@example.test`;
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
    staffIds.push(usuario.id);
    auth[key] =
      `Bearer ${signStaffToken({ sub: usuario.id, email, nombre: key, businessId, permisos: [] })}`;
  }

  async function creator(key: string, aceptaPropuestas = true) {
    const { id: userId } = await prisma.user.create({
      data: { email: `cola-${key}-${suffix}@example.test`, nombre: key },
    });
    const { id: compradorId } = await prisma.comprador.create({
      data: {
        userId,
        email: `cola-c-${key}-${suffix}@example.test`,
        nombre: key,
        emailVerificadoAt: new Date(),
      },
    });
    await prisma.networkProfile.create({
      data: { userId, alias: aliasOf(key), nombreVisible: key, visibilidad: 'PUBLICO' },
    });
    await prisma.userCapability.create({ data: { userId, tipo: 'CREADOR' } });
    await prisma.creatorProfile.create({
      data: { userId, titular: key, estado: 'PUBLICADO', aceptaPropuestas },
    });
    const token = await new JwtService({ secret: process.env.JWT_SECRET }).signAsync({
      sub: compradorId,
      typ: 'comprador',
    });
    userIds[key] = userId;
    auth[key] = `Bearer ${token}`;
  }

  const campaign = async (desde = 0, hasta = 20, who = 'owner') => {
    const { body } = await as(who, 'post', '/campanas')
      .send({
        nombre: 'Cerveza de verano',
        objetivo: 'Interno',
        desde: day(desde),
        hasta: day(hasta),
      })
      .expect(201);
    expect(body.estado).toBe('BORRADOR');
    await as(who, 'post', `/campanas/${body.id}/abrir`).expect(200);
    return body.id as string;
  };
  const terms = (desde: number, hasta: number, over: object = {}) => ({
    desde: day(desde),
    hasta: day(hasta),
    honorarioTipo: 'FIJO',
    honorarioMonto: '15000.00',
    ...over,
  });
  const offer = (who: string, desde: number, hasta: number, deadlines = [hasta]) => ({
    creadorAlias: `@${aliasOf(who)}`,
    terminos: terms(desde, hasta),
    entregables: deadlines.map((d) => ({
      tipo: 'POST',
      descripcion: 'Una foto en el local',
      fechaLimite: day(d),
    })),
  });
  const propose = (id: string, body: object) =>
    as('owner', 'post', `/campanas/${id}/acuerdos`).send(body);
  const agreed = async (id: string, who: string, desde: number, hasta: number, due?: number[]) => {
    const { body } = await propose(id, offer(who, desde, hasta, due)).expect(201);
    const res = await as(who, 'post', `/creador/colaboraciones/${body.id}/aceptar`)
      .send({ expectedVersion: 1 })
      .expect(200);
    return res.body as { id: string; estado: string; entregables: { id: string }[] };
  };
  /** Nothing of the earlier tests takes the days of the next. */
  const clear = async () => {
    const scope = { where: { businessId: { in: [bar, cafe] } } };
    // SSD-STL-001: the API's own pass may have written what these agreements owe.
    await prisma.settlementLine.deleteMany(scope);
    await prisma.settlement.deleteMany(scope);
    await prisma.attributionRecord.deleteMany(scope);
    await prisma.venta.deleteMany(scope);
    await prisma.deliverable.deleteMany(scope);
    await prisma.agreementTerms.deleteMany(scope);
    await prisma.campaignAgreement.deleteMany(scope);
    await prisma.campaign.deleteMany(scope);
    await prisma.attributionCode.deleteMany(scope);
  };

  beforeAll(async () => {
    prisma = new PrismaService();
    app = new TenantPrismaService();
    await Promise.all([prisma.$connect(), app.$connect()]);
    const scoped = new CompanyScopedPrismaService(app);
    const reader = new CollaborationReader(prisma);
    const people = new AttributionPersonReader(prisma);
    const none = undefined as never;
    type Push = { title: string; url: string };
    const pushed = (to: string[], { title, url }: Push) =>
      Promise.resolve(pushes.push({ to, title, url }));
    notices = new CollaborationNoticeService(
      scoped,
      people,
      reader,
      { send: (to: string) => Promise.resolve(mails.push(to) > 0) } as never,
      {
        pushToBuyer: (id: string, notice: Push) => pushed([id], notice),
        pushToTeam: (_: string, ids: string[], notice: Push) => pushed(ids, notice),
      } as never,
    );
    upkeep = new CollaborationsUpkeepService(
      scoped,
      reader,
      new AgreementsService(scoped, none, none, people, reader, none, notices),
      notices,
    );
    suffix = Date.now().toString(36);
    const business = async (tag: string) => {
      const { id } = await prisma.empresa.create({
        data: { nombre: `COLA ${tag} ${suffix}`, slug: `cola-${tag}-${suffix}`, configuracion: {} },
      });
      await prisma.$transaction((tx) => ensureRoleTemplates(tx, id));
      return id;
    };
    bar = await business('bar');
    cafe = await business('cafe');
    await staff('owner', bar, 'OWNER');
    await staff('seller', bar, 'VENDEDOR');
    await staff('manager', bar, 'VENDEDOR', 'ENCARGADO_LOCAL');
    await staff('rival', cafe, 'OWNER');
    await creator('juana');
    await creator('pedro');
    await creator('busy', false);
    server = spawnApi({ PORT });
    await waitPort(Number(PORT));
  }, 120000);

  afterEach(async () => {
    mails.length = 0;
    pushes.length = 0;
    await clear();
  });

  afterAll(async () => {
    if (server && !server.killed) server.kill();
    const companies = [bar, cafe];
    const scope = { where: { businessId: { in: companies } } };
    await deleteMessagingOf(prisma, companies);
    await prisma.auditLog.deleteMany(scope);
    await prisma.membership.deleteMany(scope);
    await prisma.user.deleteMany({ where: { usuarioId: { in: staffIds } } });
    await prisma.usuario.deleteMany({ where: { id: { in: staffIds } } });
    await prisma.rolNegocioPermiso.deleteMany(scope);
    await prisma.rolNegocio.deleteMany(scope);
    const people = { in: Object.values(userIds) };
    await prisma.creatorProfile.deleteMany({ where: { userId: people } });
    await prisma.userCapability.deleteMany({ where: { userId: people } });
    await prisma.networkProfile.deleteMany({ where: { userId: people } });
    await prisma.comprador.deleteMany({ where: { userId: people } });
    await prisma.user.deleteMany({ where: { id: people } });
    await deleteStoreCompanies(prisma, companies);
    await Promise.all([prisma.$disconnect(), app.$disconnect()]);
  });

  it('a whole campaign: proposed, countered, agreed, delivered and fulfilled', async () => {
    const id = await campaign();
    const { body: proposed } = await propose(id, offer('juana', 0, 20, [5, 10])).expect(201);
    expect(proposed).toMatchObject({ estado: 'PROPUESTO', version: 1, turno: 'CREADOR' });
    const mine = `/creador/colaboraciones/${proposed.id}`;
    const theirs = `/acuerdos/${proposed.id}`;

    const { body: countered } = await as('juana', 'post', `${mine}/contrapropuesta`)
      .send({ expectedVersion: 1, terminos: terms(0, 15, { honorarioMonto: '20000' }) })
      .expect(200);
    expect(countered).toMatchObject({ version: 2, turno: 'COMERCIO' });
    expect(countered.versiones.map((v: { autor: string }) => v.autor)).toEqual([
      'CREADOR',
      'COMERCIO',
    ]);
    // Who made the last version cannot accept it, and the old one is gone.
    const own = await as('juana', 'post', `${mine}/aceptar`)
      .send({ expectedVersion: 2 })
      .expect(409);
    expect(own.body.code).toBe('NO_ES_TU_TURNO');
    const old = await as('owner', 'post', `${theirs}/aceptar`)
      .send({ expectedVersion: 1 })
      .expect(409);
    expect(old.body.code).toBe('PROPUESTA_CAMBIO');

    const { body: accepted } = await as('owner', 'post', `${theirs}/aceptar`)
      .send({ expectedVersion: 2 })
      .expect(200);
    expect(accepted).toMatchObject({
      estado: 'EN_CURSO',
      terminos: { honorarioMonto: '20000.00' },
    });
    const code = await prisma.attributionCode.findFirstOrThrow({ where: { businessId: bar } });
    expect(code).toMatchObject({ estado: 'ACTIVO', creadorUserId: userIds.juana });

    const [first, second] = accepted.entregables;
    const send = (d: string, evidenciaUrl = 'https://www.instagram.com/p/abc') =>
      as('juana', 'post', `/creador/entregables/${d}/enviar`).send({ evidenciaUrl });
    await send(first.id, 'instagram.com/p/abc').expect(400);
    const early = await as('owner', 'post', `/entregables/${first.id}/aprobar`).expect(409);
    expect(early.body.code).toBe('ESTADO_INVALIDO');
    const sent = await send(first.id).expect(200);
    expect(sent.body.entregables[0]).toMatchObject({ estado: 'ENVIADO', tarde: false });
    await as('owner', 'post', `/entregables/${first.id}/pedir-cambios`).send({}).expect(400);
    await as('owner', 'post', `/entregables/${first.id}/pedir-cambios`)
      .send({ comentario: 'Que se vea la marca' })
      .expect(200);
    await send(first.id).expect(200);
    await send(second.id).expect(200);
    // The last two at once: one of them has to see that nothing is left.
    const both = await Promise.all(
      [first, second].map((d) => as('owner', 'post', `/entregables/${d.id}/aprobar`)),
    );
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    const { body: done } = await as('owner', 'get', theirs).expect(200);
    expect(done).toMatchObject({ estado: 'CUMPLIDO', alias: aliasOf('juana') });
    await as('juana', 'post', `${mine}/cancelar`).send({ motivoCodigo: 'DESACUERDO' }).expect(409);

    const trail = await prisma.auditLog.findMany({
      where: { businessId: bar, entidadId: proposed.id },
      orderBy: { createdAt: 'asc' },
    });
    expect(trail.map((t) => t.accion)).toEqual([
      'ACUERDO_PROPUESTO',
      'ACUERDO_CONTRAPROPUESTO',
      'ACUERDO_ACEPTADO',
      'ACUERDO_CUMPLIDO',
    ]);
    await as('owner', 'post', `/campanas/${id}/cerrar`).expect(200);

    // §28: the process log tells the same story, inside the business and with nobody named.
    const process = new CollaborationsProcessService(new CompanyScopedPrismaService(app));
    const { report, log } = await collaborationsReport(process, bar);
    expect(log.map((e) => e.activity)).toEqual([
      'AgreementProposed',
      'AgreementCounterProposed',
      'AgreementAccepted',
      'AgreementStarted',
      'DeliverableSubmitted',
      'DeliverableChangesRequested',
      'DeliverableSubmitted',
      'DeliverableSubmitted',
      'DeliverableApproved',
      'DeliverableApproved',
      'AgreementFulfilled',
    ]);
    expect(log[2]).toMatchObject({ caseId: proposed.id, campaignId: id, actor: 'COMERCIO' });
    expect(report.colaboraciones).toMatchObject({
      acuerdos: 1,
      contrapropuestas: 1,
      aceptados: 1,
      entregasATiempo: 2,
      entregasTarde: 0,
      conformidad: { aceptadosSinTurno: 0, aprobadosSinEnvio: 0 },
    });
    const text = JSON.stringify([report, log]);
    for (const secret of [userIds.juana, staffIds[0], aliasOf('juana'), 'Que se vea']) {
      expect(text).not.toContain(secret);
    }
    expect((await collaborationsReport(process, cafe)).log).toEqual([]);
  });

  it('counts the sales of the agreement’s days, less what was taken back', async () => {
    const id = await campaign(-10, 10);
    const { id: agreement } = await agreed(id, 'juana', -5, 5);
    const code = await prisma.attributionCode.findFirstOrThrow({ where: { businessId: bar } });
    const sale = async (key: string, at: number, monto: string, over: object = {}) => {
      const { id: ventaId } = await prisma.venta.create({
        data: { businessId: bar, usuarioId: staffIds[0], canal: 'presencial', total: monto },
      });
      await prisma.attributionRecord.create({
        data: {
          businessId: bar,
          ventaId,
          codeId: code.id,
          creadorUserId: userIds.juana,
          montoAtribuido: monto,
          eventId: `${key}-${suffix}`,
          createdAt: new Date(toDate(day(at)).getTime() + 15 * 3_600_000),
          ...over,
        },
      });
    };
    await sale('a', 0, '100.00');
    await sale('b', -5, '50.00', { estado: 'REVERTIDA' });
    await sale('c', -6, '999.00');
    await sale('d', 6, '999.00');
    const { body } = await as('owner', 'get', `/campanas/${id}`).expect(200);
    const expected = {
      ventas: 1,
      montoAtribuido: '150.00',
      reversiones: '50.00',
      neto: '100.00',
      medicion: 'ACTIVA',
    };
    expect(body.metricas).toEqual(expected);
    // §28: from its first day until today, six days of it.
    const process = new CollaborationsProcessService(new CompanyScopedPrismaService(app));
    expect((await process.analysis(bar)).netoPorCampana).toEqual([
      { campaignId: id, neto: '100.00', dias: 6, netoPorDia: '16.67' },
    ]);
    const { body: own } = await as('juana', 'get', `/creador/colaboraciones/${agreement}`).expect(
      200,
    );
    expect(own.metricas).toEqual(expected);
    const { body: list } = await as('owner', 'get', '/campanas?q=cerveza').expect(200);
    expect(list).toMatchObject({
      total: 1,
      resumen: {
        activas: 1,
        enCurso: 1,
        porRevisar: 0,
        porResponder: 0,
        ventasDelMes: 1,
        netoDelMes: '100.00',
      },
      campanas: [{ acuerdos: 1, ventas: 1, neto: '100.00' }],
    });
  });

  it('two agreements with a creator never share a day', async () => {
    const one = await campaign();
    const two = await campaign();
    await propose(one, offer('juana', 0, 10)).expect(201);
    const again = await propose(one, offer('juana', 11, 20)).expect(409);
    expect(again.body.code).toBe('ACUERDO_REPETIDO');
    const over = await propose(two, offer('juana', 10, 20)).expect(409);
    expect(over.body.code).toBe('FECHAS_SUPERPUESTAS');
    await propose(two, offer('juana', 11, 20)).expect(201);
    await propose(two, offer('pedro', 0, 20)).expect(201);
  });

  it('of two proposals at once for the same days, one stands', async () => {
    const ids = [await campaign(), await campaign()];
    const answers = await Promise.all(ids.map((id) => propose(id, offer('juana', 0, 10))));
    expect(answers.map((r) => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
    expect(await prisma.campaignAgreement.count({ where: { businessId: bar } })).toBe(1);
  });

  it('what is not theirs does not exist, and the creator never sees the inside of the campaign', async () => {
    const id = await campaign();
    const { id: agreement, entregables } = await agreed(id, 'juana', 0, 20);
    await as('rival', 'get', `/campanas/${id}`).expect(404);
    await as('rival', 'get', `/acuerdos/${agreement}`).expect(404);
    await as('rival', 'post', `/entregables/${entregables[0].id}/aprobar`).expect(404);
    await as('pedro', 'get', `/creador/colaboraciones/${agreement}`).expect(404);
    await as('pedro', 'post', `/creador/colaboraciones/${agreement}/rechazar`).send({}).expect(404);
    await as('pedro', 'post', `/creador/entregables/${entregables[0].id}/enviar`)
      .send({ evidenciaUrl: 'https://www.instagram.com/p/abc' })
      .expect(404);
    expect((await as('pedro', 'get', '/creador/colaboraciones').expect(200)).body).toEqual([]);
    const { body } = await as('juana', 'get', '/creador/colaboraciones').expect(200);
    expect(body).toHaveLength(1);
    expect(body[0]).toMatchObject({
      comercio: { nombre: `COLA bar ${suffix}` },
      campana: { nombre: 'Cerveza de verano' },
    });
    expect(JSON.stringify(body)).not.toMatch(/Interno|businessId|creadorUserId|codeId/);
    await request(BASE).get('/red/creador/colaboraciones').expect(401);
  });

  it('D-COL-04: the Encargado sees and approves, and commits to nothing; a seller sees nothing', async () => {
    const id = await campaign();
    const { id: agreement, entregables } = await agreed(id, 'juana', 0, 20);
    await as('juana', 'post', `/creador/entregables/${entregables[0].id}/enviar`)
      .send({ evidenciaUrl: 'https://www.instagram.com/p/abc' })
      .expect(200);
    await as('manager', 'get', `/campanas/${id}`).expect(200);
    await as('manager', 'post', `/campanas/${id}/acuerdos`)
      .send(offer('pedro', 0, 20))
      .expect(403);
    await as('manager', 'post', `/acuerdos/${agreement}/cancelar`)
      .send({ motivoCodigo: 'DESACUERDO' })
      .expect(403);
    await as('manager', 'post', `/entregables/${entregables[0].id}/aprobar`).expect(200);
    await as('seller', 'get', '/campanas').expect(403);
  });

  it('proposes only to who can take it, with terms that make sense', async () => {
    const id = await campaign();
    expect((await propose(id, offer('nadie', 0, 5)).expect(404)).body.code).toBe(
      'CREADOR_NO_ENCONTRADO',
    );
    expect((await propose(id, offer('busy', 0, 5)).expect(409)).body.code).toBe(
      'NO_ACEPTA_PROPUESTAS',
    );
    expect((await propose(id, offer('juana', 0, 21)).expect(400)).body.code).toBe(
      'FUERA_DE_CAMPANA',
    );
    await propose(id, { ...offer('juana', 0, 5), entregables: [] }).expect(400);
    await propose(id, { ...offer('juana', 0, 5), terminos: undefined }).expect(400);
    const draft = await as('owner', 'post', '/campanas')
      .send({ nombre: 'Borrador', desde: day(0), hasta: day(20) })
      .expect(201);
    expect((await propose(draft.body.id, offer('juana', 0, 5)).expect(409)).body.code).toBe(
      'CAMPANA_NO_ABIERTA',
    );
    await as('owner', 'post', '/campanas')
      .send({ nombre: 'Larga', desde: day(0), hasta: day(180) })
      .expect(400);
  });

  it('stops at 30 proposals an hour', async () => {
    const id = await campaign();
    await prisma.campaignAgreement.createMany({
      data: Array.from({ length: 30 }, () => ({
        businessId: bar,
        campaignId: id,
        creadorUserId: userIds.pedro,
        estado: 'RETIRADO',
      })),
    });
    await propose(id, offer('juana', 0, 5)).expect(429);
  });

  it('the calendar starts, expires and closes, and doing it twice changes nothing', async () => {
    const id = await campaign(0, 10);
    const waiting = await agreed(id, 'juana', 2, 10, [4]);
    expect(waiting.estado).toBe('ACEPTADO');
    const at = (n: number) => upkeep.tick(new Date(toDate(day(n)).getTime() + 15 * 3_600_000));
    const now = async () => {
      const { body } = await as('owner', 'get', `/acuerdos/${waiting.id}`).expect(200);
      return [body.estado, body.entregables[0].estado];
    };
    await at(1);
    expect(await now()).toEqual(['ACEPTADO', 'PENDIENTE']);
    await at(4);
    expect(await now()).toEqual(['EN_CURSO', 'PENDIENTE']);
    const { id: d } = waiting.entregables[0];
    await as('owner', 'post', `/acuerdos/${waiting.id}/incumplido`)
      .send({ motivoCodigo: 'FALTA_DE_RESPUESTA' })
      .expect(409);
    expect(mails).toEqual([]);
    await at(5);
    await at(5);
    expect(await now()).toEqual(['EN_CURSO', 'VENCIDO']);
    expect(await prisma.auditLog.count({ where: { entidadId: d } })).toBe(1);
    // Both were told, once: the creator and who may act in the business (not the seller).
    expect(mails).toEqual([
      `cola-c-juana-${suffix}@example.test`,
      `u-cola-owner-${suffix}@example.test`,
    ]);
    expect(pushes.map((p) => p.url)).toEqual([
      `/cuenta/red/colaboraciones/${waiting.id}`,
      `/panel/campanas/${id}?a=${waiting.id}`,
    ]);
    await as('owner', 'post', `/entregables/${d}/extender`)
      .send({ nuevaFecha: day(31) })
      .expect(400);
    await as('owner', 'post', `/entregables/${d}/extender`)
      .send({ nuevaFecha: day(12) })
      .expect(200);
    await at(13);
    expect(await now()).toEqual(['EN_CURSO', 'VENCIDO']);
    const twice = await as('owner', 'post', `/entregables/${d}/extender`)
      .send({ nuevaFecha: day(14) })
      .expect(409);
    expect(twice.body.code).toBe('YA_EXTENDIDO');
    // Its campaign ended with this still open; it closes by itself once the agreement ends.
    const estado = async () => (await prisma.campaign.findUniqueOrThrow({ where: { id } })).estado;
    expect(await estado()).toBe('POR_CERRAR');
    await as('owner', 'post', `/acuerdos/${waiting.id}/incumplido`)
      .send({ motivoCodigo: 'FALTA_DE_RESPUESTA' })
      .expect(200);
    expect(await estado()).toBe('CERRADA');
  });

  it('BR-COL-015: one chat per agreement, opened with the proposal, for its two sides only', async () => {
    const id = await campaign();
    const { body: a } = await propose(id, offer('juana', 0, 5)).expect(201);
    const open = async (who: string, path: string, status = 200) =>
      (await as(who, 'post', path).expect(status)).body.conversationId as string;
    const panel = `/acuerdos/${a.id}/chat`;
    const own = `/creador/colaboraciones/${a.id}/chat`;
    const link = await prisma.conversationAssociation.findFirstOrThrow({
      where: { entityType: 'CAMPAIGN_AGREEMENT', entityId: a.id },
    });
    const both = await Promise.all([open('owner', panel), open('juana', own)]);
    expect(both).toEqual([link.conversationId, link.conversationId]);
    const people = await prisma.conversationParticipant.findMany({
      where: { conversationId: link.conversationId },
    });
    expect(people).toHaveLength(2);
    expect(people.map((p) => p.externalUserId).filter(Boolean)).toEqual([userIds.juana]);
    await open('pedro', own, 404);
    await open('rival', panel, 404);
    await open('manager', panel, 403);

    // The creator writes, sees which campaign it is, and the business reads it.
    const { body: chats } = await as('juana', 'get', '/chats').expect(200);
    const { nombre } = await prisma.campaign.findUniqueOrThrow({ where: { id } });
    expect(chats.find((c: { id: string }) => c.id === link.conversationId).campana).toBe(nombre);
    await as('juana', 'post', `/chats/${link.conversationId}/mensajes`)
      .send({ clientMessageId: 'hola-1', content: 'Hola' })
      .expect(201);
    const seen = await request(BASE)
      .get(`/messaging/conversations/${link.conversationId}`)
      .set('Authorization', auth.owner)
      .expect(200);
    expect(seen.body.nombre).toBe(nombre);

    // An agreement whose chat was deleted, or that never had one, gets a new one: only one.
    await prisma.conversation.update({
      where: { id: link.conversationId },
      data: { deletedAt: new Date() },
    });
    const [again, same] = await Promise.all([open('juana', own), open('owner', panel)]);
    expect(again).toBe(same);
    expect(again).not.toBe(link.conversationId);
  });

  it('tells who may act on it, and nobody else', async () => {
    const id = await campaign();
    const { id: agreement } = await agreed(id, 'juana', 0, 20);
    const usersOf = async (...keys: string[]) => {
      const users = await prisma.user.findMany({
        where: { email: { in: keys.map((k) => `u-cola-${k}-${suffix}@example.test`) } },
      });
      return new Set(users.map((u) => u.id));
    };
    expect(await notices.tell(bar, agreement, 'ENVIADO', 'COMERCIO')).toBe(true);
    expect(new Set(pushes[0].to)).toEqual(await usersOf('owner', 'manager'));
    expect(pushes[0].title).toBe(`@${aliasOf('juana')} mandó una publicación`);
    expect(await notices.tell(bar, agreement, 'CANCELADO', 'COMERCIO')).toBe(true);
    expect(new Set(pushes[1].to)).toEqual(await usersOf('owner'));
    // An agreement of another business does not exist.
    expect(await notices.tell(cafe, agreement, 'CANCELADO', 'COMERCIO')).toBe(false);
    expect(mails).toHaveLength(2);
  });

  it('either party ends what was agreed, saying why; cancelling a campaign withdraws what waits', async () => {
    const id = await campaign();
    const { id: agreement } = await agreed(id, 'juana', 0, 20);
    const { body: pending } = await propose(id, offer('pedro', 0, 20)).expect(201);
    expect(
      (await as('owner', 'post', `/campanas/${id}/cancelar`).send({}).expect(409)).body.code,
    ).toBe('ACUERDOS_VIVOS');
    const cancel = (body: object) =>
      as('juana', 'post', `/creador/colaboraciones/${agreement}/cancelar`).send(body);
    await cancel({}).expect(400);
    await cancel({ motivoCodigo: 'OTRO' }).expect(400);
    const { body } = await cancel({ motivoCodigo: 'OTRO', motivoTexto: 'Me mudo' }).expect(200);
    expect(body).toMatchObject({ estado: 'CANCELADO', canceladoPor: 'CREADOR' });
    await as('owner', 'post', `/campanas/${id}/cancelar`).send({ motivo: 'Sin stock' }).expect(200);
    expect((await as('owner', 'get', `/acuerdos/${pending.id}`).expect(200)).body.estado).toBe(
      'RETIRADO',
    );
    await as('pedro', 'post', `/creador/colaboraciones/${pending.id}/aceptar`)
      .send({ expectedVersion: 1 })
      .expect(409);
  });

  it('a campaign keeps its agreements inside its dates when it is edited', async () => {
    const id = await campaign();
    await propose(id, offer('juana', 0, 10)).expect(201);
    const edit = (body: object) => as('owner', 'patch', `/campanas/${id}`).send(body);
    expect((await edit({ hasta: day(9) }).expect(409)).body.code).toBe('ACUERDOS_FUERA');
    expect((await edit({ nombre: null }).expect(400)).status).toBe(400);
    const { body } = await edit({ hasta: day(10), objetivo: '' }).expect(200);
    expect(body).toMatchObject({ nombre: 'Cerveza de verano', objetivo: null, hasta: day(10) });
  });
});
