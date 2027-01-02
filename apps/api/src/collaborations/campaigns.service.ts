import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AttributionPersonReader } from '../attribution/attribution-person.reader';
import { argentinaToday } from '../payments/payments-query.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { AGREEMENT, agreementView } from './agreement-view';
import { CampaignMetricsService } from './campaign-metrics.service';
import { assertWindow, conflict, inside, LIVE, toDate, toDay } from './collaboration-rules';
import { audit, lockCampaign, type Tx } from './collaboration-tx';
import type { CampaignDto, EditCampaignDto, ListCampaignsDto } from './collaborations.dto';

const PAGE_SIZE = 20;
const notFound = () =>
  new NotFoundException({ code: 'CAMPANA_NO_ENCONTRADA', message: 'Esa campaña no existe.' });
const badState = () =>
  conflict('ESTADO_INVALIDO', 'Esta campaña ya no admite esa acción. Actualizá la pantalla.');

const CAMPAIGN = {
  id: true,
  nombre: true,
  objetivo: true,
  desde: true,
  hasta: true,
  estado: true,
  createdAt: true,
} satisfies Prisma.CampaignSelect;
type Row = Prisma.CampaignGetPayload<{ select: typeof CAMPAIGN }>;
const view = (c: Row) => ({ ...c, desde: toDay(c.desde), hasta: toDay(c.hasta) });

/** SSD-COL-001 — the business's campaigns (COL-V01 to V03). */
@Injectable()
export class CampaignsService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly metrics: CampaignMetricsService,
    private readonly people: AttributionPersonReader,
  ) {}

  async list(businessId: string, dto: ListCampaignsDto) {
    const db = this.prismaFactory.forCompany(businessId);
    const page = dto.page ?? 1;
    const q = dto.q?.trim();
    const where: Prisma.CampaignWhereInput = {
      ...(dto.estado ? { estado: dto.estado } : {}),
      ...(q ? { nombre: { contains: q, mode: 'insensitive' } } : {}),
    };
    const hoy = argentinaToday();
    const month = { desde: `${hoy.slice(0, 7)}-01`, hasta: hoy };
    const [total, rows, activas, enCurso, porRevisar, porResponder, measuring] = await Promise.all([
      db.campaign.count({ where }),
      db.campaign.findMany({
        where,
        select: { ...CAMPAIGN, CampaignAgreement: { select: AGREEMENT } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
      }),
      db.campaign.count({ where: { estado: { in: ['ABIERTA', 'POR_CERRAR'] } } }),
      db.campaignAgreement.count({ where: { estado: 'EN_CURSO' } }),
      db.deliverable.count({
        where: { estado: 'ENVIADO', CampaignAgreement: { is: { estado: 'EN_CURSO' } } },
      }),
      db.campaignAgreement.count({ where: { estado: 'PROPUESTO', turno: 'COMERCIO' } }),
      db.campaignAgreement.findMany({
        where: {
          codeId: { not: null },
          Campaign: {
            is: { desde: { lte: toDate(month.hasta) }, hasta: { gte: toDate(month.desde) } },
          },
        },
        select: AGREEMENT,
      }),
    ]);
    const [sales, thisMonth] = await Promise.all([
      this.metrics.of(
        businessId,
        rows.flatMap((c) => c.CampaignAgreement),
      ),
      this.metrics.of(businessId, measuring, month),
    ]);
    const { ventas: ventasDelMes, neto: netoDelMes } = thisMonth.total(measuring);
    return {
      total,
      pagina: page,
      porPagina: PAGE_SIZE,
      resumen: { activas, enCurso, porRevisar, porResponder, ventasDelMes, netoDelMes },
      campanas: rows.map(({ CampaignAgreement, ...c }) => {
        const { ventas, neto, medicion } = sales.total(CampaignAgreement);
        return { ...view(c), acuerdos: CampaignAgreement.length, ventas, neto, medicion };
      }),
    };
  }

  async detail(businessId: string, id: string) {
    const row = await this.prismaFactory.forCompany(businessId).campaign.findFirst({
      where: { id },
      select: {
        ...CAMPAIGN,
        CampaignAgreement: { select: AGREEMENT, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] },
      },
    });
    if (!row) throw notFound();
    const { CampaignAgreement: agreements, ...campaign } = row;
    const [sales, aliases] = await Promise.all([
      this.metrics.of(businessId, agreements),
      this.people.aliasesOf(agreements.map((a) => a.creadorUserId)),
    ]);
    return {
      ...view(campaign),
      metricas: sales.total(agreements),
      acuerdos: agreements.map((a) => ({
        ...agreementView(a),
        alias: aliases.get(a.creadorUserId) ?? null,
        metricas: sales.total([a]),
      })),
    };
  }

  create(businessId: string, usuarioId: string, dto: CampaignDto) {
    assertWindow(dto);
    return this.prismaFactory.forCompany(businessId).$transaction(async (tx) => {
      const row = await tx.campaign.create({
        data: {
          businessId,
          nombre: dto.nombre,
          objetivo: dto.objetivo || null,
          desde: toDate(dto.desde),
          hasta: toDate(dto.hasta),
          creadoPorUsuarioId: usuarioId,
        },
        select: CAMPAIGN,
      });
      await audit(tx, businessId, usuarioId, ['Campaign', row.id], 'CAMPANA_CREADA', {
        nombre: row.nombre,
        desde: dto.desde,
        hasta: dto.hasta,
      });
      return view(row);
    });
  }

  /** Only before it ends, and never leaving an agreement alive out of its dates. */
  edit(businessId: string, usuarioId: string, id: string, dto: EditCampaignDto) {
    return this.change(businessId, id, ['BORRADOR', 'ABIERTA'], async (tx, before) => {
      const window = {
        desde: dto.desde ?? toDay(before.desde),
        hasta: dto.hasta ?? toDay(before.hasta),
      };
      assertWindow(window);
      const alive = await tx.campaignAgreement.findMany({
        where: { campaignId: id, estado: { in: LIVE } },
        select: AGREEMENT,
      });
      if (alive.some((a) => !inside(agreementView(a).terminos, window))) {
        throw conflict('ACUERDOS_FUERA', 'Hay acuerdos con creadores fuera de esas fechas.');
      }
      const data = {
        ...(dto.nombre === undefined ? {} : { nombre: dto.nombre }),
        ...(dto.objetivo === undefined ? {} : { objetivo: dto.objetivo || null }),
        desde: toDate(window.desde),
        hasta: toDate(window.hasta),
      };
      await audit(tx, businessId, usuarioId, ['Campaign', id], 'CAMPANA_EDITADA', {
        nombre: dto.nombre ?? before.nombre,
        ...window,
      });
      return data;
    });
  }

  open(businessId: string, usuarioId: string, id: string) {
    return this.change(businessId, id, ['BORRADOR'], async (tx, before) => {
      if (toDay(before.hasta) < argentinaToday()) {
        throw conflict('CAMPANA_VENCIDA', 'Las fechas de la campaña ya pasaron. Cambialas antes.');
      }
      await audit(tx, businessId, usuarioId, ['Campaign', id], 'CAMPANA_ABIERTA');
      return { estado: 'ABIERTA' };
    });
  }

  /** BR-COL-012. */
  close(businessId: string, usuarioId: string, id: string) {
    return this.change(businessId, id, ['ABIERTA', 'POR_CERRAR'], async (tx) => {
      await this.assertNoneAlive(tx, id, LIVE);
      await audit(tx, businessId, usuarioId, ['Campaign', id], 'CAMPANA_CERRADA');
      return { estado: 'CERRADA' };
    });
  }

  /** Withdraws what nobody answered yet. What was agreed is cancelled first, one by one (BR-COL-011). */
  cancel(businessId: string, usuarioId: string, id: string, motivo?: string) {
    return this.change(businessId, id, ['BORRADOR', 'ABIERTA'], async (tx) => {
      await this.assertNoneAlive(tx, id, ['ACEPTADO', 'EN_CURSO']);
      const pending = await tx.campaignAgreement.findMany({
        where: { campaignId: id, estado: 'PROPUESTO' },
        select: { id: true },
      });
      for (const agreement of pending) {
        const { count } = await tx.campaignAgreement.updateMany({
          where: { id: agreement.id, estado: 'PROPUESTO' },
          data: { estado: 'RETIRADO' },
        });
        // Accepted this very moment: it is an agreement now.
        if (count !== 1) throw badState();
        await audit(
          tx,
          businessId,
          usuarioId,
          ['CampaignAgreement', agreement.id],
          'ACUERDO_RETIRADO',
          { estado: 'RETIRADO' },
        );
      }
      await audit(
        tx,
        businessId,
        usuarioId,
        ['Campaign', id],
        'CAMPANA_CANCELADA',
        undefined,
        motivo,
      );
      return { estado: 'CANCELADA' };
    });
  }

  private async assertNoneAlive(tx: Tx, campaignId: string, estados: string[]) {
    if (await tx.campaignAgreement.count({ where: { campaignId, estado: { in: estados } } })) {
      throw conflict(
        'ACUERDOS_VIVOS',
        'Todavía hay acuerdos con creadores sin terminar. Cerralos antes.',
      );
    }
  }

  /** One change of a campaign with its row locked: a proposal waits for it, and the other way round. */
  private change(
    businessId: string,
    id: string,
    from: string[],
    decide: (tx: Tx, before: Row) => Promise<Prisma.CampaignUpdateManyMutationInput>,
  ) {
    return this.prismaFactory.forCompany(businessId).$transaction(async (tx) => {
      await lockCampaign(tx, businessId, id);
      const before = await tx.campaign.findFirst({ where: { id }, select: CAMPAIGN });
      if (!before) throw notFound();
      if (!from.includes(before.estado)) throw badState();
      await tx.campaign.updateMany({ where: { id }, data: await decide(tx, before) });
      return view(await tx.campaign.findFirstOrThrow({ where: { id }, select: CAMPAIGN }));
    });
  }
}
