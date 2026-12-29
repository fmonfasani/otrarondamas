import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { HTML_MAX, cleanMailHtml, hasMailContent } from './platform-mail.html';

/** How many templates one administrator keeps. */
export const TEMPLATES_MAX = 100;
export const TEMPLATE_NAME_MAX = 120;

export type TemplateInput = { nombre: string; asunto?: string; html: string };

/**
 * SSD-MAIL-001 v0.7 — templates: a mail written once (subject and formatted body) that a new mail
 * starts from. Each administrator sees and changes only their own (D-MAIL-07 A).
 */
@Injectable()
export class PlatformMailTemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  list(usuarioId: string) {
    return this.prisma.correoPlataformaPlantilla.findMany({
      where: { usuarioId },
      orderBy: { nombre: 'asc' },
      select: { id: true, nombre: true, asunto: true, updatedAt: true },
    });
  }

  async get(usuarioId: string, id: string) {
    const template = await this.prisma.correoPlataformaPlantilla.findFirst({
      where: { id, usuarioId },
      select: { id: true, nombre: true, asunto: true, html: true, updatedAt: true },
    });
    // Another administrator's template reads as missing.
    if (!template) throw new NotFoundException('Esa plantilla no existe.');
    return template;
  }

  async create(usuarioId: string, input: TemplateInput) {
    const count = await this.prisma.correoPlataformaPlantilla.count({ where: { usuarioId } });
    if (count >= TEMPLATES_MAX) {
      throw new BadRequestException(`Podés tener ${TEMPLATES_MAX} plantillas como máximo.`);
    }
    const saved = await this.unique(() =>
      this.prisma.correoPlataformaPlantilla.create({
        data: { usuarioId, ...this.checked(input) },
        select: { id: true, nombre: true },
      }),
    );
    await this.audit(usuarioId, 'PLATFORM_MAIL_TEMPLATE_CREATE', saved.id);
    return saved;
  }

  async update(usuarioId: string, id: string, input: TemplateInput) {
    const data = this.checked(input);
    const changed = await this.unique(() =>
      this.prisma.correoPlataformaPlantilla.updateMany({ where: { id, usuarioId }, data }),
    );
    if (changed.count !== 1) throw new NotFoundException('Esa plantilla no existe.');
    await this.audit(usuarioId, 'PLATFORM_MAIL_TEMPLATE_UPDATE', id);
    return { id, nombre: data.nombre };
  }

  async remove(usuarioId: string, id: string) {
    const removed = await this.prisma.correoPlataformaPlantilla.deleteMany({
      where: { id, usuarioId },
    });
    if (removed.count !== 1) throw new NotFoundException('Esa plantilla no existe.');
    await this.audit(usuarioId, 'PLATFORM_MAIL_TEMPLATE_DELETE', id);
    return { ok: true };
  }

  /** A name, a subject and a body that can be kept: the body sanitized like a mail's. */
  private checked(input: TemplateInput) {
    const nombre = input.nombre.trim().replaceAll(/\s+/g, ' ');
    if (!nombre) throw new BadRequestException('Poné un nombre a la plantilla.');
    if (nombre.length > TEMPLATE_NAME_MAX) {
      throw new BadRequestException('El nombre de la plantilla es demasiado largo.');
    }
    const html = input.html.trim();
    if (html.length > HTML_MAX) throw new BadRequestException('La plantilla es demasiado larga.');
    const clean = cleanMailHtml(html);
    if (!hasMailContent(clean)) throw new BadRequestException('Escribí el texto de la plantilla.');
    return { nombre, asunto: (input.asunto ?? '').trim().slice(0, 998), html: clean };
  }

  /** Two templates of one administrator cannot share a name. */
  private async unique<T>(write: () => Promise<T>): Promise<T> {
    try {
      return await write();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Ya tenés una plantilla con ese nombre.');
      }
      throw error;
    }
  }

  /** Written to the administrator's own Business audit log, ids only. */
  private async audit(usuarioId: string, accion: string, entidadId: string) {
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
        entidadAfectada: 'CorreoPlataformaPlantilla',
        entidadId,
      },
    });
  }
}
