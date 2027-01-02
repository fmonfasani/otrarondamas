/** OR-B4-060 stage B — the read-only «Roles y permisos» view (data from GET /memberships/roles). */

import type { StoredRole } from './team';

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

/**
 * OR-B4-084: the catalogue with the Business's stored roles as more columns. The ready-made
 * profiles are not columns, they would be 21 more: they are listed apart (profilesByFamily).
 */
export function withStoredRoles(
  catalog: RoleCatalog,
  roles: readonly StoredRole[],
): RoleCatalog {
  const stored = roles.flatMap((r) => (r.id && !r.familia ? [{ ...r, id: r.id }] : []));
  return {
    ...catalog,
    roles: [...catalog.roles, ...stored.map((r) => ({ rol: r.id, nombre: r.nombre, fijo: false }))],
    areas: catalog.areas.map((area) => ({
      ...area,
      permisos: area.permisos.map((p) => ({
        ...p,
        roles: [...p.roles, ...stored.filter((r) => r.permisos.includes(p.codigo)).map((r) => r.id)],
      })),
    })),
  };
}

/** OR-B4-087: the ready-made profiles by area, each with what it can do in words. */
export function profilesByFamily(catalog: RoleCatalog, roles: readonly StoredRole[]) {
  const profiles = roles.filter((r) => r.familia);
  return [...new Set(profiles.map((r) => r.familia as string))].map((familia) => ({
    familia,
    perfiles: profiles
      .filter((r) => r.familia === familia)
      .map((r) => ({
        codigo: r.codigo,
        nombre: r.nombre,
        descripcion: r.descripcion ?? '',
        areas: catalog.areas
          .map((area) => ({
            nombre: area.nombre,
            permisos: area.permisos
              .filter((p) => r.permisos.includes(p.codigo))
              .map((p) => p.nombre),
          }))
          .filter((area) => area.permisos.length > 0),
      })),
  }));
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
