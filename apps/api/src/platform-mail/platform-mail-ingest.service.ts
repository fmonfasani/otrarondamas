import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { bareAddress, bareAddresses } from './platform-mail.rules';

/** What we read from an `email.received` notice. Resend sends only metadata here. */
export interface ReceivedNotice {
  emailId: string;
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  receivedAt: Date;
}

export type IngestResult =
  | { kind: 'IGNORED'; reason: 'NOT_EMAIL_RECEIVED' | 'MALFORMED' }
  | { kind: 'DISCARDED' }
  | { kind: 'STORED'; mailboxes: number };

/**
 * Reads an `email.received` notice. Anything else, or a notice without an email id and a sender,
 * is ignored (and answered 200, so Resend does not keep retrying it).
 */
export function readNotice(payload: unknown): ReceivedNotice | 'NOT_EMAIL_RECEIVED' | 'MALFORMED' {
  if (!payload || typeof payload !== 'object') return 'MALFORMED';
  const { type, data } = payload as { type?: unknown; data?: Record<string, unknown> };
  if (type !== 'email.received') return 'NOT_EMAIL_RECEIVED';
  if (!data || typeof data !== 'object') return 'MALFORMED';
  const emailId = typeof data.email_id === 'string' ? data.email_id.trim() : '';
  const from = bareAddress(data.from);
  if (!emailId || !from) return 'MALFORMED';
  const created = typeof data.created_at === 'string' ? new Date(data.created_at) : new Date();
  return {
    emailId,
    from,
    to: bareAddresses(data.to),
    cc: bareAddresses(data.cc),
    subject: typeof data.subject === 'string' ? data.subject.slice(0, 998) : '',
    receivedAt: Number.isNaN(created.getTime()) ? new Date() : created,
  };
}

/**
 * SSD-MAIL-001 §5.1 — the first half of receiving: keep the notice and answer right away
 * (D-INT-04 A). The body is fetched afterwards by PlatformMailFetcher.
 *
 * - A copy per active mailbox among the recipients (To and Cc); a repeated notice changes nothing
 *   (BR-MAIL-003, unique mailbox + email id).
 * - No active mailbox among them: only who sent it, to whom and when (D-MAIL-03 A, BR-MAIL-004).
 */
@Injectable()
export class PlatformMailIngestService {
  private readonly logger = new Logger(PlatformMailIngestService.name);

  constructor(private readonly prisma: PrismaService) {}

  async ingest(payload: unknown): Promise<IngestResult> {
    const notice = readNotice(payload);
    if (notice === 'NOT_EMAIL_RECEIVED' || notice === 'MALFORMED') {
      return { kind: 'IGNORED', reason: notice };
    }

    const recipients = [...new Set([...notice.to, ...notice.cc])];
    const mailboxes = recipients.length
      ? await this.prisma.correoPlataformaBuzon.findMany({
          where: { direccion: { in: recipients }, activo: true },
          select: { id: true },
        })
      : [];

    if (mailboxes.length === 0) {
      await this.prisma.correoPlataformaDescarte.upsert({
        where: { proveedorEmailId: notice.emailId },
        create: {
          proveedorEmailId: notice.emailId,
          de: notice.from,
          para: recipients,
          recibidoEn: notice.receivedAt,
        },
        update: {},
      });
      this.logger.log(JSON.stringify({ event: 'platform_mail.discarded' }));
      return { kind: 'DISCARDED' };
    }

    const created = await this.prisma.correoPlataformaMensaje.createMany({
      data: mailboxes.map((mailbox) => ({
        buzonId: mailbox.id,
        sentido: 'ENTRANTE' as const,
        estado: 'RECIBIDO' as const,
        proveedorEmailId: notice.emailId,
        // Until the body arrives the mail is its own thread; the fetcher may join it to another.
        hiloId: `${mailbox.id}:${notice.emailId}`,
        de: notice.from,
        para: notice.to,
        cc: notice.cc,
        asunto: notice.subject,
        recibidoEn: notice.receivedAt,
      })),
      skipDuplicates: true,
    });
    this.logger.log(
      JSON.stringify({
        event: 'platform_mail.received',
        mailboxes: mailboxes.length,
        new: created.count,
      }),
    );
    return { kind: 'STORED', mailboxes: mailboxes.length };
  }
}
