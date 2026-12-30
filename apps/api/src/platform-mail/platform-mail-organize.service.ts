import { promises as fs } from 'node:fs';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  FILTERS_MAX,
  LABELS_MAX,
  LABEL_COLORS,
  TRASH_DAYS,
  mailFilePath,
  mailStorageDir,
  type FilterField,
  type LabelColor,
} from './platform-mail.rules';

const DAY_MS = 24 * 60 * 60_000;
/** Mails deleted per sweep of the old Papelera, so one sweep never takes long. */
const PURGE_BATCH = 200;

export type LabelInput = { nombre: string; color?: string };
export type FilterInput = {
  buzonId?: string | null;
  campo: FilterField;
  contiene: string;
  etiquetaId?: string | null;
  archivar?: boolean;
  marcarLeido?: boolean;
  papelera?: boolean;
};

/**
 * SSD-MAIL-001 v0.10 — putting the platform inbox in order (D-MAIL-16..18): the administrator's
 * labels (one set for all their mailboxes), their filters, and deleting for good what is in
 * Papelera (by hand, or by itself after TRASH_DAYS). Like the rest of the platform mail, every
 * read starts from the signed-in administrator: another one's labels, filters or mails read as
 * missing. Audit with ids only.
 */
@Injectable()
export class PlatformMailOrganizeService {
  constructor(private readonly prisma: PrismaService) {}

  labels(usuarioId: string) {
    return this.prisma.correoPlataformaEtiqueta.findMany({
      where: { usuarioId },
      orderBy: { nombre: 'asc' },
      select: { id: true, nombre: true, color: true },
    });
  }

  async createLabel(usuarioId: string, input: LabelInput) {
    const total = await this.prisma.correoPlataformaEtiqueta.count({ where: { usuarioId } });
    if (total >= LABELS_MAX)
      throw new BadRequestException(`Podés tener hasta ${LABELS_MAX} etiquetas.`);
    try {
      const saved = await this.prisma.correoPlataformaEtiqueta.create({
        data: { usuarioId, ...this.labelData(input) },
        select: { id: true, nombre: true, color: true },
      });
      await this.audit(
        usuarioId,
        'PLATFORM_MAIL_LABEL_CREATE',
        'CorreoPlataformaEtiqueta',
        saved.id,
      );
      return saved;
    } catch (error) {
      throw this.repeatedName(error);
    }
  }

  async updateLabel(usuarioId: string, id: string, input: LabelInput) {
    try {
      const changed = await this.prisma.correoPlataformaEtiqueta.updateMany({
        where: { id, usuarioId },
        data: this.labelData(input),
      });
      if (changed.count !== 1) throw new NotFoundException('Esa etiqueta no existe.');
    } catch (error) {
      throw this.repeatedName(error);
    }
    await this.audit(usuarioId, 'PLATFORM_MAIL_LABEL_UPDATE', 'CorreoPlataformaEtiqueta', id);
    return { id };
  }

  /** It leaves the mails it was on; a filter that put it keeps its other actions. */
  async deleteLabel(usuarioId: string, id: string) {
    const removed = await this.prisma.correoPlataformaEtiqueta.deleteMany({
      where: { id, usuarioId },
    });
    if (removed.count !== 1) throw new NotFoundException('Esa etiqueta no existe.');
    await this.audit(usuarioId, 'PLATFORM_MAIL_LABEL_DELETE', 'CorreoPlataformaEtiqueta', id);
    return { ok: true };
  }

  /** The labels of a whole thread become exactly these (none: it has no label). */
  async setThreadLabels(usuarioId: string, mensajeId: string, etiquetaIds: string[]) {
    const mail = await this.prisma.correoPlataformaMensaje.findFirst({
      where: { id: mensajeId, Buzon: { usuarioId } },
      select: { buzonId: true, hiloId: true },
    });
    if (!mail) throw new NotFoundException('Ese correo no existe.');
    const wanted = [...new Set(etiquetaIds)];
    const own = await this.prisma.correoPlataformaEtiqueta.findMany({
      where: { id: { in: wanted }, usuarioId },
      select: { id: true },
    });
    if (own.length !== wanted.length) throw new NotFoundException('Esa etiqueta no existe.');
    const mails = await this.prisma.correoPlataformaMensaje.findMany({
      where: { buzonId: mail.buzonId, hiloId: mail.hiloId },
      select: { id: true },
    });
    const ids = mails.map((m) => m.id);
    await this.prisma.$transaction([
      this.prisma.correoPlataformaMensajeEtiqueta.deleteMany({ where: { mensajeId: { in: ids } } }),
      this.prisma.correoPlataformaMensajeEtiqueta.createMany({
        data: ids.flatMap((id) => wanted.map((etiquetaId) => ({ mensajeId: id, etiquetaId }))),
        skipDuplicates: true,
      }),
    ]);
    await this.audit(usuarioId, 'PLATFORM_MAIL_LABEL_SET', 'CorreoPlataformaMensaje', mensajeId);
    return { etiquetas: wanted };
  }

  filters(usuarioId: string) {
    return this.prisma.correoPlataformaFiltro.findMany({
      where: { usuarioId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        buzonId: true,
        campo: true,
        contiene: true,
        etiquetaId: true,
        archivar: true,
        marcarLeido: true,
        papelera: true,
      },
    });
  }

  /** A filter for one of the administrator's mailboxes (or all of them), that does something. */
  async createFilter(usuarioId: string, input: FilterInput) {
    const total = await this.prisma.correoPlataformaFiltro.count({ where: { usuarioId } });
    if (total >= FILTERS_MAX)
      throw new BadRequestException(`Podés tener hasta ${FILTERS_MAX} filtros.`);
    const contiene = input.contiene.trim().slice(0, 200);
    if (!contiene) throw new BadRequestException('Escribí el texto que tiene que contener.');
    const does = Boolean(input.etiquetaId || input.archivar || input.marcarLeido || input.papelera);
    if (!does) throw new BadRequestException('Elegí qué hace el filtro.');
    if (input.buzonId) {
      const mailbox = await this.prisma.correoPlataformaBuzon.findFirst({
        where: { id: input.buzonId, usuarioId },
        select: { id: true },
      });
      if (!mailbox) throw new NotFoundException('Ese buzón no existe.');
    }
    if (input.etiquetaId) {
      const label = await this.prisma.correoPlataformaEtiqueta.findFirst({
        where: { id: input.etiquetaId, usuarioId },
        select: { id: true },
      });
      if (!label) throw new NotFoundException('Esa etiqueta no existe.');
    }
    const saved = await this.prisma.correoPlataformaFiltro.create({
      data: {
        usuarioId,
        buzonId: input.buzonId || null,
        campo: input.campo,
        contiene,
        etiquetaId: input.etiquetaId || null,
        archivar: Boolean(input.archivar),
        marcarLeido: Boolean(input.marcarLeido),
        papelera: Boolean(input.papelera),
      },
      select: { id: true },
    });
    await this.audit(usuarioId, 'PLATFORM_MAIL_FILTER_CREATE', 'CorreoPlataformaFiltro', saved.id);
    return saved;
  }

  async deleteFilter(usuarioId: string, id: string) {
    const removed = await this.prisma.correoPlataformaFiltro.deleteMany({
      where: { id, usuarioId },
    });
    if (removed.count !== 1) throw new NotFoundException('Ese filtro no existe.');
    await this.audit(usuarioId, 'PLATFORM_MAIL_FILTER_DELETE', 'CorreoPlataformaFiltro', id);
    return { ok: true };
  }

  /** Deletes for good a thread that is in Papelera, with its files. */
  async purgeThread(usuarioId: string, mensajeId: string) {
    const mail = await this.prisma.correoPlataformaMensaje.findFirst({
      where: { id: mensajeId, Buzon: { usuarioId }, eliminadoEn: { not: null } },
      select: { buzonId: true, hiloId: true },
    });
    if (!mail) throw new NotFoundException('Ese correo no está en la Papelera.');
    const mails = await this.prisma.correoPlataformaMensaje.findMany({
      where: { buzonId: mail.buzonId, hiloId: mail.hiloId, eliminadoEn: { not: null } },
      select: { id: true },
    });
    await this.remove(mails.map((m) => m.id));
    await this.audit(usuarioId, 'PLATFORM_MAIL_PURGE', 'CorreoPlataformaMensaje', mensajeId);
    return { borrados: mails.length };
  }

  /** Empties the administrator's Papelera. */
  async emptyTrash(usuarioId: string) {
    const mails = await this.prisma.correoPlataformaMensaje.findMany({
      where: { Buzon: { usuarioId }, eliminadoEn: { not: null } },
      select: { id: true },
    });
    if (mails.length === 0) return { borrados: 0 };
    await this.remove(mails.map((m) => m.id));
    await this.audit(usuarioId, 'PLATFORM_MAIL_TRASH_EMPTY', 'CorreoPlataformaBuzon', usuarioId);
    return { borrados: mails.length };
  }

  /** D-MAIL-16 A — what has been in Papelera more than TRASH_DAYS goes for good. How many went. */
  async purgeOld(now = new Date()): Promise<number> {
    const old = await this.prisma.correoPlataformaMensaje.findMany({
      where: { eliminadoEn: { lt: new Date(now.getTime() - TRASH_DAYS * DAY_MS) } },
      select: { id: true },
      take: PURGE_BATCH,
    });
    if (old.length === 0) return 0;
    await this.remove(old.map((m) => m.id));
    return old.length;
  }

  /** Deletes mails, their files' rows and their folders on disk. */
  private async remove(ids: string[]) {
    await this.prisma.$transaction([
      this.prisma.correoPlataformaAdjunto.deleteMany({ where: { mensajeId: { in: ids } } }),
      this.prisma.correoPlataformaMensaje.deleteMany({ where: { id: { in: ids } } }),
    ]);
    const dir = mailStorageDir();
    if (!dir) return;
    for (const id of ids) {
      const folder = mailFilePath(dir, id);
      // NOSONAR: one folder after another; a missing one is fine
      if (folder) await fs.rm(folder, { recursive: true, force: true });
    }
  }

  private labelData(input: LabelInput) {
    const nombre = input.nombre.trim().slice(0, 40);
    if (!nombre) throw new BadRequestException('Escribí el nombre de la etiqueta.');
    const color = (LABEL_COLORS as readonly string[]).includes(input.color ?? '')
      ? (input.color as LabelColor)
      : 'gris';
    return { nombre, color };
  }

  private repeatedName(error: unknown) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new ConflictException('Ya tenés una etiqueta con ese nombre.');
    }
    return error;
  }

  /** Written to the administrator's own Business audit log, like the rest of the platform mail. */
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
