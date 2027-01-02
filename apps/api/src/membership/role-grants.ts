/**
 * OR-B4-060 C2 (Owner 2026-12-03) — who may give a role to someone, by inviting them or by
 * changing their role. One rule for both paths:
 *  - the Owner gives any of today's roles except Owner;
 *  - an Administrador only when the Owner let them (Membership.asignaRoles), and only lesser roles:
 *    never Administrador nor Owner;
 *  - nobody else.
 * OR-B4-084 (Owner 2027-01-01): a role stored for the Business (the 3 new templates and the ones
 * designed for it) can be given too, and then its own permissions decide. An Administrador never
 * gives one that manages the team nor one holding something they do not hold themselves.
 */
import {
  ROLES,
  ROLE_PERMISSIONS,
  permissionsOf,
  type Role,
  type RoleHolder,
} from '../authorization/canonical-permissions';

export const LESSER_ROLES = ['VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR'] as const;

export interface Granter extends RoleHolder {
  asignaRoles: boolean;
}

/** Why `actor` may not give `role`; null when they may. */
export function grantRefusal(actor: Granter, role: string): string | null {
  if (role === 'OWNER') return 'El rol de Owner no se asigna desde el equipo';
  if (role !== 'ADMIN' && !(LESSER_ROLES as readonly string[]).includes(role)) {
    return 'Ese rol no existe';
  }
  if (actor.role === 'OWNER') return null;
  if (actor.role !== 'ADMIN') return 'Tu rol no permite asignar roles';
  if (!actor.asignaRoles) return 'El Owner todavía no te habilitó para asignar roles';
  if (!(LESSER_ROLES as readonly string[]).includes(role)) {
    return 'Solo el Owner da el rol de Administrador';
  }
  return exceeds(actor, ROLE_PERMISSIONS[role as Role]);
}

/** A role of the Business, as it is checked before giving it. */
export interface StoredRole {
  codigo: string;
  base: string;
  fijo: boolean;
  activo: boolean;
  permisos: readonly string[];
}

/**
 * Whether a stored role is one a person can be given: active, never the Owner's, and not one of
 * the five roles the fixed matrix still decides (D-PRO-01: those are given by name).
 */
export function isAssignable(role: StoredRole): boolean {
  return (
    role.activo &&
    !role.fijo &&
    role.base !== 'OWNER' &&
    !(ROLES as readonly string[]).includes(role.codigo)
  );
}

/** Whether holding this role means managing the team: only the Owner gives or takes it. */
export function managesTeam(holder: RoleHolder): boolean {
  return holder.role === 'ADMIN' || (holder.storedPermissions ?? []).includes('USERS_MANAGE');
}

/** Why `actor` may not give this stored role; null when they may. */
export function storedGrantRefusal(actor: Granter, role: StoredRole): string | null {
  if (!isAssignable(role)) return 'Ese rol no se puede asignar';
  // The base role goes through the same rule as giving it by name.
  const refusal = grantRefusal({ ...actor, storedPermissions: null }, role.base);
  if (refusal || actor.role === 'OWNER') return refusal;
  if (managesTeam({ role: role.base, storedPermissions: role.permisos })) {
    return 'Solo el Owner da un rol que gestiona el equipo';
  }
  return exceeds(actor, role.permisos);
}

function exceeds(actor: Granter, permissions: readonly string[]): string | null {
  const own = new Set(permissionsOf(actor));
  return permissions.every((permission) => own.has(permission))
    ? null
    : 'Ese rol puede hacer cosas que el tuyo no: lo da el Owner';
}

/** The roles `actor` may give, for the panel's choices. */
export function grantableRoles(actor: Granter, candidates: readonly string[]) {
  return candidates.filter((role) => grantRefusal(actor, role) === null);
}
