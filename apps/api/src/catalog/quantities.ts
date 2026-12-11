import { UnidadBase } from '@prisma/client';

/**
 * F1 (Owner 2026-12-11, D8): what a quantity may look like by unit. Weight, volume and length
 * take up to 3 decimals (grams, millilitres, millimetres); units, packs and boxes are whole.
 */
const MEASURED: ReadonlySet<UnidadBase> = new Set<UnidadBase>(['KILOGRAMO', 'LITRO', 'METRO']);
export const MAX_DECIMALS_MEASURED = 3;

export function isMeasured(unit: UnidadBase): boolean {
  return MEASURED.has(unit);
}

/** Decimal places of a number as people write it (1.25 → 2); NaN-safe. */
export function decimalPlaces(value: number): number {
  if (!Number.isFinite(value)) return Infinity;
  const text = value.toString();
  if (text.includes('e-')) return Number(text.split('e-')[1]);
  return text.split('.')[1]?.length ?? 0;
}

/** Why a quantity does not fit the unit, in words; null when it does. */
export function quantityProblem(unit: UnidadBase, value: number): string | null {
  if (!Number.isFinite(value) || value <= 0) return 'La cantidad tiene que ser mayor a cero.';
  if (isMeasured(unit)) {
    return decimalPlaces(value) > MAX_DECIMALS_MEASURED
      ? 'Se aceptan hasta 3 decimales (gramos, mililitros o milímetros).'
      : null;
  }
  return Number.isInteger(value) ? null : 'Esta unidad se cuenta en números enteros.';
}
