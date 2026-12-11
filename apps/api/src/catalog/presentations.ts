import { Prisma } from '@prisma/client';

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
  const precio =
    presentation.precioManual === null ? calculado : new Prisma.Decimal(presentation.precioManual);
  return { precio: precio.toFixed(2), precioCalculado: calculado.toFixed(2) };
}
