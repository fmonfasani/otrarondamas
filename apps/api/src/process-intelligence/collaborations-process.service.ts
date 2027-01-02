import { Injectable } from '@nestjs/common';
import { AGREEMENT, agreementView, windowOf } from '../collaborations/agreement-view';
import { CampaignMetricsService } from '../collaborations/campaign-metrics.service';
import { toDate } from '../collaborations/collaboration-rules';
import { argentinaToday } from '../payments/payments-query.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import {
  buildCollaborationsEventLog,
  collaborationsAnalysis,
  type AgreementCase,
  type CollaborationEvent,
} from './collaborations-event-log';

const DAY_MS = 24 * 60 * 60_000;

/**
 * SSD-COL-001 §28: the process log of Collaborations of one Business, read-only through the
 * RLS-scoped client. Nothing here writes.
 */
@Injectable()
export class CollaborationsProcessService {
  private readonly metrics: CampaignMetricsService;

  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {
    this.metrics = new CampaignMetricsService(prismaFactory);
  }

  /** One case per agreement. */
  async eventLog(businessId: string): Promise<CollaborationEvent[]> {
    return this.logOf(
      businessId,
      await this.prismaFactory.forCompany(businessId).campaignAgreement.findMany({
        where: { businessId },
        select: { id: true, campaignId: true, Deliverable: { select: { id: true } } },
      }),
    );
  }

  /** The log and what §28 reads off it, with what each campaign sold so far. */
  async analysis(businessId: string, now = new Date()) {
    const agreements = await this.prismaFactory.forCompany(businessId).campaignAgreement.findMany({
      where: { businessId },
      select: AGREEMENT,
      orderBy: { id: 'asc' },
    });
    const [log, sales] = await Promise.all([
      this.logOf(businessId, agreements),
      this.metrics.of(businessId, agreements),
    ]);
    const today = argentinaToday(now);
    const campaigns = new Map<string, typeof agreements>();
    for (const a of agreements) {
      campaigns.set(a.campaignId, [...(campaigns.get(a.campaignId) ?? []), a]);
    }
    const netoPorCampana = [...campaigns].flatMap(([campaignId, own]) => {
      // The days measured so far, added up over its agreements.
      const dias = own.reduce((days, a) => {
        const window = a.codeId ? windowOf(a) : null;
        if (!window || window.desde > today) return days;
        const last = window.hasta < today ? window.hasta : today;
        return days + (toDate(last).getTime() - toDate(window.desde).getTime()) / DAY_MS + 1;
      }, 0);
      if (!dias) return [];
      const { neto } = sales.total(own);
      return [{ campaignId, neto, dias, netoPorDia: (Number(neto) / dias).toFixed(2) }];
    });
    const deliverables = agreements.flatMap((a) =>
      agreementView(a).entregables.map((d) => ({ enviado: d.enviadoAt !== null, tarde: d.tarde })),
    );
    return { log, ...collaborationsAnalysis(log, deliverables, now), netoPorCampana };
  }

  private async logOf(businessId: string, agreements: AgreementCase[]) {
    if (agreements.length === 0) return [];
    const trail = await this.prismaFactory.forCompany(businessId).auditLog.findMany({
      where: { businessId, entidadAfectada: { in: ['CampaignAgreement', 'Deliverable'] } },
      select: {
        id: true,
        entidadId: true,
        accion: true,
        fechaHora: true,
        valoresPosteriores: true,
      },
    });
    return buildCollaborationsEventLog(trail, agreements);
  }
}
