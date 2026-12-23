/** Inicio I05 — what GET /auth/comprador/compras returns (read-only, every store). */
export type PurchaseStore = { nombre: string; slug: string };
export type RecentPurchase = {
  id: string;
  numero: number | null;
  estado: string;
  total: string;
  creadoAt: string;
  tienda: PurchaseStore;
  items: Array<{ producto: string; cantidad: string }>;
  cantidadItems: number;
};
export type FrequentProduct = {
  productoId: string;
  nombre: string;
  tienda: PurchaseStore;
  veces: number;
  ultimaAt: string;
  disponible: boolean;
  /** Today's; null when the store could not be read. */
  precio: string | null;
  foto: string | null;
};
export type Purchases = { recientes: RecentPurchase[]; frecuentes: FrequentProduct[] };
export const EMPTY_PURCHASES: Purchases = { recientes: [], frecuentes: [] };

/** «Repetir» never rebuilds a cart from the old order: it opens the product today, with today's price. */
export const productLink = (f: Pick<FrequentProduct, 'productoId' | 'tienda'>) => `/tienda/${f.tienda.slug}/producto/${f.productoId}`;
export const orderLink = (r: Pick<RecentPurchase, 'id' | 'tienda'>) => `/tienda/${r.tienda.slug}/pedido/${r.id}`;

export function itemsSummary(r: Pick<RecentPurchase, 'items' | 'cantidadItems'>): string {
  const names = r.items.map((i) => i.producto).join(', ');
  const rest = r.cantidadItems - r.items.length;
  return rest > 0 ? `${names} y ${rest} más` : names;
}

export const PURCHASE_TABS = [
  ['frecuentes', 'Frecuentes'],
  ['recientes', 'Recientes'],
] as const;
