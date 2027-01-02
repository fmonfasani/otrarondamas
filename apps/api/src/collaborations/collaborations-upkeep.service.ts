import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { argentinaToday } from '../payments/payments-query.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { AgreementsService } from './agreements.service';
import { CollaborationNoticeService } from './collaboration-notice.service';
import { toDate, toDay } from './collaboration-rules';
import { CollaborationReader, type Due } from './collaboration.reader';
import { audit, lockCampaign, serializable, settleCampaign } from './collaboration-tx';

const EVERY_MS = 10 * 60_000;

/**
 * SSD-COL-001 §21 — what the calendar does: starts the agreements whose first day came, expires what
 * was not sent in time and closes the campaigns that ended. It looks for what is still to be done, so
 * a pass that was missed is made up for by the next one, and doing it twice changes nothing.
 */
@Injectable()
export class CollaborationsUpkeepService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CollaborationsUpkeepService.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly reader: CollaborationReader,
    private readonly agreements: AgreementsService,
    private readonly notices: CollaborationNoticeService,
  ) {}

  onModuleInit() {
    this.timer = setInterval(() => void this.tick(), EVERY_MS);
    this.timer.unref?.();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** In this order: an agreement that starts today with something already late expires in one pass. */
  async tick(now = new Date()) {
    if (this.running) return;
    this.running = true;
    const today = argentinaToday(now);
    try {
      await this.each(await this.reader.toStart(today), (due) => this.start(due, today));
      await this.each(await this.reader.toExpire(today), (due) => this.expire(due, today));
      await this.each(await this.reader.toClose(today), (due) => this.close(due, today));
    } catch (error) {
      this.warn(error);
    } finally {
      this.running = false;
    }
  }

  /** One that fails does not stop the rest. */
  private async each(list: Due[], run: (due: Due) => Promise<unknown>) {
    for (const due of list) await run(due).catch((error) => this.warn(error, due));
  }

  private start({ businessId, id }: Due, today: string) {
    return this.agreements.act(businessId, id, async (tx, a) => {
      if (a.estado !== 'ACEPTADO' || toDay(a.AgreementTerms[0].desde) > today) return;
      await this.agreements.move(tx, a, { estado: 'EN_CURSO' });
      await audit(tx, businessId, null, ['CampaignAgreement', id], 'ACUERDO_INICIADO', {
        estado: 'EN_CURSO',
      });
    });
  }

  /** Both are told once, however many expired: the creator may still send it, the business give more days. */
  private async expire({ businessId, id }: Due, today: string) {
    let expired = 0;
    await this.agreements.act(businessId, id, async (tx, a) => {
      expired = 0;
      if (a.estado !== 'EN_CURSO') return;
      for (const d of a.Deliverable) {
        const { count } = await tx.deliverable.updateMany({
          where: { id: d.id, estado: 'PENDIENTE', fechaLimite: { lt: toDate(today) } },
          data: { estado: 'VENCIDO' },
        });
        if (count) {
          expired += count;
          await audit(tx, businessId, null, ['Deliverable', d.id], 'ENTREGABLE_VENCIDO', {
            orden: d.orden,
          });
        }
      }
    });
    if (!expired) return;
    await this.notices.tell(businessId, id, 'VENCIDO', 'CREADOR');
    await this.notices.tell(businessId, id, 'VENCIDO', 'COMERCIO');
  }

  private close({ businessId, id }: Due, today: string) {
    return serializable(this.prismaFactory.forCompany(businessId), async (tx) => {
      await lockCampaign(tx, businessId, id);
      const campaign = await tx.campaign.findFirst({ where: { id }, select: { hasta: true } });
      if (campaign) await settleCampaign(tx, businessId, id, toDay(campaign.hasta) < today);
    });
  }

  private warn(error: unknown, due?: Due) {
    this.logger.warn(
      JSON.stringify({
        event: 'collaborations.upkeep.failed',
        ...due,
        error: error instanceof Error ? error.message.slice(0, 200) : 'desconocido',
      }),
    );
  }
}
