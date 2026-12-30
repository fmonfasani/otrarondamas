import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DEFAULT_WEB_APP_URL } from '../../auth/password-reset.service';
import { businessWebUrl } from '../../common/web-sites';
import { PlatformMailService } from '../../platform-mail/platform-mail.service';
import { PrismaService } from '../../prisma/prisma.service';
import { MODULES, type Funcion, type Modulo } from './feature-registry';
import { PlatformUsageService } from './platform-usage.service';

/** The fixed guide of a función (D-PLT-USO-01 B): always the same words, only the names change. */
export function guideMail(input: {
  owner: string;
  negocio: string;
  modulo: string;
  funcion: string;
  url: string;
}) {
  const greeting = input.owner.trim() ? `Hola ${input.owner.trim()}:` : 'Hola:';
  return {
    asunto: `Cómo usar ${input.funcion} en Wapsell`,
    cuerpo: [
      greeting,
      '',
      `Te escribimos desde Wapsell porque en los últimos 30 días ${input.negocio} no usó ${input.funcion}, y tu plan la incluye.`,
      '',
      `La encontrás en el panel, en ${input.modulo} → ${input.funcion}:`,
      input.url,
      '',
      'Si tenés dudas o querés que te mostremos cómo usarla, respondé este correo.',
    ].join('\n'),
  };
}

/** The función and its módulo, by the función's key. */
function findFunction(clave: string): { modulo: Modulo; funcion: Funcion } | undefined {
  for (const modulo of MODULES)
    for (const funcion of modulo.funciones)
      if (funcion.clave === clave) return { modulo, funcion };
  return undefined;
}

/**
 * PLAN-PLT-USO-002 fase 5 (D-PLT-USO-01 B, Owner 2026-12-30): from a función a Business has in its
 * plan and did not use in 30 days, Plataforma prepares the fixed guide for the Business's Owner as
 * a DRAFT in the administrator's own mailbox (SSD-MAIL-001). Nothing is sent here: the
 * administrator reads it in Correo and sends it from there, and the mail is audited when it goes
 * out (PLATFORM_MAIL_SEND). Preparing it is written to the Business's audit log.
 */
@Injectable()
export class UsageGuideService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly usage: PlatformUsageService,
    private readonly mail: PlatformMailService,
  ) {}

  async prepare(
    adminId: string,
    businessId: string,
    funcionClave: string,
    buzonId?: string,
    now = new Date(),
  ) {
    const found = findFunction(funcionClave);
    if (!found) throw new NotFoundException('Esa función no existe.');
    if (found.funcion.ruta.startsWith('#'))
      throw new BadRequestException('Esa función no tiene una pantalla en el panel.');
    const business = await this.prisma.empresa.findFirst({
      where: { id: businessId, interno: false },
      select: { nombre: true },
    });
    if (!business) throw new NotFoundException('Negocio no encontrado');
    const profile = await this.usage.businessProfile(businessId, 30, undefined, now);
    if (!profile.sinUsar.some((f) => f.clave === funcionClave))
      throw new ConflictException('Ese negocio ya usa esa función, o su plan no la incluye.');
    const owner = await this.prisma.membership.findFirst({
      where: { businessId, role: 'OWNER', status: 'ACTIVE' },
      orderBy: { createdAt: 'asc' },
      select: { User: { select: { nombre: true, email: true } } },
    });
    const to = owner?.User.email.trim();
    if (!to) throw new ConflictException('El negocio no tiene un Owner con correo.');
    const mailbox = await this.mailbox(adminId, buzonId);
    const base = businessWebUrl(process.env.WEB_APP_URL || DEFAULT_WEB_APP_URL);
    const { asunto, cuerpo } = guideMail({
      owner: owner?.User.nombre ?? '',
      negocio: business.nombre,
      modulo: found.modulo.nombre,
      funcion: found.funcion.nombre,
      url: `${base}/panel${found.funcion.ruta}`,
    });
    const draft = await this.mail.compose(adminId, mailbox, {
      para: to,
      asunto,
      cuerpo,
      modo: 'borrador',
    });
    await this.prisma.auditLog.create({
      data: {
        businessId,
        usuarioId: adminId,
        accion: 'PLATFORM_GUIA_PREPARADA',
        entidadAfectada: 'CorreoPlataformaMensaje',
        entidadId: draft.id,
        valoresPosteriores: { funcion: funcionClave, para: to },
      },
    });
    return { mensajeId: draft.id, para: to };
  }

  /** The mailbox to write from: the one asked for, or the administrator's only active one. */
  private async mailbox(adminId: string, buzonId?: string) {
    if (buzonId) return buzonId;
    const mine = await this.prisma.correoPlataformaBuzon.findMany({
      where: { usuarioId: adminId, activo: true },
      select: { id: true },
      take: 2,
    });
    if (mine.length === 0) throw new ConflictException('Primero creá tu buzón en Correo.');
    if (mine.length > 1) throw new BadRequestException('Elegí desde qué buzón mandarla.');
    return mine[0].id;
  }
}
