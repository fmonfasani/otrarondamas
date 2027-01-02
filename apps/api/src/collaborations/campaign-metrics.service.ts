import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { balanceOf } from '../attribution/attribution-amounts';
import { argentinaToday } from '../payments/payments-query.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { type AgreementRow, windowOf } from './agreement-view';
import { addDays, common, type Window } from './collaboration-rules';

export type Metrics = {
  ventas: number;
  montoAtribuido: string;
  reversiones: string;
  neto: string;
  medicion: 'ACTIVA' | 'SIN_CODIGO';
};

/** The first instant of a day in Argentina. */
const startOf = (day: string) => new Date(`${day}T00:00:00-03:00`);

/**
 * BR-COL-013 — what each agreement sold, worked out when it is read: the Attribution's records of the
 * creator's code inside the agreement's days (D-COL-03 A). Nothing is copied here.
 */
@Injectable()
export class CampaignMetricsService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  /** `within`: only what was sold in those days. */
  async of(businessId: string, agreements: readonly AgreementRow[], within?: Window) {
    const windows = new Map<string, { codeId: string; window: Window }>();
    for (const a of agreements) {
      const own = windowOf(a);
      const window = own && within ? common(own, within) : own;
      if (a.codeId && window) windows.set(a.id, { codeId: a.codeId, window });
    }
    const asked = [...windows.values()];
    const records = asked.length
      ? await this.prismaFactory.forCompany(businessId).attributionRecord.findMany({
          where: {
            OR: asked.map(({ codeId, window }) => ({
              codeId,
              createdAt: { gte: startOf(window.desde), lt: startOf(addDays(window.hasta, 1)) },
            })),
          },
          select: {
            codeId: true,
            montoAtribuido: true,
            estado: true,
            createdAt: true,
            AttributionAdjustment: { select: { monto: true } },
          },
        })
      : [];
    const byCode = new Map<string, typeof records>();
    for (const r of records) {
      const list = byCode.get(r.codeId);
      if (list) list.push(r);
      else byCode.set(r.codeId, [r]);
    }
    return {
      /** Of one agreement or of many: their days never overlap, so no sale is counted twice. */
      total: (some: readonly { id: string }[]): Metrics => {
        const mine = some.flatMap(({ id }) => {
          const asked = windows.get(id);
          if (!asked) return [];
          return (byCode.get(asked.codeId) ?? []).filter((r) => {
            const day = argentinaToday(r.createdAt);
            return day >= asked.window.desde && day <= asked.window.hasta;
          });
        });
        const zero = new Prisma.Decimal(0);
        const gross = mine.reduce((sum, r) => sum.plus(r.montoAtribuido), zero);
        const standing = mine.filter((r) => r.estado === 'VIGENTE');
        const net = standing.reduce(
          (sum, r) => sum.plus(balanceOf(r.montoAtribuido, r.AttributionAdjustment)),
          zero,
        );
        return {
          ventas: standing.length,
          montoAtribuido: gross.toFixed(2),
          reversiones: gross.minus(net).toFixed(2),
          neto: net.toFixed(2),
          medicion: some.some(({ id }) => windows.has(id)) ? 'ACTIVA' : 'SIN_CODIGO',
        };
      },
    };
  }
}
