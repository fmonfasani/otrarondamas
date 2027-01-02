import { Injectable } from '@nestjs/common';
import { hasCanonicalPermission, type RoleHolder } from '../authorization/canonical-permissions';
import { reservedByProduct } from '../inventory/reservations';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { canSeeCost, hideCost } from './cost-visibility';
import { storedAttributes } from './product-attributes';
import {
  MAX_IDS,
  attributeValue,
  productSearchParams,
  searchProducts,
  type ProductSearchNames,
  type ProductSearchRow,
} from './product-search';

type ScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
/** What the database gives: the stock still without the reservations, attributes as stored. */
type LightRow = Omit<ProductSearchRow, 'disponible' | 'atributos'> & {
  stock: number;
  atributos: unknown;
};
type Named = { id: string; nombre: string; prefijo?: string };

/** «General» is the category itself (OR-B4-028): it is named after it, never on its own. */
const namesById = (list: Named[]) =>
  new Map(list.map((x) => [x.id, x.prefijo === 'GEN' ? '' : x.nombre]));

/**
 * SSD-SRC-001 stage 1 — «buscar» for the Business's products. It reads a light row of every
 * product of the Business, applies the pure rules (product-search.ts), and then loads only the
 * page that is shown. Supplier data and costs are read only for who may see them.
 */
@Injectable()
export class ProductSearchService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  private async load(companyId: string, holder: RoleHolder) {
    const db = this.prismaFactory.forCompany(companyId);
    const purchases = hasCanonicalPermission(holder, 'PURCHASES_VIEW');
    const named = { id: true, nombre: true, prefijo: true } as const;
    const [products, reserved, suppliers, ...levels] = await Promise.all([
      this.lightRows(db, companyId, purchases),
      reservedByProduct(db),
      purchases ? db.proveedor.findMany({ select: { id: true, nombre: true } }) : [],
      db.familia.findMany({ select: { id: true, nombre: true } }),
      db.subfamilia.findMany({ select: named }),
      db.tipo.findMany({ select: named }),
      db.subtipo.findMany({ select: named }),
    ]);
    const [categoria, subcategoria, tipo, subtipo] = levels as Named[][];
    const rows: ProductSearchRow[] = products.map(({ stock, ...p }) => ({
      ...p,
      disponible: Math.max(0, stock - (reserved.get(p.id) ?? 0)),
      atributos: storedAttributes(p.atributos),
    }));
    const names: ProductSearchNames = {
      categoria: namesById(categoria),
      subcategoria: namesById(subcategoria),
      tipo: namesById(tipo),
      subtipo: namesById(subtipo),
      proveedor: namesById(suppliers),
    };
    return { db, rows, names };
  }

  /**
   * One light row per product, put together by the database and read as one JSON text: with 5,000
   * products it takes a third of what the same data takes through the models. It runs on the
   * scoped client, so row-level security fixes the Business, and every table filters by it too.
   */
  private async lightRows(db: ScopedClient, companyId: string, purchases: boolean) {
    const [{ filas }] = await db.$queryRaw<Array<{ filas: string | null }>>`
      SELECT json_agg(x)::text AS filas FROM (
        SELECT p."id", p."nombre", p."codigoInterno", p."marca", p."familiaId", p."subfamiliaId",
               p."tipoId", p."subtipoId", p."unidadBase", p."activo", p."publicado", p."destacado",
               p."precioMinorista"::float8 AS "precio",
               p."suspendidoAt" IS NOT NULL AS "suspendido",
               p."revisarDesdeDocumento" AS "porRevisar",
               (${purchases} AND p."precioSugerido" IS NOT NULL) AS "precioARevisar",
               coalesce(p."codigoBarras", '') <> '' AS "tieneCodigoBarras",
               p."alicuotaIva"::text AS "alicuotaIva",
               p."alicuotaIvaRevisada" AS "ivaRevisado",
               p."stockMinimo"::float8 AS "stockMinimo",
               p."atributos",
               (extract(epoch FROM p."createdAt") * 1000)::float8 AS "creado",
               (extract(epoch FROM p."updatedAt") * 1000)::float8 AS "modificado",
               array_remove(coalesce(c."codigos", '{}') || p."codigoBarras", NULL) AS "codigos",
               coalesce(l."stock", 0) AS "stock",
               coalesce(f."fotos", 0) AS "fotos",
               coalesce(s."proveedores", '{}') AS "proveedores",
               coalesce(s."codigosProveedor", '{}') AS "codigosProveedor"
        FROM "Producto" p
        LEFT JOIN (
          SELECT "productoId", sum("cantidad")::float8 AS "stock" FROM "Lote"
          WHERE "businessId" = ${companyId} GROUP BY 1
        ) l ON l."productoId" = p."id"
        LEFT JOIN (
          SELECT "productoId", count(*)::int AS "fotos" FROM "ProductoFoto"
          WHERE "businessId" = ${companyId} GROUP BY 1
        ) f ON f."productoId" = p."id"
        LEFT JOIN (
          SELECT "productoId", array_agg("codigo") AS "codigos" FROM (
            SELECT "productoId", "valor" AS "codigo" FROM "IdentificadorProducto"
            WHERE "businessId" = ${companyId} AND "activo"
            UNION ALL
            SELECT "productoId", "codigoBarras" FROM "Presentacion"
            WHERE "businessId" = ${companyId} AND "activo" AND "codigoBarras" IS NOT NULL
          ) k GROUP BY 1
        ) c ON c."productoId" = p."id"
        LEFT JOIN (
          SELECT "productoId", array_agg(DISTINCT "proveedorId") AS "proveedores",
                 array_remove(array_agg("codigoProveedor"), NULL) AS "codigosProveedor"
          FROM "ProductoProveedor" WHERE "businessId" = ${companyId} AND ${purchases} GROUP BY 1
        ) s ON s."productoId" = p."id"
        WHERE p."businessId" = ${companyId}
      ) x`;
    return JSON.parse(filas ?? '[]') as LightRow[];
  }

  /** One page of what matches, with the cards and the options of every filter. */
  async search(companyId: string, holder: RoleHolder, query: Record<string, unknown>) {
    const { db, rows, names } = await this.load(companyId, holder);
    const found = searchProducts(rows, names, productSearchParams(query));
    const { pageIds } = found;
    const page = await db.producto.findMany({
      where: { id: { in: pageIds } },
      include: { _count: { select: { ProductoFoto: true } } },
    });
    const byId = new Map(page.map((p) => [p.id, p]));
    const rowById = new Map(rows.map((r) => [r.id, r]));
    const costs = canSeeCost(holder);
    return {
      total: found.total,
      pagina: found.pagina,
      paginas: found.paginas,
      porPagina: found.porPagina,
      tarjetas: found.tarjetas,
      opciones: found.opciones,
      sugerencias: found.sugerencias,
      filas: pageIds.flatMap((id) => {
        const product = byId.get(id);
        const row = rowById.get(id);
        if (!product || !row) return [];
        return [
          {
            ...hideCost(product, costs),
            atributos: row.atributos.map((a) => ({ ...a, filtro: attributeValue(a) })),
            disponible: row.disponible,
            proveedores: row.proveedores.flatMap((p) => names.proveedor.get(p) ?? []),
          },
        ];
      }),
    };
  }

  /**
   * SSD-CAT-FOTO-001 PR-FOTO-01: every product that matches the same filters as Productos, in
   * their order, with the options of every filter and what the photo cards show of each product.
   */
  async matching(companyId: string, holder: RoleHolder, query: Record<string, unknown>) {
    const { db, rows, names } = await this.load(companyId, holder);
    const found = searchProducts(rows, names, productSearchParams(query));
    const products = new Map(
      rows.map((r) => [
        r.id,
        { nombre: r.nombre, codigo: r.codigoInterno, publicado: r.publicado, activo: r.activo },
      ]),
    );
    return {
      db,
      ids: found.ids,
      opciones: found.opciones,
      sugerencias: found.sugerencias,
      products,
    };
  }

  /**
   * BR-SRC-010/011: every product that matches, for an action over all the results. The filters
   * are applied again here, never trusted from the screen; up to MAX_IDS.
   */
  async ids(companyId: string, holder: RoleHolder, query: Record<string, unknown>) {
    const { rows, names } = await this.load(companyId, holder);
    const { ids, total } = searchProducts(rows, names, productSearchParams(query));
    return { ids: ids.slice(0, MAX_IDS), total, maximo: MAX_IDS };
  }
}
