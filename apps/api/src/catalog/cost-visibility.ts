import { hasCanonicalPermission, type RoleHolder } from '../authorization/canonical-permissions';

/**
 * SSD-SRC-001 D-SRC-05 A (Owner, 2026-12-30): what a product costs is for whoever sees the
 * purchases (PURCHASES_VIEW: Owner, Admin and Gestor de Stock). The Vendedor gets the product
 * without these fields. The suggested price goes too: it gives the cost away.
 */
export const COST_FIELDS = ['costo', 'costoPromedio', 'precioSugerido', 'costoUnitario'] as const;
export type CostField = (typeof COST_FIELDS)[number];

export const canSeeCost = (holder: RoleHolder): boolean =>
  hasCanonicalPermission(holder, 'PURCHASES_VIEW');

/** The same row without its cost fields, unless the role may see them. */
export function hideCost<T extends object>(row: T, visible: boolean): T | Omit<T, CostField> {
  if (visible) return row;
  return Object.fromEntries(
    Object.entries(row).filter(([key]) => !(COST_FIELDS as readonly string[]).includes(key)),
  ) as Omit<T, CostField>;
}
