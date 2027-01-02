/**
 * Who is looking at the panel, for showing only what they can use (the API decides every call).
 * Since OR-B4-084 a person may hold a role stored for the Business: then its permissions answer,
 * never the name of its base role.
 */
export interface Viewer {
  rol?: string | null;
  /** The stored role, when they were given one. */
  rolNegocio?: { id: string; nombre: string | null } | null;
  /** OR-B4-088: the profiles added to their role that count today. */
  perfiles?: ReadonlyArray<{ id: string; nombre: string; hasta: string | null }>;
  /** Everything they hold, from GET /auth/me. */
  permisosRol?: readonly string[];
}

/** A viewer, or only a fixed role's name (nobody else is known). */
export type ViewerLike = Viewer | string | null | undefined;

const viewerOf = (viewer: ViewerLike): Viewer => (typeof viewer === 'string' ? { rol: viewer } : (viewer ?? {}));

/** Whether their permissions answer (a stored role or an added profile), not a fixed role's name. */
export const byPermission = (viewer: Viewer): boolean => Boolean(viewer.rolNegocio) || Boolean(viewer.perfiles?.length);

/** Whether they can do it: by permission with a stored role or added profiles, by name with a fixed one. */
export function allows(viewer: ViewerLike, permission: string, roles: readonly string[]): boolean {
  const who = viewerOf(viewer);
  const { rol, permisosRol } = who;
  if (byPermission(who)) return permisosRol?.includes(permission) ?? false;
  return roles.includes(rol ?? '');
}

/** The name of their role as the team knows it. */
export function roleName(viewer: Viewer, labels: Record<string, string>): string {
  const main = viewer.rolNegocio
    ? (viewer.rolNegocio.nombre ?? 'Rol del negocio')
    : (labels[viewer.rol ?? ''] ?? viewer.rol ?? '');
  return [main, ...(viewer.perfiles ?? []).map((p) => p.nombre)].join(' + ');
}
