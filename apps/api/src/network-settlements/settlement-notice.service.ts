import { Injectable, Logger } from '@nestjs/common';
import { AttributionPersonReader } from '../attribution/attribution-person.reader';
import { CollaborationReader } from '../collaborations/collaboration.reader';
import { serializable } from '../collaborations/collaboration-tx';
import { businessWebUrl, customerWebUrl } from '../common/web-sites';
import { EmailService } from '../email/email.service';
import { MessagingAlertsService } from '../messaging/messaging-alerts.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { audit } from './settlement-ledger';
import { type AccountNotice, accountNotice, type DueNotice, dueNotice } from './settlement-notice';
import type { Notice } from './settlement-notice';
import { isDaytime, monthName } from './settlement-rules';
import { SettlementReader } from './settlement.reader';

/** Each account is told of once: the mark is in its own trail. */
const MARK = { A_PAGAR: 'LIQUIDACION_AVISO', RECORDATORIO: 'LIQUIDACION_RECORDATORIO' } as const;

/**
 * SSD-STL-001 §25 and §32 — tells each party what changed in their account, with a push and an
 * e-mail. Best effort and always after the change is saved: the account already shows it.
 */
@Injectable()
export class SettlementNoticeService {
  private readonly logger = new Logger(SettlementNoticeService.name);

  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly reader: SettlementReader,
    private readonly people: AttributionPersonReader,
    private readonly collaborations: CollaborationReader,
    private readonly email: EmailService,
    private readonly alerts: MessagingAlertsService,
  ) {}

  /** What one of them did, to the other. Never throws. Answers whether there was anybody to tell. */
  async tell(businessId: string, id: string, event: AccountNotice): Promise<boolean> {
    try {
      const s = await this.prismaFactory.forCompany(businessId).settlement.findFirst({
        where: { id },
        select: {
          creadorUserId: true,
          anio: true,
          mes: true,
          Empresa: { select: { nombre: true } },
        },
      });
      if (!s) return false;
      const common = { event, month: monthName(s), businessId, id };
      if (event === 'PAGO_INFORMADO') {
        const account = await this.people.accountOf(s.creadorUserId);
        if (!account) return false;
        const site = customerWebUrl();
        const { push, email } = accountNotice({ ...common, who: s.Empresa.nombre, site });
        await this.settle(businessId, [
          this.alerts.pushToBuyer(account.id, push),
          ...(account.emailVerificadoAt
            ? [this.email.send(account.email, email.subject, email.htmlFor(account.nombre))]
            : []),
        ]);
        return true;
      }
      const alias = (await this.people.aliasesOf([s.creadorUserId])).get(s.creadorUserId);
      const who = alias ? `@${alias}` : 'El creador';
      return await this.toTeam(businessId, (site) => accountNotice({ ...common, who, site }));
    } catch (error) {
      this.warn(businessId, error);
      return false;
    }
  }

  /**
   * The accounts that closed with something to pay and, a month after telling, the ones still unpaid.
   * By day: months close at one in the morning. One message per business, however many they are.
   */
  async tellDue(now = new Date()) {
    if (!isDaytime(now)) return;
    await this.due('RECORDATORIO', await this.reader.toRemind(now));
    await this.due('A_PAGAR', await this.reader.toTell());
  }

  private async due(event: DueNotice, list: { businessId: string; id: string }[]) {
    const byBusiness = new Map<string, string[]>();
    for (const { businessId, id } of list) {
      byBusiness.set(businessId, [...(byBusiness.get(businessId) ?? []), id]);
    }
    for (const [businessId, ids] of byBusiness) {
      try {
        const marked = await this.mark(businessId, ids, event);
        if (marked.length) {
          await this.toTeam(businessId, (site) => dueNotice(event, marked, site));
        }
      } catch (error) {
        this.warn(businessId, error);
      }
    }
  }

  /** Before telling, and only what is still to be paid: two passes at once do not tell twice. */
  private mark(businessId: string, ids: string[], event: DueNotice) {
    const accion = MARK[event];
    return serializable(this.prismaFactory.forCompany(businessId), async (tx) => {
      const [owed, told] = await Promise.all([
        tx.settlement.findMany({
          where: { id: { in: ids }, estado: 'A_PAGAR' },
          select: { id: true },
        }),
        tx.auditLog.findMany({
          where: { businessId, accion, entidadId: { in: ids } },
          select: { entidadId: true },
        }),
      ]);
      const before = new Set(told.map((t) => t.entidadId));
      const now = owed.map((s) => s.id).filter((id) => !before.has(id));
      for (const id of now) await audit(tx, businessId, null, id, accion);
      return now;
    });
  }

  /** Whoever may tell the payment in the business. */
  private async toTeam(businessId: string, noticeFor: (site: string) => Notice) {
    const team = await this.collaborations.teamWith(businessId, 'SETTLEMENTS_MANAGE');
    if (team.length === 0) return false;
    const { push, email } = noticeFor(businessWebUrl(customerWebUrl()));
    await this.settle(businessId, [
      this.alerts.pushToTeam(
        businessId,
        team.map((m) => m.userId),
        push,
      ),
      ...team.map((m) => this.email.send(m.email, email.subject, email.htmlFor(m.nombre))),
    ]);
    return true;
  }

  /** One channel that fails leaves the others. */
  private async settle(businessId: string, sending: Promise<unknown>[]) {
    for (const r of await Promise.allSettled(sending)) {
      if (r.status === 'rejected') this.warn(businessId, r.reason);
    }
  }

  private warn(businessId: string, error: unknown) {
    this.logger.warn(
      JSON.stringify({
        event: 'settlements.notice.failed',
        businessId,
        error: error instanceof Error ? error.message.slice(0, 200) : 'desconocido',
      }),
    );
  }
}
