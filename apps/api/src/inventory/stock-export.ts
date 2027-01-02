import { expiryOf, stockLevel, type ProductSearchRow } from '../catalog/product-search';
import type { ProductRow } from '../catalog/product-search.service';

/**
 * SSD-PINV-001 INV-V07 — the stock as a spreadsheet: pure rules, no I/O. The screen's preview and
 * the file are built from these same rows, so what is seen is what is downloaded.
 */

/** The most rows one file takes; over it nothing is cut, the person is asked to filter. */
export const MAX_EXPORT_ROWS = 10_000;
export const PREVIEW_ROWS = 20;

/** A lot with units, as the file shows it. */
export type ExportLot = {
  numeroLote: string;
  vencimiento: Date | null;
  ubicacion: string;
  cantidad: number;
};

export type ExportRow = {
  productoId: string;
  codigoInterno: string;
  nombre: string;
  categoria: string;
  subcategoria: string;
  unidadBase: string;
  stock: number;
  reservado: number;
  disponible: number;
  stockMinimo: number;
  estado: string;
  /** Only with «una fila por lote»; null in a product without lots. */
  numeroLote?: string | null;
  vencimiento?: string | null;
  ubicacion?: string | null;
  cantidadLote?: number | null;
  /** Only for who may see what the products cost (BR-PINV-008). */
  costoPromedio?: number;
  valor?: number;
};

type Column = {
  titulo: string;
  ancho: number;
  valor: (row: ExportRow) => string | number | null;
};

const PRODUCT_COLUMNS: readonly Column[] = [
  { titulo: 'codigo_interno', ancho: 18, valor: (r) => r.codigoInterno },
  { titulo: 'nombre', ancho: 40, valor: (r) => r.nombre },
  { titulo: 'categoria', ancho: 22, valor: (r) => r.categoria },
  { titulo: 'subcategoria', ancho: 22, valor: (r) => r.subcategoria },
  { titulo: 'unidad_base', ancho: 14, valor: (r) => r.unidadBase },
  { titulo: 'stock', ancho: 12, valor: (r) => r.stock },
  { titulo: 'reservado', ancho: 12, valor: (r) => r.reservado },
  { titulo: 'disponible', ancho: 12, valor: (r) => r.disponible },
  { titulo: 'stock_minimo', ancho: 14, valor: (r) => r.stockMinimo },
  { titulo: 'estado', ancho: 16, valor: (r) => r.estado },
];
const LOT_COLUMNS: readonly Column[] = [
  { titulo: 'numero_lote', ancho: 18, valor: (r) => r.numeroLote ?? null },
  { titulo: 'vencimiento', ancho: 14, valor: (r) => r.vencimiento ?? null },
  { titulo: 'ubicacion', ancho: 20, valor: (r) => r.ubicacion ?? null },
  { titulo: 'cantidad_lote', ancho: 14, valor: (r) => r.cantidadLote ?? null },
];

/** The columns of the file. Without permission the cost ones are not there, not even empty. */
export function exportColumns(porLote: boolean, costs: boolean): Column[] {
  return [
    ...PRODUCT_COLUMNS,
    ...(porLote ? LOT_COLUMNS : []),
    ...(costs
      ? [
          {
            titulo: 'costo_promedio',
            ancho: 16,
            valor: (r: ExportRow) => r.costoPromedio ?? null,
          },
          // By lot it is the value of that lot: a product's would repeat in each of its rows.
          {
            titulo: porLote ? 'valor_lote' : 'valor_stock',
            ancho: 16,
            valor: (r: ExportRow) => r.valor ?? null,
          },
        ]
      : []),
  ];
}

const LEVELS = { sin: 'Sin stock', bajo: 'Bajo mínimo', con: 'Con stock' } as const;

/** The same words as the Stock screen. */
export function levelText(row: Pick<ProductRow, 'stock' | 'disponible' | 'stockMinimo'>): string {
  const level = stockLevel(row);
  return level === 'sin' && row.stock > 0 ? 'Todo reservado' : LEVELS[level];
}

/** 0.1 + 0.2 reads 0.3: the 4 decimals of the columns. */
const quantity = (n: number) => Math.round(n * 10_000) / 10_000;
const money = (n: number) => Math.round(n * 100) / 100;

export type ExportNames = {
  categoria: ReadonlyMap<string, string>;
  subcategoria: ReadonlyMap<string, string>;
};

/** A row per product, or one per lot (a product without lots keeps its own row). */
export function exportRows(
  products: readonly ProductRow[],
  names: ExportNames,
  options: {
    /** The lots of each product, when the file is by lot. */
    lots?: ReadonlyMap<string, readonly ExportLot[]>;
    /** What each product costs, only for who may see it. */
    costs?: ReadonlyMap<string, number>;
  },
): ExportRow[] {
  const { lots, costs } = options;
  return products.flatMap((p): ExportRow[] => {
    const base: ExportRow = {
      productoId: p.id,
      codigoInterno: p.codigoInterno,
      nombre: p.nombre,
      categoria: names.categoria.get(p.familiaId) ?? '',
      subcategoria: names.subcategoria.get(p.subfamiliaId) ?? '',
      unidadBase: p.unidadBase,
      stock: quantity(p.stock),
      reservado: quantity(p.reservado),
      disponible: quantity(p.disponible),
      stockMinimo: p.stockMinimo,
      estado: levelText(p),
    };
    const cost = costs?.get(p.id) ?? 0;
    const valued = (units: number) =>
      costs ? { costoPromedio: cost, valor: money(cost * units) } : {};
    if (!lots) return [{ ...base, ...valued(p.disponible) }];
    const own = lots.get(p.id) ?? [];
    if (own.length === 0) {
      const none = { numeroLote: null, vencimiento: null, ubicacion: null, cantidadLote: null };
      return [{ ...base, ...none, ...valued(0) }];
    }
    return own.map((lot) => ({
      ...base,
      numeroLote: lot.numeroLote,
      // A whole day kept at midnight UTC: written as it is, without moving it to another zone.
      vencimiento: lot.vencimiento?.toISOString().slice(0, 10) ?? null,
      ubicacion: lot.ubicacion,
      cantidadLote: quantity(lot.cantidad),
      ...valued(lot.cantidad),
    }));
  });
}

/** §27.2.1: the number cards, over the products that go in the file. */
export function exportCards(
  products: ReadonlyArray<ProductRow & Pick<ProductSearchRow, 'vencimientos'>>,
  noticeDays: number,
  costs: ReadonlyMap<string, number> | undefined,
  now = Date.now(),
) {
  const soon = (dates: readonly number[] = []) =>
    dates.filter((date) => expiryOf(date, now, noticeDays) === 'pronto').length;
  return {
    productos: products.length,
    bajoMinimo: products.filter((p) => stockLevel(p) === 'bajo').length,
    lotesPorVencer: products.reduce((sum, p) => sum + soon(p.vencimientos), 0),
    ...(costs
      ? {
          valor: money(products.reduce((sum, p) => sum + (costs.get(p.id) ?? 0) * p.disponible, 0)),
        }
      : {}),
  };
}
