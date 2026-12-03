/**
 * OR-B4-060 C2 (Owner 2026-12-03) — who may give a role to someone, by inviting them or by
 * changing their role. One rule for both paths:
 *  - the Owner gives any of today's roles except Owner;
 *  - an Administrador only when the Owner let them (Membership.asignaRoles), and only lesser roles:
 *    never Administrador nor Owner;
 *  - nobody else.
 * The 3 new templates (Encargado de local, Cajero, Gerente de compras) are not assignable until the
 * switch-on: until then the current matrix decides and they would not mean what they say.
 */
export const LESSER_ROLES = ['VENDEDOR', 'GESTOR_DE_STOCK', 'REPARTIDOR'] as const;

export interface Granter {
  role: string;
  asignaRoles: boolean;
}

/** Why `actor` may not give `role`; null when they may. */
export function grantRefusal(actor: Granter, role: string): string | null {
  if (role === 'OWNER') return 'El rol de Owner no se asigna desde el equipo';
  if (role !== 'ADMIN' && !(LESSER_ROLES as readonly string[]).includes(role)) {
    return 'Ese rol va a estar disponible con el encendido de los roles nuevos';
  }
  if (actor.role === 'OWNER') return null;
  if (actor.role !== 'ADMIN') return 'Tu rol no permite asignar roles';
  if (!actor.asignaRoles) return 'El Owner todavía no te habilitó para asignar roles';
  if (!(LESSER_ROLES as readonly string[]).includes(role)) {
    return 'Solo el Owner da el rol de Administrador';
  }
  return null;
}

/** The roles `actor` may give, for the panel's choices. */
export function grantableRoles(actor: Granter, candidates: readonly string[]) {
  return candidates.filter((role) => grantRefusal(actor, role) === null);
}
