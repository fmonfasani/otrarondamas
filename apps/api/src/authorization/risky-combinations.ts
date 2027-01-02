import type { Permission } from './canonical-permissions';

/**
 * OR-B4-088 D-PRO-04 A (05b §5) — permissions that are better held by different people. Having them
 * together is not forbidden: whoever gives a combination is warned and writes why.
 */
export interface RiskyCombination {
  id: string;
  permisos: readonly Permission[];
  /** What could go wrong, in the Owner's words. */
  riesgo: string;
}

export const RISKY_COMBINATIONS: readonly RiskyCombination[] = [
  {
    id: 'SOD-01',
    permisos: ['CASH_CLOSE', 'CASH_ADJUST'],
    riesgo: 'puede cerrar la caja y aprobar su propia diferencia',
  },
  {
    id: 'SOD-02',
    permisos: ['SALES_CREATE', 'SALES_CANCEL', 'PAYMENTS_REFUND'],
    riesgo: 'puede vender, anular la venta y devolver la plata',
  },
  {
    id: 'SOD-03',
    permisos: ['PURCHASES_MANAGE', 'INVENTORY_ADJUST'],
    riesgo: 'puede comprar y ajustar el stock de lo que no llegó',
  },
  {
    id: 'SOD-04',
    permisos: ['PRICING_CHANGE', 'SALES_CREATE'],
    riesgo: 'puede cambiar un precio y vender a ese precio',
  },
  {
    id: 'SOD-05',
    permisos: ['COURIER_PAYOUTS', 'DELIVERIES_OWN'],
    riesgo: 'puede repartir y pagarse a sí mismo las entregas',
  },
  {
    id: 'SOD-06',
    permisos: ['RECEIVABLES_MANAGE', 'PAYMENTS_REGISTER'],
    riesgo: 'puede cobrar una deuda y anularla',
  },
];

/** The combinations someone with these permissions holds. */
export function risksOf(permissions: readonly string[]): RiskyCombination[] {
  const held = new Set(permissions);
  return RISKY_COMBINATIONS.filter((risk) => risk.permisos.every((p) => held.has(p)));
}

/** The ones in `after` that none of the `before` sets already had by itself. */
export function risksAdded(
  after: readonly string[],
  ...before: ReadonlyArray<readonly string[]>
): RiskyCombination[] {
  const known = new Set(before.flatMap((set) => risksOf(set).map((risk) => risk.id)));
  return risksOf(after).filter((risk) => !known.has(risk.id));
}
