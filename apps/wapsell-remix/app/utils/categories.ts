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

export interface SubcategoryRow extends Level {
  productos: number;
}
export interface CategoryRow extends Level {
  productos: number;
  subcategorias: SubcategoryRow[];
}

/**
 * In the business's own order (F1d: the API sends manual order, then name); counts only active
 * products.
 */
export function categoryRows(
  hierarchy: CategoryHierarchy,
  products: Array<{ subfamiliaId: string; activo: boolean }>,
): CategoryRow[] {
  const perSub = new Map<string, number>();
  for (const p of products) {
    if (p.activo) perSub.set(p.subfamiliaId, (perSub.get(p.subfamiliaId) ?? 0) + 1);
  }
  return hierarchy.familias.map((family) => {
    const subcategorias = hierarchy.subfamilias
      .filter((s) => s.familiaId === family.id)
      .map((s) => ({ id: s.id, nombre: s.nombre, activo: s.activo, productos: perSub.get(s.id) ?? 0 }));
    return {
      id: family.id,
      nombre: family.nombre,
      activo: family.activo,
      productos: subcategorias.reduce((sum, s) => sum + s.productos, 0),
      subcategorias,
    };
  });
}
