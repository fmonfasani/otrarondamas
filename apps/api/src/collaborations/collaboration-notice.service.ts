import { Injectable, Logger } from '@nestjs/common';
import { AttributionPersonReader } from '../attribution/attribution-person.reader';
import { businessWebUrl, customerWebUrl } from '../common/web-sites';
import { EmailService } from '../email/email.service';
import { MessagingAlertsService } from '../messaging/messaging-alerts.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { collaborationNotice, type NoticeEvent, permissionFor } from './collaboration-notice';
import type { Party } from './collaboration-rules';
import { CollaborationReader } from './collaboration.reader';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * SSD-COL-001 §25 — tells the other party what changed in their agreement: a push to the browsers
 * with the avisos on, and an e-mail. Best effort and always after the change is saved: whatever
 * happens here, the agreement already shows it.
 */
@Injectable()
export class CollaborationNoticeService {
  private readonly logger = new Logger(CollaborationNoticeService.name);

  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly people: AttributionPersonReader,
    private readonly reader: CollaborationReader,
    private readonly email: EmailService,
    private readonly alerts: MessagingAlertsService,
  ) {}

  /** Never throws. Answers whether there was anybody to tell. */
  async tell(
    businessId: string,
    agreementId: string,
    event: NoticeEvent,
    to: Party,
  ): Promise<boolean> {
    try {
      const db = this.prismaFactory.forCompany(businessId);
      const a = await db.campaignAgreement.findFirst({
        where: { id: agreementId },
        select: {
          creadorUserId: true,
          campaignId: true,
          createdAt: true,
          Campaign: { select: { nombre: true, creadoPorUsuarioId: true } },
          Empresa: { select: { nombre: true } },
        },
      });
      if (!a) return false;
      const noticeFor = (who: string, site: string) =>
        collaborationNotice({
          event,
          to,
          who,
          campana: a.Campaign.nombre,
          agreementId,
          campaignId: a.campaignId,
          site,
        });

      if (to === 'CREADOR') {
        // One proposal a day from each business: proposing and taking back again is not spam.
        if (event === 'PROPUESTA') {
          const earlier = await db.campaignAgreement.count({
            where: {
              creadorUserId: a.creadorUserId,
              id: { not: agreementId },
              createdAt: { gte: new Date(a.createdAt.getTime() - DAY_MS), lte: a.createdAt },
            },
          });
          if (earlier > 0) return false;
        }
        const account = await this.people.accountOf(a.creadorUserId);
        if (!account) return false;
        const { push, email } = noticeFor(a.Empresa.nombre, customerWebUrl());
        await this.settle(businessId, [
          this.alerts.pushToBuyer(account.id, push),
          ...(account.emailVerificadoAt
            ? [this.email.send(account.email, email.subject, email.htmlFor(account.nombre))]
            : []),
        ]);
        return true;
      }

      const [team, aliases] = await Promise.all([
        this.reader.teamWith(businessId, permissionFor(event)),
        this.people.aliasesOf([a.creadorUserId]),
      ]);
      if (team.length === 0) return false;
      const alias = aliases.get(a.creadorUserId);
      const { push, email } = noticeFor(
        alias ? `@${alias}` : 'El creador',
        businessWebUrl(customerWebUrl()),
      );
      // The mail goes to whoever made the campaign; to the others only if that person is not there.
      const author = team.filter((m) => m.usuarioId === a.Campaign.creadoPorUsuarioId);
      await this.settle(businessId, [
        this.alerts.pushToTeam(
          businessId,
          team.map((m) => m.userId),
          push,
        ),
        ...(author.length ? author : team).map((m) =>
          this.email.send(m.email, email.subject, email.htmlFor(m.nombre)),
        ),
      ]);
      return true;
    } catch (error) {
      this.warn(businessId, error);
      return false;
    }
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
        event: 'collaborations.notice.failed',
        businessId,
        error: error instanceof Error ? error.message.slice(0, 200) : 'desconocido',
      }),
    );
  }
}
