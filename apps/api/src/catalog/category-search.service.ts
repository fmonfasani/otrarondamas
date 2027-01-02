import { Injectable } from '@nestjs/common';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import {
  byText,
  chosenLists,
  oneOf,
  pageOf,
  searchList,
  typedText,
  wordsScorer,
  type ListField,
} from '../search/list-search';

export const CATEGORIES_PAGE = 50;

export type CategoryRow = {
  id: string;
  nombre: string;
  activo: boolean;
  /** Active products. */
  productos: number;
  /** Its place in the Business's own order, from 0. */
  lugar: number;
  subcategorias: Array<{ id: string; nombre: string; activo: boolean; productos: number }>;
};

type Key = 'activa' | 'productos' | 'subcategorias';

/** «General» comes with every category: alone, the category has no subcategories of its own. */
const hasOwn = (row: CategoryRow) => row.subcategorias.some((s) => s.nombre !== 'General');

const FIELDS: ReadonlyArray<ListField<CategoryRow, Key>> = [
  {
    key: 'activa',
    fixed: [
      ['si', 'Activas'],
      ['no', 'Desactivadas'],
    ],
    values: (r) => [r.activo ? 'si' : 'no'],
  },
  {
    key: 'productos',
    fixed: [
      ['con', 'Con productos'],
      ['sin', 'Vacías'],
    ],
    values: (r) => [r.productos > 0 ? 'con' : 'sin'],
  },
  {
    key: 'subcategorias',
    fixed: [
      ['con', 'Con subcategorías'],
      ['sin', 'Sin subcategorías'],
    ],
    values: (r) => [hasOwn(r) ? 'con' : 'sin'],
  },
];

/** SSD-SRC-001 stage 2 — pure: the Categorías screen. A subcategory's name finds its category. */
export function searchCategories(rows: CategoryRow[], query: Record<string, unknown>) {
  const q = typedText(query.q);
  const score = wordsScorer(q);
  const orden = oneOf(query.orden);
  const found = searchList({
    rows,
    fields: FIELDS,
    chosen: chosenLists(query, FIELDS),
    score: (r) => score([r.nombre, ...r.subcategorias.map((s) => s.nombre)]),
    compare: ({ row: a }, { row: b }) =>
      (orden === 'nombre' ? byText(a.nombre, b.nombre) : 0) ||
      (orden === 'productos' ? b.productos - a.productos : 0) ||
      a.lugar - b.lugar,
    page: pageOf(query.pagina),
    pageSize: CATEGORIES_PAGE,
  });
  return {
    filas: found.rows,
    total: found.total,
    pagina: found.pagina,
    paginas: found.paginas,
    porPagina: found.porPagina,
    opciones: found.opciones,
    sugerencias: [],
    tarjetas: {
      todas: rows.length,
      activas: rows.filter((r) => r.activo).length,
      vacias: rows.filter((r) => r.productos === 0).length,
      sinSubcategorias: rows.filter((r) => !hasOwn(r)).length,
    },
  };
}

@Injectable()
export class CategorySearchService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  async search(companyId: string, query: Record<string, unknown>) {
    const db = this.prismaFactory.forCompany(companyId);
    const orderBy = [{ orden: 'asc' as const }, { nombre: 'asc' as const }];
    const select = { id: true, nombre: true, activo: true } as const;
    const [families, subfamilies, products] = await Promise.all([
      db.familia.findMany({ orderBy, select }),
      db.subfamilia.findMany({ orderBy, select: { ...select, familiaId: true } }),
      db.producto.findMany({ where: { activo: true }, select: { subfamiliaId: true } }),
    ]);
    const count = new Map<string, number>();
    for (const p of products) count.set(p.subfamiliaId, (count.get(p.subfamiliaId) ?? 0) + 1);
    const rows = families.map((family, lugar): CategoryRow => {
      const subcategorias = subfamilies
        .filter((s) => s.familiaId === family.id)
        .map(({ familiaId: _, ...s }) => ({ ...s, productos: count.get(s.id) ?? 0 }));
      const productos = subcategorias.reduce((sum, s) => sum + s.productos, 0);
      return { ...family, lugar, productos, subcategorias };
    });
    return searchCategories(rows, query);
  }
}
