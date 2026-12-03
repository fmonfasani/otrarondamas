/** OR-B4-060 stage B — the read-only «Roles y permisos» view (data from GET /memberships/roles). */

export type Level = 'LEER' | 'ESCRIBIR' | 'MODIFICAR' | 'BORRAR';

export interface RoleCatalog {
  niveles: Level[];
  roles: Array<{ rol: string; nombre: string; fijo: boolean }>;
  proximasPlantillas: string[];
  areas: Array<{
    id: string;
    nombre: string;
    permisos: Array<{
      codigo: string;
      nivel: Level;
      nombre: string;
      sensible: boolean;
      roles: string[];
    }>;
  }>;
  total: number;
}

export const LEVEL_LABELS: Record<Level, string> = {
  LEER: 'Leer',
  ESCRIBIR: 'Escribir',
  MODIFICAR: 'Modificar',
  BORRAR: 'Borrar',
};

/**
 * The highest level a role reaches in an area (null = nothing), for the summary grid.
 * Borrar is always logical (OR-B4-060): cancelling keeps the record.
 */
export function areaLevel(area: RoleCatalog['areas'][number], rol: string): Level | null {
  const order: Level[] = ['LEER', 'ESCRIBIR', 'MODIFICAR', 'BORRAR'];
  let best = -1;
  for (const p of area.permisos) {
    if (p.roles.includes(rol)) best = Math.max(best, order.indexOf(p.nivel));
  }
  return best < 0 ? null : order[best];
}

/** How many of the area's permissions the role has, e.g. «3 de 5». */
export function areaCount(area: RoleCatalog['areas'][number], rol: string) {
  return {
    tiene: area.permisos.filter((p) => p.roles.includes(rol)).length,
    de: area.permisos.length,
  };
}
