import { HttpException, HttpStatus, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { ensureCode } from '../attribution/attribution-ensure-code';
import { AttributionPersonReader } from '../attribution/attribution-person.reader';
import { CreatorDirectoryReader } from '../network-profiles/creator-directory.reader';
import { normalizeAlias } from '../network-profiles/profile-rules';
import { argentinaToday } from '../payments/payments-query.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { PersonScopedPrismaService } from '../prisma/person-scoped-prisma.service';
import { ensureChat } from './agreement-chat';
import { AGREEMENT, type AgreementRow, agreementView, windowOf } from './agreement-view';
import { CampaignMetricsService } from './campaign-metrics.service';
import type { NoticeEvent } from './collaboration-notice';
import { CollaborationNoticeService } from './collaboration-notice.service';
import { type CampaignNames, CollaborationReader } from './collaboration.reader';
import {
  assertTerms,
  assertTurn,
  bad,
  badMove,
  conflict,
  LIVE,
  overlaps,
  type Party,
  PROPOSALS_PER_HOUR,
  type TermsGiven,
  toDate,
  toDay,
  type Window,
} from './collaboration-rules';
import {
  audit,
  lockAgreement,
  lockCampaign,
  serializable,
  settleCampaign,
  type Tx,
} from './collaboration-tx';
import type { EndDto, ProposeAgreementDto } from './collaborations.dto';

const HOUR_MS = 3_600_000;
const notFound = () =>
  new NotFoundException({ code: 'ACUERDO_NO_ENCONTRADO', message: 'Ese acuerdo no existe.' });

/** Who is acting: someone of the business, or the creator (no Usuario behind). */
export type Actor = { party: 'COMERCIO'; usuarioId: string } | { party: 'CREADOR' };
const otherThan = (party: Party): Party => (party === 'COMERCIO' ? 'CREADOR' : 'COMERCIO');
const usuarioOf = (by: Actor) => (by.party === 'COMERCIO' ? by.usuarioId : null);

const termsData = (t: TermsGiven, version: number, autor: Party) => ({
  version,
  autor,
  desde: toDate(t.desde),
  hasta: toDate(t.hasta),
  honorarioTipo: t.honorarioTipo,
  honorarioMonto: t.honorarioMonto ?? null,
  honorarioPorcentaje: t.honorarioPorcentaje ?? null,
  notas: t.notas || null,
});

/**
 * SSD-COL-001 §21.2 — the negotiation of an agreement and how it ends. Both parties use the same
 * moves; a creator's agreement is found first under their own lock (D-COL-11 A), and every change is
 * then written inside its business, with its audit entry (BR-COL-016). Nothing here charges or pays:
 * the fee is information (D-RED-02 A).
 */
@Injectable()
export class AgreementsService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly persons: PersonScopedPrismaService,
    private readonly directory: CreatorDirectoryReader,
    private readonly people: AttributionPersonReader,
    private readonly reader: CollaborationReader,
    private readonly metrics: CampaignMetricsService,
    private readonly notices: CollaborationNoticeService,
  ) {}

  /** Once the change is saved: tells the other party, without making anybody wait for the mail. */
  async thenTell<T extends { id: string }>(
    businessId: string,
    change: Promise<T>,
    event: NoticeEvent | ((saved: T) => NoticeEvent),
    to: Party,
  ): Promise<T> {
    const saved = await change;
    const what = typeof event === 'function' ? event(saved) : event;
    void this.notices.tell(businessId, saved.id, what, to);
    return saved;
  }

  /** UC-COL-02. A creator who is hidden, blocked the business or does not exist is the same 404. */
  async propose(
    businessId: string,
    usuarioId: string,
    campaignId: string,
    dto: ProposeAgreementDto,
  ) {
    const alias = normalizeAlias(dto.creadorAlias);
    const creator = await this.directory.visible(businessId, alias);
    if (!creator) {
      throw new NotFoundException({
        code: 'CREADOR_NO_ENCONTRADO',
        message: 'No encontramos un creador con ese alias.',
      });
    }
    if (!creator.aceptaPropuestas) {
      throw conflict('NO_ACEPTA_PROPUESTAS', 'Este creador no está tomando propuestas por ahora.');
    }
    const creadorUserId = creator.userId;
    const member = await this.memberFor(businessId, usuarioId);
    const change = serializable(this.prismaFactory.forCompany(businessId), async (tx) => {
      await lockCampaign(tx, businessId, campaignId);
      const campaign = await this.openCampaign(tx, campaignId);
      const deadlines = dto.entregables.map((d) => d.fechaLimite);
      assertTerms(dto.terminos, campaign, deadlines);
      if (deadlines.some((d) => d < argentinaToday())) {
        throw bad('FECHA_PASADA', 'Hay publicaciones con una fecha límite que ya pasó.');
      }
      const lastHour = await tx.campaignAgreement.count({
        where: { createdAt: { gte: new Date(Date.now() - HOUR_MS) } },
      });
      if (lastHour >= PROPOSALS_PER_HOUR) {
        throw new HttpException(
          {
            code: 'DEMASIADAS_PROPUESTAS',
            message: 'Mandaste muchas propuestas en la última hora. Probá más tarde.',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      const repeated = await tx.campaignAgreement.count({
        where: { campaignId, creadorUserId, estado: { in: LIVE } },
      });
      if (repeated) {
        throw conflict('ACUERDO_REPETIDO', 'Ya hay un acuerdo con ese creador en esta campaña.');
      }
      await this.assertFree(tx, creadorUserId, dto.terminos);
      const { id } = await tx.campaignAgreement.create({
        data: { businessId, campaignId, creadorUserId },
        select: { id: true },
      });
      await tx.agreementTerms.create({
        data: { businessId, agreementId: id, ...termsData(dto.terminos, 1, 'COMERCIO') },
      });
      await tx.deliverable.createMany({
        data: dto.entregables.map((d, i) => ({
          businessId,
          agreementId: id,
          orden: i + 1,
          tipo: d.tipo,
          descripcion: d.descripcion,
          fechaLimite: toDate(d.fechaLimite),
        })),
      });
      const chat = { businessId, agreementId: id, creadorUserId, campana: campaign.nombre };
      await ensureChat(tx, chat, member);
      await audit(tx, businessId, usuarioId, ['CampaignAgreement', id], 'ACUERDO_PROPUESTO', {
        creador: alias,
        version: 1,
        entregables: dto.entregables.length,
      });
      return { ...agreementView(await this.load(tx, id)), alias };
    });
    return this.thenTell(businessId, change, 'PROPUESTA', 'CREADOR');
  }

  /** BR-COL-004/005: a new version, and now the other party answers. */
  counter(businessId: string, id: string, by: Actor, expectedVersion: number, terms: TermsGiven) {
    const change = this.act(businessId, id, async (tx, a) => {
      assertTurn(a, by.party, expectedVersion);
      const campaign = await this.openCampaign(tx, a.campaignId);
      assertTerms(
        terms,
        campaign,
        a.Deliverable.map((d) => toDay(d.fechaLimite)),
      );
      await this.assertFree(tx, a.creadorUserId, terms, id);
      const version = a.version + 1;
      await tx.agreementTerms.create({
        data: { businessId, agreementId: id, ...termsData(terms, version, by.party) },
      });
      await this.move(tx, a, { version, turno: otherThan(by.party) });
      await this.log(tx, a, by, 'ACUERDO_CONTRAPROPUESTO', { version, por: by.party });
    });
    return this.thenTell(businessId, change, 'CONTRAPROPUESTA', otherThan(by.party));
  }

  /** The terms agreed are the version they saw. The code that measures it is made sure of here. */
  async accept(businessId: string, id: string, by: Actor, expectedVersion: number) {
    const found = await this.prismaFactory.forCompany(businessId).campaignAgreement.findFirst({
      where: { id },
      select: { creadorUserId: true },
    });
    if (!found) throw notFound();
    const { creadorUserId } = found;
    const [active, aliases] = await Promise.all([
      this.people.isActiveCreator(creadorUserId),
      this.people.aliasesOf([creadorUserId]),
    ]);
    const alias = aliases.get(creadorUserId);
    const change = this.act(businessId, id, async (tx, a) => {
      assertTurn(a, by.party, expectedVersion);
      if (!active || !alias) {
        throw by.party === 'CREADOR'
          ? conflict('CAPACIDAD_INACTIVA', 'Activá «Hago contenido» en tu perfil para aceptar.')
          : conflict('CREADOR_NO_DISPONIBLE', 'El creador no está disponible por ahora.');
      }
      await this.openCampaign(tx, a.campaignId);
      const today = argentinaToday();
      const { desde, hasta } = agreementView(a).terminos;
      if (hasta < today) {
        throw conflict('ACUERDO_VENCIDO', 'Las fechas de este acuerdo ya pasaron.');
      }
      const { creadoPorUsuarioId } = await tx.campaign.findFirstOrThrow({
        where: { id: a.campaignId },
        select: { creadoPorUsuarioId: true },
      });
      const codeId = await ensureCode(
        tx,
        { businessId, creadorUserId, alias },
        { creadoPorUsuarioId, usuarioId: usuarioOf(by) },
      );
      // Its first day may already be here: there is nothing to wait for.
      const estado = desde <= today ? 'EN_CURSO' : 'ACEPTADO';
      await this.move(tx, a, { estado, codeId, aceptadoAt: new Date() });
      await this.log(tx, a, by, 'ACUERDO_ACEPTADO', { version: a.version, estado, por: by.party });
    });
    return this.thenTell(businessId, change, 'ACEPTADO', otherThan(by.party));
  }

  /** The creator says no, whoever's turn it is. */
  reject(businessId: string, id: string, motivo?: string) {
    return this.act(businessId, id, async (tx, a) => {
      if (a.estado !== 'PROPUESTO') throw badMove();
      await this.move(tx, a, { estado: 'RECHAZADO', motivoTexto: motivo || null });
      await this.log(tx, a, { party: 'CREADOR' }, 'ACUERDO_RECHAZADO', { estado: 'RECHAZADO' });
      await settleCampaign(tx, businessId, a.campaignId, false);
    });
  }

  /** The business takes its proposal back, whoever's turn it is. */
  withdraw(businessId: string, id: string, usuarioId: string) {
    return this.act(businessId, id, async (tx, a) => {
      if (a.estado !== 'PROPUESTO') throw badMove();
      await this.move(tx, a, { estado: 'RETIRADO' });
      await this.log(tx, a, { party: 'COMERCIO', usuarioId }, 'ACUERDO_RETIRADO', {
        estado: 'RETIRADO',
      });
      await settleCampaign(tx, businessId, a.campaignId, false);
    });
  }

  /** BR-COL-011: either party, saying why. */
  cancel(businessId: string, id: string, by: Actor, why: EndDto) {
    const change = this.act(businessId, id, async (tx, a) => {
      if (a.estado !== 'ACEPTADO' && a.estado !== 'EN_CURSO') throw badMove();
      await this.end(tx, a, by, 'CANCELADO', why);
    });
    return this.thenTell(businessId, change, 'CANCELADO', otherThan(by.party));
  }

  /** BR-COL-009: only with something that was not delivered in time. */
  breach(businessId: string, id: string, usuarioId: string, why: EndDto) {
    const change = this.act(businessId, id, async (tx, a) => {
      if (a.estado !== 'EN_CURSO') throw badMove();
      if (!a.Deliverable.some((d) => d.estado === 'VENCIDO')) {
        throw conflict('NADA_VENCIDO', 'Este acuerdo no tiene publicaciones vencidas.');
      }
      await this.end(tx, a, { party: 'COMERCIO', usuarioId }, 'INCUMPLIDO', why);
    });
    return this.thenTell(businessId, change, 'INCUMPLIDO', 'CREADOR');
  }

  private async end(
    tx: Tx,
    a: AgreementRow,
    by: Actor,
    estado: 'CANCELADO' | 'INCUMPLIDO',
    why: EndDto,
  ) {
    await this.move(tx, a, {
      estado,
      motivoCodigo: why.motivoCodigo,
      motivoTexto: why.motivoTexto || null,
      ...(estado === 'CANCELADO' ? { canceladoPor: by.party } : {}),
    });
    await this.log(tx, a, by, estado === 'CANCELADO' ? 'ACUERDO_CANCELADO' : 'ACUERDO_INCUMPLIDO', {
      estado,
      motivoCodigo: why.motivoCodigo,
      por: by.party,
    });
    await settleCampaign(tx, a.businessId, a.campaignId, false);
  }

  /**
   * «Abrir chat», from either side. An agreement from before the chat existed gets its own here; if
   * the creator is the one who opens it, whoever made the campaign is there to answer.
   */
  async chat(businessId: string, id: string, by: Actor) {
    const db = this.prismaFactory.forCompany(businessId);
    const a = await db.campaignAgreement.findFirst({
      where: { id },
      select: {
        creadorUserId: true,
        Campaign: { select: { nombre: true, creadoPorUsuarioId: true } },
      },
    });
    if (!a) throw notFound();
    const { creadorUserId, Campaign } = a;
    const member = await this.memberFor(
      businessId,
      usuarioOf(by) ?? Campaign.creadoPorUsuarioId,
      by.party === 'CREADOR',
    );
    const chat = { businessId, agreementId: id, creadorUserId, campana: Campaign.nombre };
    return { conversationId: await serializable(db, (tx) => ensureChat(tx, chat, member)) };
  }

  /** The person behind a Usuario who may run campaigns; if they left, somebody else who may. */
  private async memberFor(businessId: string, usuarioId: string, orAnyone = false) {
    const team = await this.reader.teamWith(businessId, 'CAMPAIGNS_MANAGE');
    const own = team.find((m) => m.usuarioId === usuarioId) ?? (orAnyone ? team[0] : undefined);
    return own?.userId ?? null;
  }

  /** COL-V05. */
  async detail(businessId: string, id: string) {
    const db = this.prismaFactory.forCompany(businessId);
    const row = await db.campaignAgreement.findFirst({ where: { id }, select: AGREEMENT });
    if (!row) throw notFound();
    const [sales, aliases] = await Promise.all([
      this.metrics.of(businessId, [row]),
      this.people.aliasesOf([row.creadorUserId]),
    ]);
    return {
      ...agreementView(row),
      campanaId: row.campaignId,
      alias: aliases.get(row.creadorUserId) ?? null,
      metricas: sales.total([row]),
    };
  }

  /** COL-V07: a creator's agreements in every business, what waits for them first. */
  async mine(creadorUserId: string) {
    const rows = await this.persons.forPerson(creadorUserId).campaignAgreement.findMany({
      where: { creadorUserId },
      select: AGREEMENT,
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    const names = await this.reader.campaignsOf(
      creadorUserId,
      rows.map((r) => r.id),
    );
    const waiting = (r: AgreementRow) => Number(r.estado === 'PROPUESTO' && r.turno === 'CREADOR');
    return rows.sort((a, b) => waiting(b) - waiting(a)).map((r) => creatorView(r, names.get(r.id)));
  }

  /** COL-V08, with what they sold in it (BR-COL-014). */
  async mineOne(creadorUserId: string, id: string) {
    const row = await this.persons.forPerson(creadorUserId).campaignAgreement.findFirst({
      where: { id, creadorUserId },
      select: AGREEMENT,
    });
    if (!row) throw notFound();
    const [names, sales] = await Promise.all([
      this.reader.campaignsOf(creadorUserId, [id]),
      this.metrics.of(row.businessId, [row]),
    ]);
    return { ...creatorView(row, names.get(id)), metricas: sales.total([row]) };
  }

  /** R-RED-008: the business of an agreement, only if it is this creator's; otherwise a 404. */
  async businessOf(creadorUserId: string, id: string) {
    const row = await this.persons.forPerson(creadorUserId).campaignAgreement.findFirst({
      where: { id, creadorUserId },
      select: { businessId: true },
    });
    if (!row) throw notFound();
    return row.businessId;
  }

  /** One change of an agreement, with its campaign and itself locked; answers how it was left. */
  act(businessId: string, id: string, change: (tx: Tx, a: AgreementRow) => Promise<void>) {
    return serializable(this.prismaFactory.forCompany(businessId), async (tx) => {
      const found = await tx.campaignAgreement.findFirst({
        where: { id },
        select: { campaignId: true },
      });
      if (!found) throw notFound();
      await lockCampaign(tx, businessId, found.campaignId);
      await lockAgreement(tx, businessId, id);
      await change(tx, await this.load(tx, id));
      return agreementView(await this.load(tx, id));
    });
  }

  private readonly load = (tx: Tx, id: string): Promise<AgreementRow> =>
    tx.campaignAgreement.findFirstOrThrow({ where: { id }, select: AGREEMENT });

  /** Still conditional on what was read (§30), though the row is locked. */
  async move(tx: Tx, a: AgreementRow, data: Prisma.CampaignAgreementUncheckedUpdateManyInput) {
    const { count } = await tx.campaignAgreement.updateMany({
      where: { id: a.id, estado: a.estado, version: a.version },
      data,
    });
    if (count !== 1) throw badMove();
  }

  private log(
    tx: Tx,
    a: AgreementRow,
    by: Actor,
    accion: Parameters<typeof audit>[4],
    despues: object,
  ) {
    return audit(tx, a.businessId, usuarioOf(by), ['CampaignAgreement', a.id], accion, despues);
  }

  private async openCampaign(tx: Tx, id: string): Promise<Window & { nombre: string }> {
    const campaign = await tx.campaign.findFirst({
      where: { id },
      select: { nombre: true, estado: true, desde: true, hasta: true },
    });
    if (!campaign) {
      throw new NotFoundException({
        code: 'CAMPANA_NO_ENCONTRADA',
        message: 'Esa campaña no existe.',
      });
    }
    if (campaign.estado !== 'ABIERTA') {
      throw conflict('CAMPANA_NO_ABIERTA', 'La campaña no está abierta.');
    }
    const { nombre, desde, hasta } = campaign;
    return { nombre, desde: toDay(desde), hasta: toDay(hasta) };
  }

  /** BR-COL-003: no day of this creator is already taken by another agreement of the business. */
  private async assertFree(tx: Tx, creadorUserId: string, wanted: Window, except?: string) {
    const others = await tx.campaignAgreement.findMany({
      where: {
        creadorUserId,
        estado: { notIn: ['RECHAZADO', 'RETIRADO'] },
        ...(except ? { id: { not: except } } : {}),
      },
      select: AGREEMENT,
    });
    for (const other of others) {
      const taken = windowOf(other);
      if (taken && overlaps(taken, wanted)) {
        const day = (d: string) => d.split('-').reverse().join('/');
        throw conflict(
          'FECHAS_SUPERPUESTAS',
          `Ya hay un acuerdo con ese creador del ${day(taken.desde)} al ${day(taken.hasta)}.`,
        );
      }
    }
  }
}

/** BR-COL-014: of the campaign, only its name, its dates and whose it is. */
function creatorView(a: AgreementRow, names: CampaignNames | undefined) {
  return {
    ...agreementView(a),
    comercio: names?.comercio ?? null,
    campana: names
      ? {
          nombre: names.campana.nombre,
          desde: toDay(names.campana.desde),
          hasta: toDay(names.campana.hasta),
        }
      : null,
  };
}
