import type { UnidadBase } from '@prisma/client';
import { isMeasured } from '../catalog/quantities';

/** Whether a line of the cart can be bought today. */
export type CartLineState = 'OK' | 'SIN_STOCK' | 'NO_SE_VENDE';

type Line = {
  productoId: string;
  presentacionId: string | null;
  unidadBase: UnidadBase;
  /** How many, as sold: packs when the line is a pack. */
  cantidad: number;
  /** Base units in one. */
  factor: number;
  /** Base units of the product left, shared by all its lines. */
  stock: number;
  /** The business still sells it. */
  sold: boolean;
};

/** Sums of decimals leave tails (0,1 + 0,2); stock has 4 decimals at most. */
const clean = (n: number) => Math.round(n * 10_000) / 10_000;

/** What is weighed or measured is sold in parts (up to 3 decimals); the rest, whole. */
const asSold = (line: Line) =>
  !line.presentacionId && isMeasured(line.unidadBase)
    ? line.cantidad
    : Math.max(1, Math.trunc(line.cantidad));

/**
 * OR-B4-063 — the lines of a cart against what is left. Earlier lines go first (a bottle and a pack
 * draw on the same stock) and a quantity over what is left comes down to it. A line that does not
 * fit at all keeps the quantity asked and says why, so nothing leaves the cart by itself.
 */
export function fitToStock(
  lines: readonly Line[],
): Array<{ cantidad: number; estado: CartLineState }> {
  const used = new Map<string, number>();
  return lines.map((line) => {
    const wanted = asSold(line);
    if (!line.sold) return { cantidad: wanted, estado: 'NO_SE_VENDE' };
    const taken = used.get(line.productoId) ?? 0;
    const left = clean((line.stock - taken) / line.factor);
    const most = Number.isInteger(wanted)
      ? Math.floor(left)
      : Math.floor(clean(left * 1000)) / 1000;
    if (most <= 0) return { cantidad: wanted, estado: 'SIN_STOCK' };
    const cantidad = Math.min(wanted, most);
    used.set(line.productoId, taken + cantidad * line.factor);
    return { cantidad, estado: 'OK' };
  });
}
