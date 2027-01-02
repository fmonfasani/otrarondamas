/**
 * F2a (Mercadería ERP, Owner 2026-12-11) — the categories screen: each category with its
 * subcategories and how many active products each one has. /catalogo/jerarquia?inactivas=true
 * also returns the deactivated ones, with their `activo` flag.
 */
interface Level {
  id: string;
  nombre: string;
  activo: boolean;
}
export interface CategoryHierarchy {
  familias: Level[];
  subfamilias: Array<Level & { familiaId: string }>;
}

/** GET /catalogo/jerarquia/buscar (SSD-SRC-001 stage 2). */
export interface CategoryRow extends Level {
  productos: number;
  /** Its place in the Business's own order, from 0, whatever the filters. */
  lugar: number;
  subcategorias: Array<Level & { productos: number }>;
}

/** Where products or subcategories can go: every active category, whatever the list is showing. */
export function destinationsOf(hierarchy: CategoryHierarchy) {
  const categories = hierarchy.familias.filter((c) => c.activo).map(({ id, nombre }) => ({ id, nombre }));
  return {
    categories,
    subcategories: categories.flatMap((c) =>
      hierarchy.subfamilias.filter((s) => s.activo && s.familiaId === c.id).map((s) => ({ id: s.id, label: `${c.nombre} › ${s.nombre}` })),
    ),
  };
}
