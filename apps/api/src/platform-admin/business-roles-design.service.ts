import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { isPermission } from '../authorization/canonical-permissions';
import { AREAS, LEVELS } from '../authorization/role-catalog';
import { ROLE_LIBRARY } from '../authorization/role-library';
import { ROLE_TEMPLATES } from '../authorization/role-templates';

/** A designed role may behave as these (never Owner). */
export const DESIGN_BASES = ['ADMIN', 'VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR'] as const;
const TEMPLATE_CODES = new Set([...ROLE_TEMPLATES, ...ROLE_LIBRARY].map((t) => t.codigo));

/** Validates a permission set for a designed role: catalogue only, no platform ones, no repeats. */
export function cleanPermissions(permisos: readonly string[]) {
  const unique = [...new Set(permisos)];
  const invalid = unique.filter((p) => !isPermission(p) || p.startsWith('PLATFORM_'));
  if (invalid.length) {
    throw new BadRequestException(`Permisos que no existen: ${invalid.join(', ')}`);
  }
  return unique;
}

/** A code from the name: «Cajero sábado» → CAJERO_SABADO. */
export function codeFor(nombre: string) {
  return (
    nombre
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 40) || 'ROL'
  );
}

/**
 * OR-B4-060 C3b (Owner 2026-12-03: «the Owner assigns, Wapsell designs») — the Wapsell team
 * designs a Business's roles from the platform admin. It works inside that Business (scoped
 * client + RLS). OR-B4-084: a change applies at once to whoever holds that role; the five roles
 * given by name still follow the fixed matrix, and for them the shadow shows the differences.
 */
@Injectable()
export class BusinessRolesDesignService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async list(businessId: string) {
    const roles = await this.prismaFactory.forCompany(businessId).rolNegocio.findMany({
      orderBy: [{ plantilla: 'desc' }, { createdAt: 'asc' }],
      select: {
        id: true,
        codigo: true,
        nombre: true,
        base: true,
        plantilla: true,
        fijo: true,
        activo: true,
        bajaAt: true,
        Permisos: { select: { permiso: true } },
      },
    });
    return {
      niveles: LEVELS,
      areas: AREAS.map((a) => ({
        id: a.id,
        nombre: a.label,
        permisos: a.permissions.map(([codigo, nivel, nombre]) => ({ codigo, nivel, nombre })),
      })),
      bases: DESIGN_BASES,
      roles: roles.map(({ Permisos, ...r }) => ({
        ...r,
        permisos: Permisos.map((p) => p.permiso),
      })),
    };
  }

  /** A new role for this Business, starting from another role's permissions or a given set. */
  async create(
    businessId: string,
    input: { nombre: string; base: string; permisos?: string[]; copiarDe?: string },
    actor: { id: string; nombre: string },
  ) {
    if (!(DESIGN_BASES as readonly string[]).includes(input.base)) {
      throw new BadRequestException(
        'El rol tiene que comportarse como Administrador, Vendedor, Gestor de stock o Repartidor',
      );
    }
    const db = this.prismaFactory.forCompany(businessId);
    let permisos = input.permisos ?? [];
    if (input.copiarDe) {
      const source = await db.rolNegocio.findFirst({
        where: { id: input.copiarDe },
        select: { fijo: true, Permisos: { select: { permiso: true } } },
      });
      if (!source) throw new NotFoundException('El rol a copiar no existe');
      if (source.fijo) throw new ForbiddenException('El rol del Owner no se copia');
      permisos = source.Permisos.map((p) => p.permiso);
    }
    const clean = cleanPermissions(permisos);
    const nombre = input.nombre.trim();
    const codigo = codeFor(nombre);
    if (TEMPLATE_CODES.has(codigo)) {
      throw new ConflictException('Ese nombre es de una plantilla; elegí otro');
    }
    return db.$transaction(async (tx) => {
      const taken = await tx.rolNegocio.findFirst({ where: { codigo }, select: { id: true } });
      if (taken) throw new ConflictException('Ya hay un rol con ese nombre en este negocio');
      const rol = await tx.rolNegocio.create({
        data: {
          businessId,
          codigo,
          nombre,
          base: input.base as (typeof DESIGN_BASES)[number],
          plantilla: false,
          fijo: false,
        },
      });
      await tx.rolNegocioPermiso.createMany({
        data: clean.map((permiso) => ({ businessId, rolId: rol.id, permiso })),
      });
      await this.audit(tx, businessId, actor, 'PLATFORM_ROL_DISENADO', rol.id, null, {
        nombre,
        base: input.base,
        permisos: clean,
      });
      return { ...rol, permisos: clean };
    });
  }

  /** Replaces a role's name and permissions (never the Owner's). */
  async update(
    businessId: string,
    rolId: string,
    input: { nombre?: string; permisos: string[] },
    actor: { id: string; nombre: string },
  ) {
    const db = this.prismaFactory.forCompany(businessId);
    const rol = await this.editable(db, rolId);
    const clean = cleanPermissions(input.permisos);
    const before = rol.Permisos.map((p) => p.permiso);
    const nombre = input.nombre?.trim() || rol.nombre;
    return db.$transaction(async (tx) => {
      await tx.rolNegocio.update({ where: { id: rol.id }, data: { nombre } });
      await tx.rolNegocioPermiso.deleteMany({ where: { rolId: rol.id } });
      await tx.rolNegocioPermiso.createMany({
        data: clean.map((permiso) => ({ businessId, rolId: rol.id, permiso })),
      });
      await this.audit(
        tx,
        businessId,
        actor,
        'PLATFORM_ROL_DISENADO',
        rol.id,
        { nombre: rol.nombre, permisos: before },
        { nombre, permisos: clean },
      );
      return { id: rol.id, nombre, permisos: clean };
    });
  }

  /** Logical removal of a role designed on request (the templates of today's roles stay). */
  async remove(businessId: string, rolId: string, actor: { id: string; nombre: string }) {
    const db = this.prismaFactory.forCompany(businessId);
    const rol = await this.editable(db, rolId);
    if (rol.plantilla) {
      throw new ConflictException('Las plantillas no se dan de baja: editá sus permisos');
    }
    if (!rol.activo) throw new ConflictException('Ese rol ya está dado de baja');
    return db.$transaction(async (tx) => {
      // OR-B4-084: whoever holds it would be left with no permissions at all.
      const [people, added, invited] = await Promise.all([
        tx.membership.count({
          where: { businessId, rolNegocioId: rol.id, status: { not: 'INACTIVE' } },
        }),
        tx.membershipPerfil.count({
          where: {
            businessId,
            rolId: rol.id,
            bajaAt: null,
            OR: [{ hasta: null }, { hasta: { gt: new Date() } }],
          },
        }),
        tx.invitacion.count({
          where: { businessId, rolNegocioId: rol.id, usadaEn: null, expiraEn: { gt: new Date() } },
        }),
      ]);
      if (people + added + invited > 0) {
        throw new ConflictException(
          'Ese rol lo tiene gente del equipo o una invitación pendiente: cambiales el rol antes',
        );
      }
      await tx.rolNegocio.update({
        where: { id: rol.id },
        data: { activo: false, bajaAt: new Date() },
      });
      await this.audit(
        tx,
        businessId,
        actor,
        'PLATFORM_ROL_BAJA',
        rol.id,
        { nombre: rol.nombre },
        {
          activo: false,
        },
      );
      return { id: rol.id, activo: false };
    });
  }

  private async editable(db: ReturnType<CompanyScopedPrismaService['forCompany']>, rolId: string) {
    const rol = await db.rolNegocio.findFirst({
      where: { id: rolId },
      select: {
        id: true,
        nombre: true,
        fijo: true,
        plantilla: true,
        activo: true,
        Permisos: { select: { permiso: true } },
      },
    });
    if (!rol) throw new NotFoundException('Rol no encontrado en este negocio');
    if (rol.fijo) throw new ForbiddenException('El rol del Owner no se edita');
    return rol;
  }

  /** In the Business's own audit log, so its Owner sees what Wapsell changed (and who). */
  private audit(
    tx: { auditLog: { create: (args: never) => Promise<unknown> } },
    businessId: string,
    actor: { id: string; nombre: string },
    accion: string,
    entidadId: string,
    antes: Record<string, unknown> | null,
    despues: Record<string, unknown>,
  ) {
    return tx.auditLog.create({
      data: {
        businessId: businessId,
        usuarioId: actor.id,
        accion,
        entidadAfectada: 'RolNegocio',
        entidadId,
        valoresAnteriores: antes ?? undefined,
        valoresPosteriores: { ...despues, atendidoPor: actor.nombre },
      },
    } as never);
  }
}
