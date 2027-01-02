import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import type { INVITABLE_ROLES } from '../invitations/dto/create-invitation.dto';
import { grantRefusal, storedGrantRefusal, type Granter } from './role-grants';

export type AssignableRole = (typeof INVITABLE_ROLES)[number];

/** What someone is given: one of the fixed roles by name, or a role stored for the Business. */
export interface RoleChoice {
  rol?: AssignableRole;
  rolNegocioId?: string;
}

export interface GrantedRole {
  /** The fixed role, or the stored role's base (what is not a permission still follows it). */
  role: AssignableRole;
  rolNegocioId: string | null;
  /** The stored role's name, null for a fixed one. */
  nombre: string | null;
}

/** A RolNegocio row read with ROLE_FOR_GRANT. */
export interface RoleRow {
  id: string;
  codigo: string;
  nombre: string;
  base: string;
  fijo: boolean;
  activo: boolean;
  Permisos: ReadonlyArray<{ permiso: string }>;
}

export const ROLE_FOR_GRANT = {
  id: true,
  codigo: true,
  nombre: true,
  base: true,
  fijo: true,
  activo: true,
  Permisos: { select: { permiso: true } },
} as const;

/**
 * OR-B4-084 — the one place that decides which role is given, for changing a role and for
 * inviting: exactly one of the two, and allowed to whoever gives it. `findRole` looks the stored
 * role up inside the Business only, so one of another Business is not found.
 */
export async function resolveGrant(
  granter: Granter,
  choice: RoleChoice,
  findRole: (id: string) => Promise<RoleRow | null>,
): Promise<GrantedRole> {
  if (Boolean(choice.rol) === Boolean(choice.rolNegocioId)) {
    throw new BadRequestException('Elegí un rol');
  }
  if (choice.rol) {
    const refusal = grantRefusal(granter, choice.rol);
    if (refusal) throw new ForbiddenException(refusal);
    return { role: choice.rol, rolNegocioId: null, nombre: null };
  }
  const row = await findRole(choice.rolNegocioId);
  if (!row) throw new NotFoundException('Ese rol no existe en este negocio');
  const refusal = storedGrantRefusal(granter, {
    ...row,
    permisos: row.Permisos.map((p) => p.permiso),
  });
  if (refusal) throw new ForbiddenException(refusal);
  return { role: row.base as AssignableRole, rolNegocioId: row.id, nombre: row.nombre };
}
