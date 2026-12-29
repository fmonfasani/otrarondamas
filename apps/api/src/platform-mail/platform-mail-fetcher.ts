import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ResendReceivingClient, type ReceivedEmail } from './resend-receiving.client';
import {
  ATTACHMENT_MAX_BYTES,
  bareAddresses,
  headerValue,
  mailFilePath,
  mailStorageDir,
  messageIds,
  nextAttempt,
  resolveThread,
} from './platform-mail.rules';

const SWEEP_MS = 30_000;
const BATCH = 10;

/**
 * SSD-MAIL-001 §5.1 — the second half of receiving: for each mail Resend announced, fetch its
 * body, headers and attachments, join it to its thread and mark it LISTO. A failure is retried
 * later (1 minute … 12 hours); after the last attempt the mail is marked ERROR, never lost.
 * Same clock as ScheduledMessagesSender until the common worker of D-INT-03 A exists.
 */
@Injectable()
export class PlatformMailFetcher implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PlatformMailFetcher.name);
  private sweep?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly resend: ResendReceivingClient,
  ) {}

  onModuleInit() {
    this.sweep = setInterval(() => void this.fetchDue(), SWEEP_MS);
    this.sweep.unref?.();
  }

  onModuleDestroy() {
    if (this.sweep) clearInterval(this.sweep);
  }

  /** Fetches what is due; returns how many mails became LISTO. */
  async fetchDue(now = new Date()): Promise<number> {
    if (this.running || !this.resend.isConfigured()) return 0;
    this.running = true;
    let ready = 0;
    try {
      const due = await this.prisma.correoPlataformaMensaje.findMany({
        where: {
          sentido: 'ENTRANTE',
          estado: 'RECIBIDO',
          proveedorEmailId: { not: null },
          OR: [{ proximoIntento: null }, { proximoIntento: { lte: now } }],
        },
        orderBy: { recibidoEn: 'asc' },
        take: BATCH,
        select: { id: true, buzonId: true, proveedorEmailId: true, intentos: true },
      });
      for (const mail of due) {
        // NOSONAR: one after another, so one slow mail never floods Resend
        if (await this.fetchOne(mail, now)) ready += 1;
      }
    } catch (error) {
      this.logger.warn(
        JSON.stringify({ event: 'platform_mail.sweep_failed', error: String(error).slice(0, 200) }),
      );
    } finally {
      this.running = false;
    }
    return ready;
  }

  private async fetchOne(
    mail: { id: string; buzonId: string; proveedorEmailId: string | null; intentos: number },
    now: Date,
  ): Promise<boolean> {
    try {
      const email = await this.resend.getEmail(mail.proveedorEmailId as string);
      const headers = email.headers ?? {};
      const messageId = messageIds(email.message_id ?? headerValue(headers, 'message-id'))[0];
      const inReplyTo = messageIds(headerValue(headers, 'in-reply-to'));
      const references = messageIds(headerValue(headers, 'references'));
      const hiloId = await this.threadOf(mail, messageId, inReplyTo, references);
      const attachments = await this.storeAttachments(mail.id, email);

      await this.prisma.$transaction(async (tx) => {
        await tx.correoPlataformaMensaje.update({
          where: { id: mail.id },
          data: {
            estado: 'LISTO',
            messageIdHeader: messageId ?? null,
            inReplyTo: inReplyTo[0] ?? null,
            referencias: references.length ? references.map((id) => `<${id}>`).join(' ') : null,
            hiloId,
            texto: email.text ?? null,
            html: email.html ?? null,
            cc: bareAddresses(email.cc),
            autenticacion: email.authentication ?? undefined,
            intentos: mail.intentos + 1,
            proximoIntento: null,
            errorMensaje: null,
          },
        });
        if (attachments.length) {
          await tx.correoPlataformaAdjunto.createMany({ data: attachments, skipDuplicates: true });
        }
      });
      return true;
    } catch (error) {
      const intentos = mail.intentos + 1;
      const proximo = nextAttempt(intentos, now);
      await this.prisma.correoPlataformaMensaje.update({
        where: { id: mail.id },
        data: {
          intentos,
          proximoIntento: proximo,
          estado: proximo ? 'RECIBIDO' : 'ERROR',
          errorMensaje: String((error as Error)?.message ?? error).slice(0, 300),
        },
      });
      this.logger.warn(
        JSON.stringify({ event: 'platform_mail.fetch_failed', intentos, final: proximo === null }),
      );
      return false;
    }
  }

  /** BR-MAIL thread: the one of the first mail of the same mailbox that this one answers. */
  private async threadOf(
    mail: { id: string; buzonId: string },
    messageId: string | undefined,
    inReplyTo: string[],
    references: string[],
  ): Promise<string> {
    const asked = [...new Set([...inReplyTo, ...references])];
    const known = asked.length
      ? await this.prisma.correoPlataformaMensaje.findMany({
          where: { buzonId: mail.buzonId, messageIdHeader: { in: asked } },
          select: { messageIdHeader: true, hiloId: true },
        })
      : [];
    const byMessageId = new Map(known.map((row) => [row.messageIdHeader as string, row.hiloId]));
    return resolveThread(
      { id: messageId ? `${mail.buzonId}:${messageId}` : mail.id, inReplyTo, references },
      (candidate) => byMessageId.get(candidate),
    );
  }

  /**
   * D-MAIL-05 A — each file goes to the mail folder as `<mail id>/<attachment id>`, with its
   * SHA-256. Without a folder, or past 25 MB, only its metadata is kept (`ruta` null).
   */
  private async storeAttachments(mensajeId: string, email: ReceivedEmail) {
    const dir = mailStorageDir();
    const rows = [];
    for (const attachment of email.attachments ?? []) {
      const row = {
        mensajeId,
        proveedorAdjuntoId: attachment.id,
        nombre: (attachment.filename ?? 'adjunto').slice(0, 255),
        tipo: (attachment.content_type ?? 'application/octet-stream').slice(0, 255),
        tamano: Math.max(0, Math.trunc(attachment.size ?? 0)),
        inline: attachment.content_disposition === 'inline',
        contentId: attachment.content_id ?? null,
        ruta: null as string | null,
        sha256: null as string | null,
      };
      if (dir && row.tamano <= ATTACHMENT_MAX_BYTES) {
        const url = await this.resend.getAttachmentUrl(email.id, attachment.id);
        const bytes = await this.resend.download(url, ATTACHMENT_MAX_BYTES);
        const key = `${mensajeId}/${attachment.id}`;
        const full = bytes ? mailFilePath(dir, key) : null;
        if (bytes && full) {
          await fs.mkdir(path.dirname(full), { recursive: true });
          await fs.writeFile(full, bytes);
          row.ruta = key;
          row.sha256 = createHash('sha256').update(bytes).digest('hex');
          row.tamano = bytes.length;
        }
      }
      rows.push(row);
    }
    return rows;
  }
}
