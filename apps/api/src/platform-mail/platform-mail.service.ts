import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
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
import {
  OUTGOING_FILES_MAX,
  OUTGOING_FILE_MAX_BYTES,
  OUTGOING_TOTAL_MAX_BYTES,
  forwardHeader,
  forwardSubject,
  refusedFile,
  uploadedName,
} from './platform-mail.files';

/** A file as the upload hands it over (multer, in memory). */
export type UploadedMailFile = { originalname: string; mimetype: string; buffer: Buffer };

/** The date line of a forwarded mail, in the platform's own time zone. */
const FORWARD_DATE = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: 'America/Argentina/Buenos_Aires',
});

/** Longest body the administrator may type. */
const BODY_MAX = 50_000;

type Outgoing = {
  buzonId: string;
  hiloId: string;
  from: string;
  /** Null only in a draft that does not say yet who it is for. */
  to: string | null;
  cc: string[];
  cco: string[];
  asunto: string;
  body: MailBody;
  inReplyTo: string | null;
  referencias: string | null;
};

/** What the editor sends: the formatted body, the plain text, or both. */
export type MailBody = { cuerpo?: string; html?: string };

/**
 * enviar: goes out after the seconds to undo it; borrador: kept as a draft; programar: goes out at
 * `enviarEn`.
 */
export type SendMode = 'enviar' | 'borrador' | 'programar';
export type SendOptions = { modo?: SendMode; enviarEn?: string };

/** Seconds a sent mail waits before it goes out, so it can be undone. */
export const UNDO_SECONDS = 10;

/** How far ahead a mail can be scheduled. */
const SCHEDULE_MAX_DAYS = 365;

/** A mail taken to be sent and not finished after this long is given back as a draft. */
const SENDING_STUCK_MS = 10 * 60_000;

/** How many due mails one sweep sends. */
const SWEEP_BATCH = 20;

/** What a mailbox's folders show: mails that came in or went out, not drafts or waiting ones. */
const SHOWN = ['RECIBIDO', 'LISTO', 'ERROR'] as const;

/** When a mail goes out for each way of sending it; null keeps it as a draft. */
export function sendAt(options: SendOptions, now: Date): Date | null {
  const modo = options.modo ?? 'enviar';
  if (modo === 'borrador') return null;
  if (modo === 'enviar') return new Date(now.getTime() + UNDO_SECONDS * 1000);
  const at = options.enviarEn ? new Date(options.enviarEn) : null;
  if (!at || Number.isNaN(at.getTime())) {
    throw new BadRequestException('Elegí cuándo se envía.');
  }
  if (at.getTime() < now.getTime() + 60_000) {
    throw new BadRequestException('Elegí un momento de por lo menos un minuto más adelante.');
  }
  if (at.getTime() > now.getTime() + SCHEDULE_MAX_DAYS * 86_400_000) {
    throw new BadRequestException('Se puede programar hasta un año adelante.');
  }
  return at;
}

/** A draft keeps whatever was written so far; empty is fine. */
function draftBody(input: MailBody): { html: string | null; texto: string | null } {
  const html = input.html?.trim();
  if (html) {
    if (html.length > HTML_MAX) throw new BadRequestException('El mensaje es demasiado largo.');
    const clean = cleanMailHtml(html);
    return { html: clean, texto: mailHtmlToText(clean).slice(0, BODY_MAX) };
  }
  const texto = input.cuerpo?.trim();
  if (!texto) return { html: null, texto: null };
  if (texto.length > BODY_MAX) throw new BadRequestException('El mensaje es demasiado largo.');
  return { html: textToHtml(texto), texto };
}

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

/** Para, CC and CCO as typed: checked, and nobody twice. Para may be empty only in a draft. */
function recipients(input: { para?: string; cc?: string[]; cco?: string[] }) {
  const typed = input.para?.trim();
  const to = typed ? bareAddress(typed) : null;
  if (typed && !to) throw new BadRequestException('Revisá las direcciones: alguna no es válida.');
  const cc = checkedAddresses(input.cc).filter((address) => address !== to);
  const cco = checkedAddresses(input.cco).filter(
    (address) => address !== to && !cc.includes(address),
  );
  return { to, cc, cco };
}

/** The local part of a new mailbox: letters, digits, dot, dash and underscore. */
const LOCAL_PART = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;

/** How many of the newest mails the inbox groups into threads. */
const INBOX_WINDOW = 500;

/**
 * Recibidos: what came in; Enviados: what went out; Borradores: drafts; Programados: waiting to go
 * out. Without it, what came in and went out.
 */
export type MailFolder = 'recibidos' | 'enviados' | 'borradores' | 'programados' | 'papelera';

/** The filter of each folder. */
function folderWhere(carpeta: MailFolder | undefined) {
  switch (carpeta) {
    case 'recibidos':
      return { sentido: 'ENTRANTE' as const };
    case 'enviados':
      return { sentido: 'SALIENTE' as const, estado: 'LISTO' as const };
    case 'borradores':
      return { estado: 'BORRADOR' as const };
    case 'programados':
      return { estado: { in: ['PROGRAMADO' as const, 'ENVIANDO' as const] } };
    // D-MAIL-16 A: what was deleted, archived or not; Papelera is applied in inbox().
    case 'papelera':
      return { estado: { in: [...SHOWN] } };
    default:
      return { estado: { in: [...SHOWN] } };
  }
}

const isDraftFolder = (carpeta: MailFolder | undefined) =>
  carpeta === 'borradores' || carpeta === 'programados';

export type InboxFilter = {
  buzonId?: string;
  archivados?: boolean;
  q?: string;
  carpeta?: MailFolder;
  /** D-MAIL-17 A: only the threads with this label of the administrator. */
  etiquetaId?: string;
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
  /** Borradores and Programados: when it goes out, and why it could not. */
  programadoPara?: Date | null;
  errorMensaje?: string | null;
  /** D-MAIL-17 A: the ids of the thread's labels. */
  etiquetas: string[];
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
  programadoPara?: Date | null;
  errorMensaje?: string | null;
  _count: { Adjuntos: number };
  Etiquetas?: { etiquetaId: string }[];
};

const labelIds = (row: InboxRow) => (row.Etiquetas ?? []).map((label) => label.etiquetaId);

/** Drafts and waiting mails are listed one by one, each on its own. */
export function singleMails(rows: InboxRow[]): ThreadSummary[] {
  return rows.map((row) => ({
    hiloId: row.hiloId,
    mensajeId: row.id,
    buzonId: row.buzonId,
    asunto: row.asunto,
    de: row.de,
    para: Array.isArray(row.para) ? row.para.map(String) : [],
    ultimo: row.recibidoEn,
    cantidad: 1,
    noLeidos: 0,
    conAdjuntos: row._count.Adjuntos > 0,
    estado: row.estado,
    programadoPara: row.programadoPara ?? null,
    errorMensaje: row.errorMensaje ?? null,
    etiquetas: labelIds(row),
  }));
}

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
      known.etiquetas = [...new Set([...known.etiquetas, ...labelIds(row)])];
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
      etiquetas: labelIds(row),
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
    const trash = filter.carpeta === 'papelera';
    const drafts = !filter.archivados && isDraftFolder(filter.carpeta);
    const rows = await this.prisma.correoPlataformaMensaje.findMany({
      where: {
        Buzon: { usuarioId },
        ...(filter.buzonId ? { buzonId: filter.buzonId } : {}),
        ...this.placeWhere(filter, trash, drafts),
        ...folderWhere(filter.archivados ? undefined : filter.carpeta),
        ...(filter.etiquetaId
          ? { Etiquetas: { some: { etiquetaId: filter.etiquetaId, Etiqueta: { usuarioId } } } }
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
      orderBy: drafts ? { updatedAt: 'desc' } : { recibidoEn: 'desc' },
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
        programadoPara: true,
        errorMensaje: true,
        _count: { select: { Adjuntos: true } },
        Etiquetas: { select: { etiquetaId: true } },
      },
    });
    return drafts ? singleMails(rows) : foldThreads(rows);
  }

  /**
   * Where a mail is: Papelera holds what was deleted (archived or not, D-MAIL-16 A); every other
   * folder leaves it out. A draft stays in Borradores even when its thread was archived.
   */
  private placeWhere(filter: InboxFilter, trash: boolean, drafts: boolean) {
    if (trash) return { eliminadoEn: { not: null } };
    if (drafts) return { eliminadoEn: null };
    return { eliminadoEn: null, archivadoEn: filter.archivados ? { not: null } : null };
  }

  /** A whole thread, oldest first. Opening it marks its received mails as read. */
  async thread(usuarioId: string, mensajeId: string) {
    const mail = await this.owned(usuarioId, mensajeId);
    const mails = await this.prisma.correoPlataformaMensaje.findMany({
      where: { buzonId: mail.buzonId, hiloId: mail.hiloId, estado: { in: [...SHOWN] } },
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
        eliminadoEn: true,
        Adjuntos: {
          select: { id: true, nombre: true, tipo: true, tamano: true, inline: true, ruta: true },
        },
        Etiquetas: { select: { etiquetaId: true } },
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
      etiquetas: [...new Set(mails.flatMap((m) => m.Etiquetas.map((e) => e.etiquetaId)))],
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- the labels go once, above
      mensajes: mails.map(({ Adjuntos, Etiquetas, ...rest }) => ({
        ...rest,
        adjuntos: Adjuntos.map(({ ruta, ...file }) => ({ ...file, disponible: ruta !== null })),
      })),
    };
  }

  /**
   * Archive or bring back a whole thread; mark it unread again; send it to Papelera or bring it
   * back from there (D-MAIL-16 A). Drafts of the thread are left as they are.
   */
  async update(
    usuarioId: string,
    mensajeId: string,
    change: { archivado?: boolean; leido?: boolean; papelera?: boolean },
  ) {
    const mail = await this.owned(usuarioId, mensajeId);
    const where = { buzonId: mail.buzonId, hiloId: mail.hiloId };
    if (change.papelera !== undefined) {
      await this.prisma.correoPlataformaMensaje.updateMany({
        where: { ...where, estado: { in: [...SHOWN] } },
        data: { eliminadoEn: change.papelera ? new Date() : null },
      });
      const accion = change.papelera ? 'PLATFORM_MAIL_TRASH' : 'PLATFORM_MAIL_RESTORE';
      await this.audit(usuarioId, accion, 'CorreoPlataformaMensaje', mail.id);
    }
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
    input: MailBody & SendOptions & { todos?: boolean; cco?: string[] },
  ) {
    const mail = await this.prisma.correoPlataformaMensaje.findFirst({
      where: { id: mensajeId, Buzon: { usuarioId, activo: true }, estado: { in: [...SHOWN] } },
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
    return this.queue(usuarioId, input, {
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
    input: MailBody &
      SendOptions & { para?: string; cc?: string[]; cco?: string[]; asunto?: string },
  ) {
    const mailbox = await this.prisma.correoPlataformaBuzon.findFirst({
      where: { id: buzonId, usuarioId, activo: true },
      select: { id: true, direccion: true },
    });
    if (!mailbox) throw new NotFoundException('Ese buzón no existe.');
    const { to, cc, cco } = recipients(input);
    return this.queue(usuarioId, input, {
      buzonId: mailbox.id,
      hiloId: `${mailbox.id}:${randomUUID()}`,
      from: mailbox.direccion,
      to,
      cc,
      cco,
      asunto: (input.asunto ?? '').trim(),
      body: input,
      inReplyTo: null,
      referencias: null,
    });
  }

  /**
   * Keeps an outgoing mail: as a draft, scheduled, or sent (it waits UNDO_SECONDS and then the
   * sweep sends it). A mail to go out must be complete; a draft may not be.
   */
  private async queue(usuarioId: string, options: SendOptions, out: Outgoing) {
    const now = new Date();
    const programadoPara = sendAt(options, now);
    const body = programadoPara ? this.checkComplete(out) : draftBody(out.body);
    const saved = await this.prisma.correoPlataformaMensaje.create({
      data: {
        buzonId: out.buzonId,
        sentido: 'SALIENTE',
        estado: programadoPara ? 'PROGRAMADO' : 'BORRADOR',
        programadoPara,
        inReplyTo: out.inReplyTo,
        referencias: out.referencias,
        hiloId: out.hiloId,
        de: out.from,
        para: out.to ? [out.to] : [],
        cc: out.cc,
        cco: out.cco.length ? out.cco : undefined,
        asunto: out.asunto,
        texto: body.texto,
        html: body.html,
        recibidoEn: now,
        leidoEn: now,
      },
      select: { id: true, estado: true, programadoPara: true },
    });
    await this.auditQueued(usuarioId, options, saved.id);
    return saved;
  }

  private async auditQueued(usuarioId: string, options: SendOptions, id: string) {
    const modo = options.modo ?? 'enviar';
    if (modo === 'enviar') return; // audited when it goes out (PLATFORM_MAIL_SEND)
    const accion = modo === 'borrador' ? 'PLATFORM_MAIL_DRAFT_SAVE' : 'PLATFORM_MAIL_SCHEDULE';
    await this.audit(usuarioId, accion, 'CorreoPlataformaMensaje', id);
  }

  /** What a mail needs to go out: someone to send it to, a body, and not too many recipients. */
  private checkComplete(out: Outgoing) {
    if (!out.to) throw new BadRequestException('Escribí para quién es.');
    if (1 + out.cc.length + out.cco.length > MAX_RECIPIENTS) {
      throw new BadRequestException(`Podés mandarlo a ${MAX_RECIPIENTS} direcciones como máximo.`);
    }
    return mailBody(out.body);
  }

  /** A draft or a scheduled mail of the administrator, to open it in the editor. */
  async draft(usuarioId: string, mensajeId: string) {
    const mail = await this.prisma.correoPlataformaMensaje.findFirst({
      where: {
        id: mensajeId,
        sentido: 'SALIENTE',
        estado: { in: ['BORRADOR', 'PROGRAMADO'] },
        Buzon: { usuarioId },
      },
      select: {
        id: true,
        buzonId: true,
        estado: true,
        para: true,
        cc: true,
        cco: true,
        asunto: true,
        html: true,
        inReplyTo: true,
        programadoPara: true,
        errorMensaje: true,
        Adjuntos: {
          select: { id: true, nombre: true, tamano: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!mail) throw new NotFoundException('Ese borrador no existe o ya se envió.');
    const { Adjuntos, ...rest } = mail;
    return { ...rest, adjuntos: Adjuntos, respuesta: mail.inReplyTo !== null };
  }

  /**
   * Changes a draft or a scheduled mail and keeps it, schedules it or sends it. Taking it back to
   * draft first means the sweep cannot send it while it changes; if it already went, it says so.
   */
  async updateDraft(
    usuarioId: string,
    mensajeId: string,
    input: MailBody &
      SendOptions & { para?: string; cc?: string[]; cco?: string[]; asunto?: string },
  ) {
    const taken = await this.prisma.correoPlataformaMensaje.updateMany({
      where: {
        id: mensajeId,
        sentido: 'SALIENTE',
        estado: { in: ['BORRADOR', 'PROGRAMADO'] },
        Buzon: { usuarioId, activo: true },
      },
      data: { estado: 'BORRADOR', programadoPara: null },
    });
    if (taken.count !== 1) throw new NotFoundException('Ese borrador no existe o ya se envió.');
    const { to, cc, cco } = recipients(input);
    const out: Outgoing = {
      buzonId: '',
      hiloId: '',
      from: '',
      to,
      cc,
      cco,
      asunto: (input.asunto ?? '').trim(),
      body: input,
      inReplyTo: null,
      referencias: null,
    };
    const programadoPara = sendAt(input, new Date());
    const body = programadoPara ? this.checkComplete(out) : draftBody(out.body);
    const saved = await this.prisma.correoPlataformaMensaje.update({
      where: { id: mensajeId },
      data: {
        estado: programadoPara ? 'PROGRAMADO' : 'BORRADOR',
        programadoPara,
        errorMensaje: null,
        para: to ? [to] : [],
        cc,
        cco: cco.length ? cco : Prisma.DbNull,
        asunto: out.asunto,
        texto: body.texto,
        html: body.html,
      },
      select: { id: true, estado: true, programadoPara: true },
    });
    await this.auditQueued(usuarioId, input, saved.id);
    return saved;
  }

  /** Undo send, or stop a scheduled mail: it goes back to Borradores, if it did not go yet. */
  async cancel(usuarioId: string, mensajeId: string) {
    const stopped = await this.prisma.correoPlataformaMensaje.updateMany({
      where: { id: mensajeId, estado: 'PROGRAMADO', Buzon: { usuarioId } },
      data: { estado: 'BORRADOR', programadoPara: null },
    });
    if (stopped.count !== 1) {
      throw new ConflictException('Ya salió: no se puede deshacer.');
    }
    await this.audit(usuarioId, 'PLATFORM_MAIL_SEND_CANCEL', 'CorreoPlataformaMensaje', mensajeId);
    return { id: mensajeId, estado: 'BORRADOR' };
  }

  /** Throws a draft away. Only drafts: what went out stays. */
  async deleteDraft(usuarioId: string, mensajeId: string) {
    const draft = { id: mensajeId, estado: 'BORRADOR' as const, Buzon: { usuarioId } };
    await this.prisma.$transaction(async (tx) => {
      await tx.correoPlataformaAdjunto.deleteMany({ where: { mensajeId, Mensaje: draft } });
      const removed = await tx.correoPlataformaMensaje.deleteMany({ where: draft });
      if (removed.count !== 1) throw new NotFoundException('Ese borrador no existe.');
    });
    await this.removeStoredFiles(mensajeId);
    await this.audit(usuarioId, 'PLATFORM_MAIL_DRAFT_DELETE', 'CorreoPlataformaMensaje', mensajeId);
    return { ok: true };
  }

  /**
   * Sends or schedules a draft as it is kept, files included: the editor first keeps the draft,
   * then changes its files, then lets it go.
   */
  async release(usuarioId: string, mensajeId: string, options: SendOptions) {
    const mail = await this.prisma.correoPlataformaMensaje.findFirst({
      where: {
        id: mensajeId,
        sentido: 'SALIENTE',
        estado: 'BORRADOR',
        Buzon: { usuarioId, activo: true },
      },
      select: { para: true, cc: true, cco: true, html: true },
    });
    if (!mail) throw new NotFoundException('Ese borrador no existe o ya se envió.');
    const programadoPara = sendAt(options, new Date());
    if (!programadoPara) return { id: mensajeId, estado: 'BORRADOR', programadoPara: null };
    this.checkComplete({
      buzonId: '',
      hiloId: '',
      from: '',
      to: bareAddresses(mail.para)[0] ?? null,
      cc: bareAddresses(mail.cc),
      cco: bareAddresses(mail.cco),
      asunto: '',
      body: { html: mail.html ?? '' },
      inReplyTo: null,
      referencias: null,
    });
    const taken = await this.prisma.correoPlataformaMensaje.updateMany({
      where: { id: mensajeId, estado: 'BORRADOR' },
      data: { estado: 'PROGRAMADO', programadoPara, errorMensaje: null },
    });
    if (taken.count !== 1) throw new NotFoundException('Ese borrador no existe o ya se envió.');
    await this.auditQueued(usuarioId, options, mensajeId);
    return { id: mensajeId, estado: 'PROGRAMADO', programadoPara };
  }

  /** Attaches files to a draft (D-MAIL-05 A: kept in the mail folder, with their SHA-256). */
  async addFiles(usuarioId: string, mensajeId: string, files: UploadedMailFile[]) {
    const dir = mailStorageDir();
    if (!dir) throw new ServiceUnavailableException('Los adjuntos no están habilitados todavía.');
    const mail = await this.prisma.correoPlataformaMensaje.findFirst({
      where: { id: mensajeId, sentido: 'SALIENTE', estado: 'BORRADOR', Buzon: { usuarioId } },
      select: { Adjuntos: { select: { tamano: true } } },
    });
    if (!mail) throw new NotFoundException('Ese borrador no existe o ya se envió.');
    if (files.length === 0) throw new BadRequestException('Elegí al menos un archivo.');
    if (mail.Adjuntos.length + files.length > OUTGOING_FILES_MAX) {
      throw new BadRequestException(`Podés adjuntar ${OUTGOING_FILES_MAX} archivos como máximo.`);
    }
    const named = files.map((file) => ({ file, nombre: uploadedName(file.originalname) }));
    let total = mail.Adjuntos.reduce((sum, file) => sum + file.tamano, 0);
    for (const { file, nombre } of named) {
      const refused = refusedFile(nombre, file.buffer.length);
      if (refused) throw new BadRequestException(refused);
      total += file.buffer.length;
    }
    if (total > OUTGOING_TOTAL_MAX_BYTES) {
      throw new BadRequestException('Entre todos, los adjuntos no pueden pasar de 20 MB.');
    }
    const rows = [];
    for (const { file, nombre } of named) {
      // NOSONAR: one file after another, each written before its row
      rows.push(await this.storeFile(dir, mensajeId, nombre, file.mimetype, file.buffer));
    }
    await this.prisma.correoPlataformaAdjunto.createMany({ data: rows });
    await this.audit(usuarioId, 'PLATFORM_MAIL_ATTACH', 'CorreoPlataformaMensaje', mensajeId);
    return { adjuntos: rows.map(({ id, nombre, tamano }) => ({ id, nombre, tamano })) };
  }

  /** Takes a file out of a draft. */
  async removeFile(usuarioId: string, mensajeId: string, adjuntoId: string) {
    const file = await this.prisma.correoPlataformaAdjunto.findFirst({
      where: {
        id: adjuntoId,
        mensajeId,
        Mensaje: { sentido: 'SALIENTE', estado: 'BORRADOR', Buzon: { usuarioId } },
      },
      select: { ruta: true },
    });
    if (!file) throw new NotFoundException('Ese adjunto no existe.');
    await this.prisma.correoPlataformaAdjunto.delete({ where: { id: adjuntoId } });
    const dir = mailStorageDir();
    const full = file.ruta && dir ? mailFilePath(dir, file.ruta) : null;
    if (full) await fs.rm(full, { force: true });
    await this.audit(usuarioId, 'PLATFORM_MAIL_DETACH', 'CorreoPlataformaMensaje', mensajeId);
    return { ok: true };
  }

  /**
   * Forward: a new draft, from the same mailbox, that starts with who sent the mail and when, then
   * the mail, with its files. The files that do not fit the limits stay out and are counted.
   */
  async forward(usuarioId: string, mensajeId: string) {
    const mail = await this.prisma.correoPlataformaMensaje.findFirst({
      where: { id: mensajeId, Buzon: { usuarioId, activo: true }, estado: { in: [...SHOWN] } },
      select: {
        buzonId: true,
        de: true,
        para: true,
        cc: true,
        asunto: true,
        html: true,
        texto: true,
        recibidoEn: true,
        Buzon: { select: { direccion: true, firma: true } },
        Adjuntos: {
          where: { inline: false },
          select: { nombre: true, tipo: true, tamano: true, ruta: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!mail) throw new NotFoundException('Ese correo no existe.');
    const header = forwardHeader({
      de: mail.de,
      para: bareAddresses(mail.para),
      cc: bareAddresses(mail.cc),
      asunto: mail.asunto,
      fecha: FORWARD_DATE.format(mail.recibidoEn),
    });
    const start = (mail.Buzon.firma ? `<p></p>${mail.Buzon.firma}` : '') + header;
    let original = mail.html ?? textToHtml(mail.texto ?? '');
    if (start.length + original.length > HTML_MAX) {
      original = textToHtml((mail.texto ?? '').slice(0, BODY_MAX / 2));
    }
    const saved = await this.queue(
      usuarioId,
      { modo: 'borrador' },
      {
        buzonId: mail.buzonId,
        hiloId: `${mail.buzonId}:${randomUUID()}`,
        from: mail.Buzon.direccion,
        to: null,
        cc: [],
        cco: [],
        asunto: forwardSubject(mail.asunto),
        body: { html: start + original },
        inReplyTo: null,
        referencias: null,
      },
    );
    const omitidos = await this.copyFiles(saved.id, mail.Adjuntos);
    await this.audit(usuarioId, 'PLATFORM_MAIL_FORWARD', 'CorreoPlataformaMensaje', saved.id);
    return { id: saved.id, omitidos };
  }

  /** Copies a mail's stored files into a draft, while they fit; how many stayed out. */
  private async copyFiles(
    mensajeId: string,
    files: { nombre: string; tipo: string; tamano: number; ruta: string | null }[],
  ) {
    const dir = mailStorageDir();
    const rows = [];
    let total = 0;
    for (const file of files) {
      const full = file.ruta && dir ? mailFilePath(dir, file.ruta) : null;
      const fits =
        rows.length < OUTGOING_FILES_MAX &&
        total + file.tamano <= OUTGOING_TOTAL_MAX_BYTES &&
        !refusedFile(file.nombre, file.tamano);
      // NOSONAR: one file after another, each read before it is copied
      const bytes = full && fits ? await fs.readFile(full).catch(() => null) : null;
      if (!dir || !bytes || bytes.length > OUTGOING_FILE_MAX_BYTES) continue;
      total += bytes.length;
      rows.push(await this.storeFile(dir, mensajeId, file.nombre, file.tipo, bytes));
    }
    if (rows.length) await this.prisma.correoPlataformaAdjunto.createMany({ data: rows });
    return files.length - rows.length;
  }

  /** Writes one file of a draft as `<mail id>/<attachment id>`; the row to keep for it. */
  private async storeFile(
    dir: string,
    mensajeId: string,
    nombre: string,
    tipo: string,
    bytes: Buffer,
  ) {
    const id = randomUUID();
    const ruta = `${mensajeId}/${id}`;
    const full = mailFilePath(dir, ruta);
    if (!full) throw new BadRequestException('No se pudo guardar el adjunto.');
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, bytes);
    return {
      id,
      mensajeId,
      nombre,
      tipo: (tipo || 'application/octet-stream').slice(0, 255),
      tamano: bytes.length,
      ruta,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    };
  }

  /** The files of a mail as Resend takes them; null when one of them is not stored. */
  private async filesToSend(files: { nombre: string; tipo: string; ruta: string | null }[]) {
    const dir = mailStorageDir();
    const out = [];
    for (const file of files) {
      const full = file.ruta && dir ? mailFilePath(dir, file.ruta) : null;
      // NOSONAR: one file after another
      const content = full ? await fs.readFile(full).catch(() => null) : null;
      if (!content) return null;
      out.push({ filename: file.nombre, content, contentType: file.tipo });
    }
    return out;
  }

  /** Removes a deleted draft's folder of files. */
  private async removeStoredFiles(mensajeId: string) {
    const dir = mailStorageDir();
    const folder = dir ? mailFilePath(dir, mensajeId) : null;
    if (folder) await fs.rm(folder, { recursive: true, force: true });
  }

  /**
   * The sweep: sends the mails whose time came. Each one is taken first (PROGRAMADO → ENVIANDO),
   * so two sweeps never send it twice and an undo after that moment says it already went. If
   * Resend refuses it, it goes back to Borradores with the reason.
   */
  async sendDue(now = new Date()): Promise<number> {
    await this.prisma.correoPlataformaMensaje.updateMany({
      where: { estado: 'ENVIANDO', updatedAt: { lt: new Date(now.getTime() - SENDING_STUCK_MS) } },
      data: {
        estado: 'BORRADOR',
        programadoPara: null,
        errorMensaje:
          'Se cortó mientras salía. Puede que haya llegado: fijate antes de mandarlo de nuevo.',
      },
    });
    const due = await this.prisma.correoPlataformaMensaje.findMany({
      where: { estado: 'PROGRAMADO', programadoPara: { lte: now } },
      orderBy: { programadoPara: 'asc' },
      take: SWEEP_BATCH,
      select: { id: true },
    });
    let sent = 0;
    for (const { id } of due) {
      // NOSONAR: one after another, each taken before it is sent
      if (await this.sendOne(id, now)) sent += 1;
    }
    return sent;
  }

  private async sendOne(id: string, now: Date): Promise<boolean> {
    const taken = await this.prisma.correoPlataformaMensaje.updateMany({
      where: { id, estado: 'PROGRAMADO', programadoPara: { lte: now } },
      data: { estado: 'ENVIANDO' },
    });
    if (taken.count !== 1) return false;
    const mail = await this.prisma.correoPlataformaMensaje.findUnique({
      where: { id },
      select: {
        de: true,
        para: true,
        cc: true,
        cco: true,
        asunto: true,
        html: true,
        texto: true,
        inReplyTo: true,
        referencias: true,
        Buzon: { select: { usuarioId: true, activo: true } },
        Adjuntos: {
          select: { nombre: true, tipo: true, ruta: true },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    const to = mail ? bareAddresses(mail.para)[0] : undefined;
    const backToDraft = (errorMensaje: string) =>
      this.prisma.correoPlataformaMensaje.update({
        where: { id },
        data: { estado: 'BORRADOR', programadoPara: null, errorMensaje },
      });
    if (!mail || !to || !mail.html || !mail.Buzon.activo) {
      await backToDraft('No se pudo enviar: revisá el buzón, el destinatario y el mensaje.');
      return false;
    }
    const attachments = await this.filesToSend(mail.Adjuntos);
    if (!attachments) {
      await backToDraft('No encontramos un adjunto: sacalo y volvé a adjuntarlo.');
      return false;
    }
    const headers = mail.inReplyTo
      ? {
          'In-Reply-To': `<${mail.inReplyTo}>`,
          References: mail.referencias ?? `<${mail.inReplyTo}>`,
        }
      : undefined;
    const result = await this.resend.send({
      from: mail.de,
      to,
      cc: bareAddresses(mail.cc),
      bcc: bareAddresses(mail.cco),
      subject: mail.asunto,
      html: mailDocumentHtml(mail.html),
      text: mail.texto ?? undefined,
      headers,
      ...(attachments.length ? { attachments } : {}),
    });
    if (!result.sent) {
      await backToDraft('No se pudo enviar. Probá de nuevo en unos minutos.');
      return false;
    }
    const sentAt = new Date();
    await this.prisma.correoPlataformaMensaje.update({
      where: { id },
      data: {
        estado: 'LISTO',
        programadoPara: null,
        errorMensaje: null,
        proveedorEmailId: result.messageId || null,
        recibidoEn: sentAt,
        leidoEn: sentAt,
      },
    });
    await this.audit(mail.Buzon.usuarioId, 'PLATFORM_MAIL_SEND', 'CorreoPlataformaMensaje', id);
    return true;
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
