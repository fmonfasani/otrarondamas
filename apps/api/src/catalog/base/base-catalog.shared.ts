/** F1e E1 — what the Wapsell and the business sides of the base catalogs share. */
import { Prisma } from '@prisma/client';

export const PAGE_SIZE = 50;
/** Store types are kept trimmed, in lower case and once each. */
export const storeTypes = (list: string[]) => [
  ...new Set(list.map((r) => r.trim().toLowerCase()).filter(Boolean)),
];
export const MAX_FILE_BYTES = 10 * 1024 * 1024;

export const summary = {
  id: true,
  nombre: true,
  tipo: true,
  rubros: true,
  descripcion: true,
  estado: true,
  version: true,
  updatedAt: true,
  _count: { select: { Item: true } },
} satisfies Prisma.CatalogoBaseSelect;

export const itemFields = {
  id: true,
  gtin: true,
  nombre: true,
  marca: true,
  unidadBase: true,
  contenido: true,
  categoria: true,
  subcategoria: true,
  fabricante: true,
  codigoFabricante: true,
  categoriaProveedor: true,
  subcategoriaProveedor: true,
  presentaciones: true,
} satisfies Prisma.CatalogoBaseItemSelect;

/** The product name a base item gets in a business: its name and, when it has one, its content. */
export const baseProductName = (item: { nombre: string; contenido: string | null }) =>
  item.contenido ? `${item.nombre} ${item.contenido}` : item.nombre;

export const shown = <T extends { _count: { Item: number } }>({ _count, ...rest }: T) => ({
  ...rest,
  productos: _count.Item,
});
