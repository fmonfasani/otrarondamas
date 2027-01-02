import { Injectable, Logger } from '@nestjs/common';
import { customerWebUrl } from '../common/web-sites';
import { EmailService } from '../email/email.service';
import { MessagingAlertsService } from '../messaging/messaging-alerts.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { proposalNotice } from './attribution-notice';
import { AttributionPersonReader } from './attribution-person.reader';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * SSD-ATR-001 PR D — tells a creator that a business proposed them a code: an e-mail to their
 * Wapsell account, and a push to the browsers where they turned on the avisos. Best effort: the
 * proposal is already saved and waits in «Mis códigos» whatever happens here.
 */
@Injectable()
export class AttributionNoticeService {
  private readonly logger = new Logger(AttributionNoticeService.name);

  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly people: AttributionPersonReader,
    private readonly email: EmailService,
    private readonly alerts: MessagingAlertsService,
  ) {}

  /** Never throws. At most one notice a day from each business, so retrying codes is not spam. */
  async proposed(
    businessId: string,
    creadorUserId: string,
    code: { id: string; codigo: string },
    now = new Date(),
  ): Promise<boolean> {
    try {
      const db = this.prismaFactory.forCompany(businessId);
      const since = new Date(now.getTime() - DAY_MS);
      const earlier = await db.attributionCode.count({
        where: { creadorUserId, id: { not: code.id }, createdAt: { gte: since } },
      });
      if (earlier > 0) return false;
      const [account, business] = await Promise.all([
        this.people.accountOf(creadorUserId),
        db.empresa.findUnique({ where: { id: businessId }, select: { nombre: true } }),
      ]);
      if (!account || !business) return false;
      const notice = proposalNotice({
        nombre: account.nombre,
        comercio: business.nombre,
        codigo: code.codigo,
        site: customerWebUrl(),
      });
      const [pushed, mailed] = await Promise.allSettled([
        this.alerts.pushToBuyer(account.id, notice.push),
        account.emailVerificadoAt
          ? this.email.send(account.email, notice.email.subject, notice.email.html)
          : false,
      ]);
      for (const r of [pushed, mailed])
        if (r.status === 'rejected') this.warn(businessId, r.reason);
      return true;
    } catch (error) {
      this.warn(businessId, error);
      return false;
    }
  }

  private warn(businessId: string, error: unknown) {
    this.logger.warn(
      JSON.stringify({
        event: 'attribution.notice.failed',
        businessId,
        error: error instanceof Error ? error.message.slice(0, 200) : 'desconocido',
      }),
    );
  }
}
