import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { PlanWapsell, PrismaClient } from '@prisma/client';
import { ROLE_PERMISSIONS } from '../authorization/canonical-permissions';
import { createTemplateRows } from '../authorization/business-roles';
import { planOffers, profileOf, type RoleProfile } from '../authorization/role-library';
import type { INVITABLE_ROLES } from '../invitations/dto/create-invitation.dto';
import { grantRefusal, storedGrantRefusal, type Granter, type StoredRole } from './role-grants';

export type AssignableRole = (typeof INVITABLE_ROLES)[number];

/**
 * What someone is given: one of the fixed roles by name, a role stored for the Business, or a
 * ready-made profile by its code.
 */
export interface RoleChoice {
  rol?: AssignableRole;
  rolNegocioId?: string;
  /** OR-B4-087: the code of a ready-made profile the Business has not used yet. */
  perfil?: string;
}

export interface GrantedRole {
  /** The fixed role, or the stored role's base (what is not a permission still follows it). */
  role: AssignableRole;
  rolNegocioId: string | null;
  /** The stored role's name, null for a fixed one. */
  nombre: string | null;
  permisos: readonly string[];
}

/** A RolNegocio row read with ROLE_FOR_GRANT. */
export interface RoleRow {
  id: string;
  codigo: string;
  nombre: string;
  descripcion: string | null;
  base: string;
  plantilla: boolean;
  fijo: boolean;
  activo: boolean;
  Permisos: ReadonlyArray<{ permiso: string }>;
}

export const ROLE_FOR_GRANT = {
  id: true,
  codigo: true,
  nombre: true,
  descripcion: true,
  base: true,
  plantilla: true,
  fijo: true,
  activo: true,
  Permisos: { select: { permiso: true } },
} as const;

/** Where the roles of one Business are read and, for a ready-made profile, created. */
export interface RoleSource {
  plan(): Promise<PlanWapsell | null>;
  byId(id: string): Promise<RoleRow | null>;
  byCode(codigo: string): Promise<RoleRow | null>;
  /** Creates the profile's row, or keeps the one that exists, and returns it. */
  create(profile: RoleProfile): Promise<RoleRow | null>;
}

/** The source over a client; every read names the Business, whatever client it is. */
export function roleSource(client: unknown, businessId: string): RoleSource {
  const db = client as PrismaClient;
  const find = (where: { id: string } | { codigo: string }) =>
    db.rolNegocio.findFirst({ where: { ...where, businessId }, select: ROLE_FOR_GRANT });
  return {
    plan: async () =>
      (await db.empresa.findUnique({ where: { id: businessId }, select: { plan: true } }))?.plan ??
      null,
    byId: (id) => find({ id }),
    byCode: (codigo) => find({ codigo }),
    create: async (profile) => {
      await db.$transaction((tx) => createTemplateRows(tx, businessId, [profile]));
      return find({ codigo: profile.codigo });
    },
  };
}

const PLAN_REFUSAL =
  'Ese perfil viene desde el plan Cadena. Para usarlo, pedí un cambio de plan desde Pedidos a Wapsell.';

/**
 * OR-B4-084 — the one place that decides which role is given, for changing a role and for
 * inviting: exactly one of the three, and allowed to whoever gives it. A stored role is looked up
 * inside the Business only, so one of another Business is not found.
 */
export async function resolveGrant(
  granter: Granter,
  choice: RoleChoice,
  source: RoleSource,
): Promise<GrantedRole> {
  if ([choice.rol, choice.rolNegocioId, choice.perfil].filter(Boolean).length !== 1) {
    throw new BadRequestException('Elegí un rol');
  }
  if (choice.rol) {
    const refusal = grantRefusal(granter, choice.rol);
    if (refusal) throw new ForbiddenException(refusal);
    return {
      role: choice.rol,
      rolNegocioId: null,
      nombre: null,
      permisos: ROLE_PERMISSIONS[choice.rol],
    };
  }
  const row = choice.perfil
    ? await profileRow(granter, choice.perfil, source)
    : await source.byId(choice.rolNegocioId);
  if (!row) throw new NotFoundException('Ese rol no existe en este negocio');
  const stored = asStored(row);
  await assertGrantable(granter, stored, source);
  return {
    role: row.base as AssignableRole,
    rolNegocioId: row.id,
    nombre: row.nombre,
    permisos: stored.permisos,
  };
}

/**
 * OR-B4-088 D-PRO-03 A — the profile added to someone's main role, under the same rules as giving
 * it as the main one. A fixed role is added through its row in the Business; the Administrador
 * (and the Owner) already hold everything the others do, so they are never added.
 */
export async function resolveAddedProfile(
  granter: Granter,
  choice: RoleChoice,
  source: RoleSource,
): Promise<{ rolId: string; codigo: string | null; nombre: string; permisos: readonly string[] }> {
  if (choice.rol === 'ADMIN') {
    throw new BadRequestException('El Administrador ya incluye al resto: dalo como rol principal');
  }
  const granted = await resolveGrant(granter, choice, source);
  if (granted.rolNegocioId) {
    return {
      rolId: granted.rolNegocioId,
      codigo: null,
      nombre: granted.nombre ?? '',
      permisos: granted.permisos,
    };
  }
  const row = await source.byCode(granted.role);
  if (!row?.activo) throw new NotFoundException('Ese rol no existe en este negocio');
  return { rolId: row.id, codigo: row.codigo, nombre: row.nombre, permisos: granted.permisos };
}

const asStored = (row: RoleRow) => ({ ...row, permisos: row.Permisos.map((p) => p.permiso) });

/** The row of a ready-made profile; it is created only once it is known that it can be given. */
async function profileRow(granter: Granter, codigo: string, source: RoleSource) {
  const profile = profileOf(codigo);
  if (!profile) return null;
  const existing = await source.byCode(codigo);
  if (existing) return existing;
  await assertGrantable(granter, { ...profile, plantilla: true, activo: true }, source);
  return source.create(profile);
}

async function assertGrantable(
  granter: Granter,
  role: StoredRole & { plantilla: boolean },
  source: RoleSource,
) {
  const refusal = storedGrantRefusal(granter, role);
  if (refusal) throw new ForbiddenException(refusal);
  if (role.plantilla && profileOf(role.codigo) && !planOffers(await source.plan(), role)) {
    throw new ForbiddenException(PLAN_REFUSAL);
  }
}
