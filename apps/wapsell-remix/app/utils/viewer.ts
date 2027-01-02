/**
 * Who is looking at the panel, for showing only what they can use (the API decides every call).
 * Since OR-B4-084 a person may hold a role stored for the Business: then its permissions answer,
 * never the name of its base role.
 */
export interface Viewer {
  rol?: string | null;
  /** The stored role, when they were given one. */
  rolNegocio?: { id: string; nombre: string | null } | null;
  /** Everything they hold, from GET /auth/me. */
  permisosRol?: readonly string[];
}

/** A viewer, or only a fixed role's name (nobody else is known). */
export type ViewerLike = Viewer | string | null | undefined;

const viewerOf = (viewer: ViewerLike): Viewer => (typeof viewer === 'string' ? { rol: viewer } : (viewer ?? {}));

/** Whether they can do it: by permission with a stored role, by name with a fixed one. */
export function allows(viewer: ViewerLike, permission: string, roles: readonly string[]): boolean {
  const { rol, rolNegocio, permisosRol } = viewerOf(viewer);
  if (rolNegocio) return permisosRol?.includes(permission) ?? false;
  return roles.includes(rol ?? '');
}

/** The name of their role as the team knows it. */
export function roleName(viewer: Viewer, labels: Record<string, string>): string {
  if (viewer.rolNegocio) return viewer.rolNegocio.nombre ?? 'Rol del negocio';
  return labels[viewer.rol ?? ''] ?? viewer.rol ?? '';
}
