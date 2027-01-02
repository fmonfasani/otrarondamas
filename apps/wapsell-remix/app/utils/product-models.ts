/**
 * Products sold by size: one product per model, colour and size, seen together by model and
 * colour in the stock, the count and the purchase suggestion. Pure helpers, no I/O.
 */
export type ProductVariant = { modelo: string; color: string | null; talle: string | null };

type Row = { productoId: string; nombre: string; variante?: ProductVariant | null };

/** Rows of one model and colour; `title` is null for a product that is not sold by size. */
export type ColorGroup<T> = { key: string; title: string | null; modelo: string; color: string | null; rows: T[] };

const plain = (text: string | null) => (text ?? '').trim().toLocaleLowerCase('es');
const bySize = (a: Row, b: Row) =>
  (a.variante?.talle ?? '').localeCompare(b.variante?.talle ?? '', 'es', { numeric: true }) || a.nombre.localeCompare(b.nombre, 'es');

/** «Talle 38», or the product's name when it has no size. */
export function sizeLabel(row: Row): string {
  return row.variante?.talle ? `Talle ${row.variante.talle}` : row.nombre;
}

/** Groups by model and colour, in the order each one first appears; sizes from small to large. */
export function groupByColor<T extends Row>(rows: readonly T[]): ColorGroup<T>[] {
  const groups = new Map<string, ColorGroup<T>>();
  for (const row of rows) {
    const v = row.variante;
    // A model without colour or size is a single product: it needs no heading.
    const sized = v && (v.talle || v.color) ? v : null;
    const key = sized ? JSON.stringify([plain(sized.modelo), plain(sized.color)]) : row.productoId;
    const group = groups.get(key);
    if (group) group.rows.push(row);
    else
      groups.set(key, {
        key,
        title: sized ? [sized.modelo, sized.color].filter(Boolean).join(' · ') : null,
        modelo: v?.modelo ?? row.nombre,
        color: v?.color ?? null,
        rows: [row],
      });
  }
  for (const group of groups.values()) group.rows.sort(bySize);
  return [...groups.values()];
}

export type StockModel<T> = { key: string; modelo: string; total: number; agotados: number; colores: Array<ColorGroup<T> & { total: number }> };

/** The stock by model, each with its colours, by name. `agotados`: how many sizes are at zero. */
export function stockModels<T extends Row & { disponible: number }>(rows: readonly T[]): StockModel<T>[] {
  const models = new Map<string, StockModel<T>>();
  for (const group of groupByColor(rows)) {
    const key = group.rows[0].variante ? plain(group.modelo) : group.key;
    const model = models.get(key) ?? { key, modelo: group.modelo, total: 0, agotados: 0, colores: [] };
    const total = group.rows.reduce((sum, row) => sum + row.disponible, 0);
    model.total += total;
    model.agotados += group.rows.filter((row) => row.disponible <= 0).length;
    model.colores.push({ ...group, total });
    models.set(key, model);
  }
  return [...models.values()].sort((a, b) => a.modelo.localeCompare(b.modelo, 'es'));
}

const searchable = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** Every word of the search in the model, a colour or a code. */
export function matchesModel(model: StockModel<Row & { codigoInterno: string }>, query: string): boolean {
  const text = searchable([model.modelo, ...model.colores.flatMap((c) => [c.color ?? '', ...c.rows.map((r) => r.codigoInterno)])].join(' '));
  return searchable(query).split(/\s+/).filter(Boolean).every((word) => text.includes(word));
}
