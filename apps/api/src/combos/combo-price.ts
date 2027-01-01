import { Prisma } from '@prisma/client';

/**
 * SSD-CAT-COMBO-001 — the arithmetic of a combo, pure: what it costs by itself, its price and
 * percent, how its price is shared among its units to the cent (BR-COMBO-012), and which combos a
 * customer's order completes (BR-COMBO-010/011). No database here.
 */

const ZERO = new Prisma.Decimal(0);
const HUNDRED = new Prisma.Decimal(100);

export type ComboPricing = {
  tipo: 'PRECIO' | 'PORCENTAJE';
  precio: Prisma.Decimal | null;
  descuentoPorcentaje: Prisma.Decimal | null;
};

export type PricedComponent = {
  productoId: string;
  /** Base units of the product in one combo. */
  cantidad: Prisma.Decimal;
  /** The product's list price per base unit. */
  precioLista: Prisma.Decimal;
};

/** BR-COMBO-003: what the combo's products cost bought one by one, at list price. */
export function separateTotal(
  components: ReadonlyArray<Pick<PricedComponent, 'cantidad' | 'precioLista'>>,
) {
  return components
    .reduce((sum, c) => sum.plus(c.precioLista.times(c.cantidad)), ZERO)
    .toDecimalPlaces(2);
}

/** BR-COMBO-004: the combo's price today: its own total, or the list total less its percent. */
export function comboPrice(combo: ComboPricing, separate: Prisma.Decimal): Prisma.Decimal {
  if (combo.tipo === 'PRECIO') return (combo.precio ?? ZERO).toDecimalPlaces(2);
  const off = combo.descuentoPorcentaje ?? ZERO;
  return separate.times(HUNDRED.minus(off)).dividedBy(HUNDRED).toDecimalPlaces(2);
}

/** The percent the customer saves against buying them one by one, with one decimal (0 when none). */
export function savedPercent(price: Prisma.Decimal, separate: Prisma.Decimal): number {
  if (separate.lte(ZERO) || price.gte(separate)) return 0;
  return HUNDRED.minus(price.times(HUNDRED).dividedBy(separate)).toDecimalPlaces(1).toNumber();
}

/** BR-COMBO-008: how many combos today's stock completes (0 when a product is missing). */
export function combosInStock(
  components: ReadonlyArray<{ productoId: string; cantidad: Prisma.Decimal }>,
  available: ReadonlyMap<string, number>,
): number {
  if (components.length === 0) return 0;
  let most = Number.POSITIVE_INFINITY;
  for (const c of components) {
    const units = new Prisma.Decimal(Math.max(available.get(c.productoId) ?? 0, 0));
    most = Math.min(most, units.dividedBy(c.cantidad).floor().toNumber());
  }
  return Number.isFinite(most) ? most : 0;
}

/** One line of a sold combo: a product, how many base units, and the unit price it got. */
export type ComboLine = {
  productoId: string;
  cantidad: Prisma.Decimal;
  precioUnitario: Prisma.Decimal;
};

/**
 * BR-COMBO-012 (D-COMBO-11 A): shares one combo's price among its units in proportion to their
 * list price, to the cent. Each product first gets its share of the total (largest remainder, so
 * the shares add up exactly); a product sold by whole units then splits its share among its units,
 * and when it does not divide evenly, some units take one cent more: that product goes in two lines.
 * A weighed product (a fraction of a unit) keeps one line rounded to the cent.
 */
export function splitComboPrice(
  price: Prisma.Decimal,
  components: ReadonlyArray<PricedComponent>,
): ComboLine[] {
  const cents = price.times(100).toDecimalPlaces(0).toNumber();
  const weights = components.map((c) => c.precioLista.times(c.cantidad));
  const totalWeight = weights.reduce((sum, w) => sum.plus(w), ZERO);
  // Free products, or a list total of 0: share by units.
  const useWeights = totalWeight.gt(ZERO) ? weights : components.map((c) => c.cantidad);
  const weightSum = useWeights.reduce((sum, w) => sum.plus(w), ZERO);
  const exact = useWeights.map((w) => w.times(cents).dividedBy(weightSum));
  const shares = exact.map((e) => e.floor().toNumber());
  let left = cents - shares.reduce((a, b) => a + b, 0);
  const byRemainder = exact
    .map((e, i) => ({ i, rest: e.minus(e.floor()).toNumber() }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of byRemainder) {
    if (left <= 0) break;
    shares[i] += 1;
    left -= 1;
  }

  const lines: ComboLine[] = [];
  components.forEach((c, i) => {
    const share = shares[i];
    if (c.cantidad.isInteger()) {
      const units = c.cantidad.toNumber();
      const unit = Math.floor(share / units);
      const plusOne = share - unit * units;
      if (plusOne > 0) {
        lines.push({
          productoId: c.productoId,
          cantidad: new Prisma.Decimal(plusOne),
          precioUnitario: new Prisma.Decimal(unit + 1).dividedBy(100),
        });
      }
      if (units - plusOne > 0) {
        lines.push({
          productoId: c.productoId,
          cantidad: new Prisma.Decimal(units - plusOne),
          precioUnitario: new Prisma.Decimal(unit).dividedBy(100),
        });
      }
    } else {
      lines.push({
        productoId: c.productoId,
        cantidad: c.cantidad,
        precioUnitario: new Prisma.Decimal(share)
          .dividedBy(100)
          .dividedBy(c.cantidad)
          .toDecimalPlaces(2),
      });
    }
  });
  return lines;
}

/** A combo in force for the order, with today's price. */
export type ComboInForce = {
  id: string;
  nombre: string;
  precio: Prisma.Decimal;
  componentes: ReadonlyArray<PricedComponent>;
};

export type AppliedCombo = { combo: ComboInForce; veces: number; ahorro: Prisma.Decimal };

/**
 * BR-COMBO-010/011 (D-COMBO-03 A, D-COMBO-04 A) — the combos an order completes. `units` are the
 * order's base units of each product (only the lines sold by the unit, D-COMBO-10), `loose` what one
 * unit of each costs this customer without a combo (its best price: offer, own discount, wholesale
 * or loyalty). A combo only counts when it is cheaper than its products loose; the one that saves
 * the most goes first, as many times as the units allow, and the rest stays loose. Returns what it
 * applied and the units left.
 */
export function applyCombos(
  combos: ReadonlyArray<ComboInForce>,
  units: ReadonlyMap<string, Prisma.Decimal>,
  loose: ReadonlyMap<string, Prisma.Decimal>,
): { applied: AppliedCombo[]; left: Map<string, Prisma.Decimal> } {
  const left = new Map(units);
  const candidates = combos
    .filter((c) => c.componentes.length > 0 && c.componentes.every((p) => loose.has(p.productoId)))
    .map((combo) => {
      const looseTotal = combo.componentes.reduce(
        (sum, p) => sum.plus((loose.get(p.productoId) as Prisma.Decimal).times(p.cantidad)),
        ZERO,
      );
      return { combo, saving: looseTotal.minus(combo.precio).toDecimalPlaces(2) };
    })
    .filter(({ saving }) => saving.gt(ZERO))
    .sort((a, b) => b.saving.comparedTo(a.saving) || a.combo.id.localeCompare(b.combo.id));

  const applied: AppliedCombo[] = [];
  for (const { combo, saving } of candidates) {
    let times = Number.POSITIVE_INFINITY;
    for (const p of combo.componentes) {
      const have = left.get(p.productoId) ?? ZERO;
      times = Math.min(times, have.dividedBy(p.cantidad).floor().toNumber());
    }
    if (!Number.isFinite(times) || times <= 0) continue;
    for (const p of combo.componentes) {
      left.set(p.productoId, (left.get(p.productoId) ?? ZERO).minus(p.cantidad.times(times)));
    }
    applied.push({ combo, veces: times, ahorro: saving.times(times) });
  }
  return { applied, left };
}

/** The days of a combo, as the business picks them (Argentina, UTC−3), like an offer's. */
export function comboWindow(desde: string | null | undefined, hasta: string | null | undefined) {
  const start = desde ? new Date(`${desde}T00:00:00.000-03:00`) : null;
  let end: Date | null = null;
  if (hasta) {
    end = new Date(`${hasta}T00:00:00.000-03:00`);
    end.setUTCDate(end.getUTCDate() + 1);
  }
  return { desde: start, hasta: end };
}

export type ComboVigencia = 'rige' | 'programado' | 'vencido' | 'pausado' | 'terminado';

/** Where a combo stands at `now` (BR-COMBO-007); not stored, worked out when read. */
export function comboVigencia(
  combo: { estado: 'ACTIVO' | 'PAUSADO' | 'TERMINADO'; desde: Date | null; hasta: Date | null },
  now: Date,
): ComboVigencia {
  if (combo.estado === 'TERMINADO') return 'terminado';
  if (combo.estado === 'PAUSADO') return 'pausado';
  if (combo.hasta && combo.hasta <= now) return 'vencido';
  if (combo.desde && combo.desde > now) return 'programado';
  return 'rige';
}
