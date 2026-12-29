import { randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ResendProvider } from '../email/providers/resend.provider';
import {
  MAX_RECIPIENTS,
  bareAddress,
  bareAddresses,
  mailDomains,
  mailFilePath,
  mailStorageDir,
  replyReferences,
  replySubject,
  textToHtml,
} from './platform-mail.rules';
import {
  HTML_MAX,
  SIGNATURE_MAX,
  cleanMailHtml,
  hasMailContent,
  mailDocumentHtml,
  mailHtmlToText,
} from './platform-mail.html';

/** Longest body the administrator may type. */
const BODY_MAX = 50_000;

type Outgoing = {
  buzonId: string;
  hiloId: string;
  from: string;
  to: string;
  cc: string[];
  cco: string[];
  asunto: string;
  body: MailBody;
  inReplyTo: string | null;
  referencias: string | null;
};

/** What the editor sends: the formatted body, the plain text, or both. */
export type MailBody = { cuerpo?: string; html?: string };

/** A body ready to go out: the HTML that is sent and kept, and its plain text. */
export function mailBody(input: MailBody): { html: string; texto: string } {
  const html = input.html?.trim();
  if (html) {
    if (html.length > HTML_MAX) throw new BadRequestException('El mensaje es demasiado largo.');
    const clean = cleanMailHtml(html);
    if (!hasMailContent(clean)) throw new BadRequestException('Escribí el mensaje.');
    const texto = input.cuerpo?.trim() || mailHtmlToText(clean);
    if (texto.length > BODY_MAX) throw new BadRequestException('El mensaje es demasiado largo.');
    return { html: clean, texto };
  }
  const texto = input.cuerpo?.trim() ?? '';
  if (!texto) throw new BadRequestException('Escribí el mensaje.');
  if (texto.length > BODY_MAX) throw new BadRequestException('El mensaje es demasiado largo.');
  return { html: textToHtml(texto), texto };
}

/** Addresses typed by the administrator, checked and without repeats. */
function checkedAddresses(values: string[] | undefined): string[] {
  const out = (values ?? []).map((address) => bareAddress(address));
  if (out.some((address) => !address)) {
    throw new BadRequestException('Revisá las direcciones: alguna no es válida.');
  }
  return [...new Set(out as string[])];
}

/** The local part of a new mailbox: letters, digits, dot, dash and underscore. */
const LOCAL_PART = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;

/** How many of the newest mails the inbox groups into threads. */
const INBOX_WINDOW = 500;

/** Recibidos: what came in; Enviados: what the administrator sent. Without it, both. */
export type MailFolder = 'recibidos' | 'enviados';

export type InboxFilter = {
  buzonId?: string;
  archivados?: boolean;
  q?: string;
  carpeta?: MailFolder;
};

export interface ThreadSummary {
  hiloId: string;
  /** The newest mail of the thread: opening it shows the whole thread. */
  mensajeId: string;
  buzonId: string;
  asunto: string;
  de: string;
  /** Who the newest mail went to: what Enviados shows. */
  para: string[];
  ultimo: Date;
  cantidad: number;
  noLeidos: number;
  conAdjuntos: boolean;
  estado: string;
}

type InboxRow = {
  id: string;
  buzonId: string;
  hiloId: string;
  asunto: string;
  de: string;
  para: unknown;
  recibidoEn: Date;
  leidoEn: Date | null;
  sentido: string;
  estado: string;
  _count: { Adjuntos: number };
};

/** Newest mails, already ordered newest first, folded into threads (newest thread first). */
export function foldThreads(rows: InboxRow[]): ThreadSummary[] {
  const threads = new Map<string, ThreadSummary>();
  for (const row of rows) {
    const key = `${row.buzonId}|${row.hiloId}`;
    const unread = row.sentido === 'ENTRANTE' && row.leidoEn === null ? 1 : 0;
    const known = threads.get(key);
    if (known) {
      known.cantidad += 1;
      known.noLeidos += unread;
      known.conAdjuntos ||= row._count.Adjuntos > 0;
      continue;
    }
    threads.set(key, {
      hiloId: row.hiloId,
      mensajeId: row.id,
      buzonId: row.buzonId,
      asunto: row.asunto,
      de: row.de,
      para: Array.isArray(row.para) ? row.para.map(String) : [],
      ultimo: row.recibidoEn,
      cantidad: 1,
      noLeidos: unread,
      conAdjuntos: row._count.Adjuntos > 0,
      estado: row.estado,
    });
  }
  return [...threads.values()];
}

/**
 * SSD-MAIL-001 PR 2 — reading the platform's own mail. Every read starts from the mailboxes of
 * the signed-in administrator: one never sees another one's mail (D-MAIL-07 A). Opening a thread
 * and archiving one go to the administrator's audit log (BR-MAIL-006), with ids only, never
 * addresses or content.
 */
@Injectable()
export class PlatformMailService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly resend: ResendProvider,
  ) {}

  mailboxes(usuarioId: string) {
    return this.prisma.correoPlataformaBuzon.findMany({
      where: { usuarioId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, direccion: true, activo: true, firma: true, createdAt: true },
    });
  }

  /** A mailbox's signature, written in the editor; empty removes it. */
  async updateSignature(usuarioId: string, buzonId: string, firma: string) {
    const mailbox = await this.prisma.correoPlataformaBuzon.findFirst({
      where: { id: buzonId, usuarioId },
      select: { id: true },
    });
    if (!mailbox) throw new NotFoundException('Ese buzón no existe.');
    if (firma.length > SIGNATURE_MAX) throw new BadRequestException('La firma es demasiado larga.');
    const clean = cleanMailHtml(firma);
    const saved = await this.prisma.correoPlataformaBuzon.update({
      where: { id: mailbox.id },
      data: { firma: hasMailContent(clean) ? clean : null },
      select: { id: true, direccion: true, activo: true, firma: true, createdAt: true },
    });
    await this.audit(
      usuarioId,
      'PLATFORM_MAIL_SIGNATURE_UPDATE',
      'CorreoPlataformaBuzon',
      saved.id,
    );
    return saved;
  }

  /** The receiving domains the Owner configured (D-MAIL-02), the default first. */
  domains(): string[] {
    return mailDomains();
  }

  /**
   * D-MAIL-07 A — the administrator opens a mailbox of their own on one of the receiving domains
   * (the first one when none is chosen). A domain outside the list is refused.
   */
  async createMailbox(usuarioId: string, localPart: string, dominio?: string) {
    const domains = this.domains();
    if (domains.length === 0) {
      throw new ServiceUnavailableException(
        'Falta configurar el dominio del correo de la plataforma (PLATFORM_MAIL_DOMAIN).',
      );
    }
    const domain = dominio?.trim().toLowerCase() || domains[0];
    if (!domains.includes(domain)) {
      throw new BadRequestException('Ese dominio no recibe el correo de la plataforma.');
    }
    const local = localPart.trim().toLowerCase();
    if (!LOCAL_PART.test(local)) {
      throw new ConflictException('Usá solo letras, números, punto, guion o guion bajo.');
    }
    const direccion = `${local}@${domain}`;
    const taken = await this.prisma.correoPlataformaBuzon.findUnique({ where: { direccion } });
    if (taken) throw new ConflictException('Esa dirección ya existe.');
    const created = await this.prisma.correoPlataformaBuzon.create({
      data: { direccion, usuarioId },
      select: { id: true, direccion: true, activo: true, createdAt: true },
    });
    const accion = 'PLATFORM_MAIL_MAILBOX_CREATE';
    await this.audit(usuarioId, accion, 'CorreoPlataformaBuzon', created.id);
    return created;
  }

  /** The inbox (or the archive) of the administrator's mailboxes, as threads. */
  async inbox(usuarioId: string, filter: InboxFilter) {
    const q = filter.q?.trim();
    const rows = await this.prisma.correoPlataformaMensaje.findMany({
      where: {
        Buzon: { usuarioId },
        ...(filter.buzonId ? { buzonId: filter.buzonId } : {}),
        archivadoEn: filter.archivados ? { not: null } : null,
        ...(filter.carpeta
          ? {
              sentido:
                filter.carpeta === 'enviados' ? ('SALIENTE' as const) : ('ENTRANTE' as const),
            }
          : {}),
        ...(q
          ? {
              OR: [
                { asunto: { contains: q, mode: 'insensitive' as const } },
                { de: { contains: q, mode: 'insensitive' as const } },
              ],
            }
          : {}),
      },
      orderBy: { recibidoEn: 'desc' },
      take: INBOX_WINDOW,
      select: {
        id: true,
        buzonId: true,
        hiloId: true,
        asunto: true,
        de: true,
        para: true,
        recibidoEn: true,
        leidoEn: true,
        sentido: true,
        estado: true,
        _count: { select: { Adjuntos: true } },
      },
    });
    return foldThreads(rows);
  }

  /** A whole thread, oldest first. Opening it marks its received mails as read. */
  async thread(usuarioId: string, mensajeId: string) {
    const mail = await this.owned(usuarioId, mensajeId);
    const mails = await this.prisma.correoPlataformaMensaje.findMany({
      where: { buzonId: mail.buzonId, hiloId: mail.hiloId },
      orderBy: { recibidoEn: 'asc' },
      select: {
        id: true,
        sentido: true,
        estado: true,
        de: true,
        para: true,
        cc: true,
        cco: true,
        asunto: true,
        texto: true,
        html: true,
        autenticacion: true,
        recibidoEn: true,
        leidoEn: true,
        archivadoEn: true,
        Adjuntos: {
          select: { id: true, nombre: true, tipo: true, tamano: true, inline: true, ruta: true },
        },
      },
    });
    const unread = mails.filter((m) => m.sentido === 'ENTRANTE' && m.leidoEn === null);
    if (unread.length) {
      await this.prisma.correoPlataformaMensaje.updateMany({
        where: { id: { in: unread.map((m) => m.id) }, leidoEn: null },
        data: { leidoEn: new Date() },
      });
      await this.audit(usuarioId, 'PLATFORM_MAIL_READ', 'CorreoPlataformaMensaje', mail.id);
    }
    const buzon = await this.prisma.correoPlataformaBuzon.findUnique({
      where: { id: mail.buzonId },
      select: { id: true, direccion: true, firma: true },
    });
    return {
      buzon,
      hiloId: mail.hiloId,
      mensajes: mails.map(({ Adjuntos, ...rest }) => ({
        ...rest,
        adjuntos: Adjuntos.map(({ ruta, ...file }) => ({ ...file, disponible: ruta !== null })),
      })),
    };
  }

  /** Archive or bring back a whole thread; mark it unread again. */
  async update(
    usuarioId: string,
    mensajeId: string,
    change: { archivado?: boolean; leido?: boolean },
  ) {
    const mail = await this.owned(usuarioId, mensajeId);
    const where = { buzonId: mail.buzonId, hiloId: mail.hiloId };
    if (change.archivado !== undefined) {
      await this.prisma.correoPlataformaMensaje.updateMany({
        where,
        data: { archivadoEn: change.archivado ? new Date() : null },
      });
      const accion = change.archivado ? 'PLATFORM_MAIL_ARCHIVE' : 'PLATFORM_MAIL_UNARCHIVE';
      await this.audit(usuarioId, accion, 'CorreoPlataformaMensaje', mail.id);
    }
    if (change.leido !== undefined) {
      await this.prisma.correoPlataformaMensaje.updateMany({
        where: { ...where, sentido: 'ENTRANTE' },
        data: { leidoEn: change.leido ? new Date() : null },
      });
    }
    return { ok: true };
  }

  /** An attachment of one of the administrator's mails, if it was stored. */
  async attachment(usuarioId: string, adjuntoId: string) {
    const file = await this.prisma.correoPlataformaAdjunto.findFirst({
      where: { id: adjuntoId, Mensaje: { Buzon: { usuarioId } } },
      select: { nombre: true, ruta: true },
    });
    const dir = mailStorageDir();
    const full = file?.ruta && dir ? mailFilePath(dir, file.ruta) : null;
    if (!file || !full) throw new NotFoundException('Ese adjunto no está guardado.');
    try {
      await fs.access(full);
    } catch {
      throw new NotFoundException('Ese adjunto no está guardado.');
    }
    return { path: full, filename: file.nombre };
  }

  /** Answers a mail in its thread, from the mailbox's own address (D-MAIL-04 A). */
  async reply(
    usuarioId: string,
    mensajeId: string,
    input: MailBody & { todos?: boolean; cco?: string[] },
  ) {
    const mail = await this.prisma.correoPlataformaMensaje.findFirst({
      where: { id: mensajeId, Buzon: { usuarioId, activo: true } },
      select: {
        buzonId: true,
        hiloId: true,
        sentido: true,
        de: true,
        para: true,
        cc: true,
        asunto: true,
        messageIdHeader: true,
        referencias: true,
        Buzon: { select: { direccion: true } },
      },
    });
    if (!mail) throw new NotFoundException('Ese correo no existe.');
    const own = mail.Buzon.direccion;
    const para = bareAddresses(mail.para);
    const to = mail.sentido === 'ENTRANTE' ? mail.de : para[0];
    if (!to) throw new BadRequestException('Ese correo no tiene a quién responder.');
    const everyone = input.todos ? [...para, ...bareAddresses(mail.cc)] : [];
    return this.deliver(usuarioId, {
      buzonId: mail.buzonId,
      hiloId: mail.hiloId,
      from: own,
      to,
      cc: [...new Set(everyone)].filter((address) => address !== own && address !== to),
      cco: checkedAddresses(input.cco),
      asunto: replySubject(mail.asunto),
      body: input,
      inReplyTo: mail.messageIdHeader,
      referencias: mail.messageIdHeader
        ? replyReferences(mail.referencias, mail.messageIdHeader)
        : null,
    });
  }

  /** A new mail from one of the administrator's mailboxes: a new thread. */
  async compose(
    usuarioId: string,
    buzonId: string,
    input: MailBody & { para: string; cc?: string[]; cco?: string[]; asunto: string },
  ) {
    const mailbox = await this.prisma.correoPlataformaBuzon.findFirst({
      where: { id: buzonId, usuarioId, activo: true },
      select: { id: true, direccion: true },
    });
    if (!mailbox) throw new NotFoundException('Ese buzón no existe.');
    const to = bareAddress(input.para);
    if (!to) throw new BadRequestException('Revisá las direcciones: alguna no es válida.');
    const cc = checkedAddresses(input.cc).filter((address) => address !== to);
    const cco = checkedAddresses(input.cco).filter(
      (address) => address !== to && !cc.includes(address),
    );
    return this.deliver(usuarioId, {
      buzonId: mailbox.id,
      hiloId: `${mailbox.id}:${randomUUID()}`,
      from: mailbox.direccion,
      to,
      cc,
      cco,
      asunto: input.asunto.trim(),
      body: input,
      inReplyTo: null,
      referencias: null,
    });
  }

  /**
   * Sends through Resend and keeps the sent mail in its thread. Nothing is kept when Resend
   * refuses it, so the inbox never shows a mail that did not go out.
   */
  private async deliver(usuarioId: string, out: Outgoing) {
    const { html, texto } = mailBody(out.body);
    if (1 + out.cc.length + out.cco.length > MAX_RECIPIENTS) {
      throw new BadRequestException(`Podés mandarlo a ${MAX_RECIPIENTS} direcciones como máximo.`);
    }
    const headers = out.inReplyTo
      ? { 'In-Reply-To': `<${out.inReplyTo}>`, References: out.referencias ?? `<${out.inReplyTo}>` }
      : undefined;
    const sent = await this.resend.send({
      from: out.from,
      to: out.to,
      cc: out.cc,
      bcc: out.cco,
      subject: out.asunto,
      html: mailDocumentHtml(html),
      text: texto,
      headers,
    });
    if (!sent.sent) {
      throw new ServiceUnavailableException(
        'No pudimos enviar el correo. Probá de nuevo en unos minutos.',
      );
    }
    const now = new Date();
    const saved = await this.prisma.correoPlataformaMensaje.create({
      data: {
        buzonId: out.buzonId,
        sentido: 'SALIENTE',
        estado: 'LISTO',
        proveedorEmailId: sent.messageId || null,
        inReplyTo: out.inReplyTo,
        referencias: out.referencias,
        hiloId: out.hiloId,
        de: out.from,
        para: [out.to],
        cc: out.cc,
        cco: out.cco.length ? out.cco : undefined,
        asunto: out.asunto,
        texto,
        html,
        recibidoEn: now,
        leidoEn: now,
      },
      select: { id: true },
    });
    await this.audit(usuarioId, 'PLATFORM_MAIL_SEND', 'CorreoPlataformaMensaje', saved.id);
    return saved;
  }

  private async owned(usuarioId: string, mensajeId: string) {
    const mail = await this.prisma.correoPlataformaMensaje.findFirst({
      where: { id: mensajeId, Buzon: { usuarioId } },
      select: { id: true, buzonId: true, hiloId: true },
    });
    // Another administrator's mail reads as missing: its existence is not confirmed.
    if (!mail) throw new NotFoundException('Ese correo no existe.');
    return mail;
  }

  /** Written to the administrator's own Business audit log, like the design system's changes. */
  private async audit(usuarioId: string, accion: string, entidad: string, entidadId: string) {
    const actor = await this.prisma.usuario.findUnique({
      where: { id: usuarioId },
      select: { businessId: true },
    });
    if (!actor) return;
    await this.prisma.auditLog.create({
      data: {
        businessId: actor.businessId,
        usuarioId,
        accion,
        entidadAfectada: entidad,
        entidadId,
      },
    });
  }
}
