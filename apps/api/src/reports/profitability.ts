/**
 * SSD-RNT-001 — what the Business earned with what it sold, per product and category, and the money
 * that sits in its stock. Pure: the service reads the facts, this file does the sums.
 *
 * Management figures, without accounting entries (D-FIN-08 A). The cost is the one each stock exit
 * already keeps (weighted average, ADR-DAT-009). It becomes the replacement cost of D-FIN-07 B when
 * `MovimientoStock.costoReposicion` exists (SSD-FIN-001 F3).
 */
const EPSILON = 0.00005;
const round2 = (n: number) => Math.round(n * 100) / 100;
const round1 = (n: number) => Math.round(n * 10) / 10;

export interface SoldOperation {
  /** The sale or the order: its stock movements cite it. */
  id: string;
  /** What was charged, already net of every discount. */
  total: number;
  lines: Array<{ productoId: string; cantidad: number; importe: number }>;
}

/** A stock movement of one of the operations: positive leaves the business, negative comes back. */
export interface StockExit {
  productoId: string;
  cantidad: number;
  costoUnitario: number | null;
}

export interface ProductFacts {
  id: string;
  nombre: string;
  categoria: string;
  /** What a unit costs today (average cost, or the last one). Zero: nobody loaded it. */
  costo: number;
  stock: number;
}

export interface ProfitabilityInput {
  operaciones: SoldOperation[];
  salidas: StockExit[];
  productos: ProductFacts[];
  /** Money given back in the period, and the cost of what went back to the stock with it. */
  devoluciones: number;
  costoReingresado: number;
  dias: number;
}

interface Tally {
  cantidad: number;
  ventas: number;
  ventasSinCosto: number;
  costo: number;
  costoEstimado: number;
}

const emptyTally = (): Tally => ({
  cantidad: 0,
  ventas: 0,
  ventasSinCosto: 0,
  costo: 0,
  costoEstimado: 0,
});

/** Percent with one decimal; null when there is nothing to divide by. */
const percent = (part: number, whole: number) =>
  whole > EPSILON ? round1((part / whole) * 100) : null;

/** Gross profit over what was sold with a known cost: what has none never counts as pure profit. */
function resultOf(t: Tally) {
  const conCosto = t.ventas - t.ventasSinCosto;
  const ganancia = conCosto - t.costo;
  return {
    cantidad: Math.round(t.cantidad * 10000) / 10000,
    ventas: round2(t.ventas),
    ventasSinCosto: round2(t.ventasSinCosto),
    costo: round2(t.costo),
    ganancia: conCosto > EPSILON ? round2(ganancia) : null,
    margen: percent(ganancia, conCosto),
  };
}

/** What was sold of each product, sharing out the discounts that are on the whole ticket. */
function soldByProduct(operaciones: SoldOperation[]) {
  const sold = new Map<string, Tally>();
  for (const op of operaciones) {
    const lines = op.lines.reduce((sum, l) => sum + l.importe, 0);
    const factor = lines > EPSILON ? op.total / lines : 0;
    for (const line of op.lines) {
      const tally = sold.get(line.productoId) ?? emptyTally();
      tally.cantidad += line.cantidad;
      tally.ventas += line.importe * factor;
      sold.set(line.productoId, tally);
    }
  }
  return sold;
}

/**
 * Adds to each product what its units cost. Units with an exit use the cost it kept; the ones still
 * without an exit (an order paid and not sent yet) use today's cost and count as estimated.
 */
function addCosts(
  sold: Map<string, Tally>,
  salidas: StockExit[],
  products: Map<string, ProductFacts>,
) {
  const out = new Map<string, { cantidad: number; sinCosto: number; costo: number }>();
  for (const exit of salidas) {
    const entry = out.get(exit.productoId) ?? { cantidad: 0, sinCosto: 0, costo: 0 };
    entry.cantidad += exit.cantidad;
    if (exit.costoUnitario && exit.costoUnitario > 0) {
      entry.costo += exit.cantidad * exit.costoUnitario;
    } else {
      entry.sinCosto += exit.cantidad;
    }
    out.set(exit.productoId, entry);
  }
  for (const [productoId, tally] of sold) {
    const exit = out.get(productoId) ?? { cantidad: 0, sinCosto: 0, costo: 0 };
    const pending = Math.max(0, tally.cantidad - exit.cantidad);
    const today = products.get(productoId)?.costo ?? 0;
    let unknown = Math.max(0, exit.sinCosto);
    tally.costo = exit.costo;
    if (pending > EPSILON && today > 0) {
      tally.costoEstimado = pending * today;
      tally.costo += tally.costoEstimado;
    } else {
      unknown += pending;
    }
    if (tally.cantidad > EPSILON && unknown > EPSILON) {
      tally.ventasSinCosto = tally.ventas * Math.min(1, unknown / tally.cantidad);
    }
  }
}

function add(into: Tally, from: Tally) {
  into.cantidad += from.cantidad;
  into.ventas += from.ventas;
  into.ventasSinCosto += from.ventasSinCosto;
  into.costo += from.costo;
  into.costoEstimado += from.costoEstimado;
}

/** How many rows each list of the screen carries. */
export const TOP = 10;

export function profitability(input: ProfitabilityInput) {
  const products = new Map(input.productos.map((p) => [p.id, p]));
  const sold = soldByProduct(input.operaciones);
  addCosts(sold, input.salidas, products);

  const total = emptyTally();
  const categories = new Map<string, Tally>();
  for (const [productoId, tally] of sold) {
    add(total, tally);
    const name = products.get(productoId)?.categoria ?? 'Sin categoría';
    const category = categories.get(name) ?? emptyTally();
    add(category, tally);
    categories.set(name, category);
  }

  const rows = [...sold].map(([productoId, tally]) => ({
    productoId,
    nombre: products.get(productoId)?.nombre ?? 'Producto',
    ...resultOf(tally),
  }));
  const withProfit = rows.filter((r): r is typeof r & { ganancia: number } => r.ganancia !== null);

  // The whole period, with what was given back and what of it went back to the stock.
  const ventasConCosto = total.ventas - total.ventasSinCosto - input.devoluciones;
  const costo = total.costo - input.costoReingresado;
  const ganancia = ventasConCosto - costo;

  const stocked = input.productos.filter((p) => p.stock > EPSILON);
  const capital = stocked.reduce((sum, p) => sum + p.stock * p.costo, 0);
  const still = stocked.filter((p) => p.costo > 0 && !sold.has(p.id));

  return {
    dias: input.dias,
    ventas: round2(total.ventas),
    devoluciones: round2(input.devoluciones),
    costo: round2(costo),
    costoEstimado: round2(total.costoEstimado),
    ganancia: round2(ganancia),
    margen: percent(ganancia, ventasConCosto),
    ventasSinCosto: round2(total.ventasSinCosto),
    porcentajeSinCosto: percent(total.ventasSinCosto, total.ventas) ?? 0,
    categorias: [...categories]
      .map(([nombre, tally]) => ({ nombre, ...resultOf(tally) }))
      .sort((a, b) => b.ventas - a.ventas),
    masGanancia: [...withProfit]
      .filter((r) => r.ganancia > 0)
      .sort((a, b) => b.ganancia - a.ganancia)
      .slice(0, TOP),
    aPerdida: [...withProfit]
      .filter((r) => r.ganancia < 0)
      .sort((a, b) => a.ganancia - b.ganancia)
      .slice(0, TOP),
    stock: {
      /** Today's stock at cost: the money put in goods. */
      capital: round2(capital),
      productosSinCosto: stocked.filter((p) => p.costo <= 0).length,
      /** What each $ 100 in goods left in the period, at today's stock. */
      retorno: percent(ganancia, capital),
      /** Days today's stock lasts at the cost sold per day in the period. */
      cobertura: costo > EPSILON ? Math.round(capital / (costo / input.dias)) : null,
      sinVentas: {
        productos: still.length,
        capital: round2(still.reduce((sum, p) => sum + p.stock * p.costo, 0)),
        items: still
          .map((p) => ({
            productoId: p.id,
            nombre: p.nombre,
            stock: p.stock,
            capital: round2(p.stock * p.costo),
          }))
          .sort((a, b) => b.capital - a.capital)
          .slice(0, TOP),
      },
    },
  };
}

export type Profitability = ReturnType<typeof profitability>;
