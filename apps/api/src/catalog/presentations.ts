import { Prisma } from '@prisma/client';
import { quantityProblem } from './quantities';

/**
 * F1 (Owner 2026-12-11): a presentation's price follows the product — unit price × how many units
 * it holds, rounded to cents — unless the Owner fixed it by hand. The unit price already follows
 * the cost through the price suggestion (D10), so the presentation follows the cost too.
 */
export function calculatedPrice(unitPrice: Prisma.Decimal.Value, factor: Prisma.Decimal.Value) {
  return new Prisma.Decimal(unitPrice)
    .times(factor)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

export function presentationPrice(
  unitPrice: Prisma.Decimal.Value,
  presentation: {
    factorConversion: Prisma.Decimal.Value;
    precioManual: Prisma.Decimal.Value | null;
  },
) {
  const calculado = calculatedPrice(unitPrice, presentation.factorConversion);
  // A manual price is charged per base unit (see unitListPrice): show exactly what is charged.
  const precio =
    presentation.precioManual === null
      ? calculado
      : unitListPrice(unitPrice, presentation).times(presentation.factorConversion);
  return { precio: precio.toFixed(2), precioCalculado: calculado.toFixed(2) };
}

/**
 * F1c — the list price of one base unit when it is sold in this presentation: the product's
 * price, or the Owner's manual price split per unit (rounded to cents, so the line total —
 * unit price × base quantity — is what the customer saw: $1.000 for a pack x6 sells at
 * $166,67 × 6 = $1.000,02).
 */
export function unitListPrice(
  productPrice: Prisma.Decimal.Value,
  presentation: {
    factorConversion: Prisma.Decimal.Value;
    precioManual: Prisma.Decimal.Value | null;
  } | null,
): Prisma.Decimal {
  if (!presentation || presentation.precioManual === null) return new Prisma.Decimal(productPrice);
  return new Prisma.Decimal(presentation.precioManual)
    .dividedBy(presentation.factorConversion)
    .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
}

/**
 * F1c — a line as the customer asks for it («2 packs x6») in base units (12), checked against the
 * unit rules: presentations are counted whole; the base unit takes whole numbers or, for kilos,
 * litres and metres, up to 3 decimals. Returns the problem in words instead when it does not fit.
 */
export function lineInBaseUnits(
  unit: import('@prisma/client').UnidadBase,
  cantidad: number,
  factor: Prisma.Decimal.Value | null,
): { cantidad: number; factor: number } | { problem: string } {
  if (factor === null) {
    const problem = quantityProblem(unit, cantidad);
    return problem ? { problem } : { cantidad, factor: 1 };
  }
  if (!Number.isInteger(cantidad) || cantidad <= 0) {
    return { problem: 'Las presentaciones se piden en números enteros.' };
  }
  const f = new Prisma.Decimal(factor);
  return { cantidad: f.times(cantidad).toNumber(), factor: f.toNumber() };
}

/**
 * F1c — how a line reads to people: «Gaseosa · Pack x6», 2 (packs), instead of 12 bottles. Lines
 * without a presentation read as before.
 */
export function soldAs(item: {
  cantidad: Prisma.Decimal.Value;
  factor?: Prisma.Decimal.Value | null;
  Producto: { nombre: string };
  Presentacion?: { nombre: string } | null;
}): { producto: string; cantidad: number } {
  if (!item.Presentacion)
    return { producto: item.Producto.nombre, cantidad: Number(item.cantidad) };
  return {
    producto: `${item.Producto.nombre} · ${item.Presentacion.nombre}`,
    cantidad: new Prisma.Decimal(item.cantidad).dividedBy(item.factor ?? 1).toNumber(),
  };
}
