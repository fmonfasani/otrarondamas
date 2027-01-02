import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { hasCanonicalPermission, type RoleHolder } from '../authorization/canonical-permissions';
import { defaultExpiryNoticeDays, inventorySettingsOf } from '../inventory/inventory-settings';
import { visibleBranchIds } from '../branches/branch-scope';
import { reservedByProduct } from '../inventory/reservations';
import { offerState } from '../offers/offer-price';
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
  type ProductView,
  type OfferInView,
  type ProductViewData,
} from './product-search';

type ScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
/** What the database gives: the stock still without the reservations, attributes as stored. */
type LightRow = Omit<ProductSearchRow, 'disponible' | 'atributos' | keyof ProductViewData> & {
  stock: number;
  atributos: unknown;
};
/** A row of the search with the two figures «disponible» comes from. */
export type ProductRow = ProductSearchRow & { stock: number; reservado: number };
/** What each product has for one screen, and the days «vence pronto» looks ahead. */
type ViewData = { byProduct: (p: LightRow) => ProductViewData; noticeDays?: number };
type Named = { id: string; nombre: string; prefijo?: string };

/** «General» is the category itself (OR-B4-028): it is named after it, never on its own. */
const namesById = (list: Named[]) =>
  new Map(list.map((x) => [x.id, x.prefijo === 'GEN' ? '' : x.nombre]));

/**
 * SSD-SUC-001 E3: the deposits of the branches the request looks at, for the SQL of this file, which
 * the business client does not limit. Empty without a branch limit.
 */
function inVisibleDeposits(businessId: string, column: Prisma.Sql): Prisma.Sql {
  const ids = visibleBranchIds(businessId);
  return ids
    ? Prisma.sql`AND ${column} IN (SELECT u."id" FROM "Ubicacion" u
        WHERE u."businessId" = ${businessId} AND u."sucursalId" = ANY(${ids}::text[]))`
    : Prisma.empty;
}

/**
 * SSD-SRC-001 stage 1 — «buscar» for the Business's products. It reads a light row of every
 * product of the Business, applies the pure rules (product-search.ts), and then loads only the
 * page that is shown. Supplier data and costs are read only for who may see them.
 */
@Injectable()
export class ProductSearchService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  private async load(companyId: string, holder: RoleHolder, view: ProductView) {
    const db = this.prismaFactory.forCompany(companyId);
    const purchases = hasCanonicalPermission(holder, 'PURCHASES_VIEW');
    const named = { id: true, nombre: true, prefijo: true } as const;
    const [products, reserved, extra, suppliers, ...levels] = await Promise.all([
      this.lightRows(db, companyId, purchases),
      reservedByProduct(db, 'VISIBLE'),
      this.viewData(db, companyId, view, purchases),
      purchases ? db.proveedor.findMany({ select: { id: true, nombre: true } }) : [],
      db.familia.findMany({ select: { id: true, nombre: true } }),
      db.subfamilia.findMany({ select: named }),
      db.tipo.findMany({ select: named }),
      db.subtipo.findMany({ select: named }),
    ]);
    const [categoria, subcategoria, tipo, subtipo] = levels as Named[][];
    const rows: ProductRow[] = products.map((p) => {
      const reservado = reserved.get(p.id) ?? 0;
      return {
        ...p,
        ...extra.byProduct(p),
        reservado,
        disponible: Math.max(0, p.stock - reservado),
        atributos: storedAttributes(p.atributos),
      };
    });
    const names: ProductSearchNames = {
      categoria: namesById(categoria),
      subcategoria: namesById(subcategoria),
      tipo: namesById(tipo),
      subtipo: namesById(subtipo),
      proveedor: namesById(suppliers),
    };
    return { db, rows, names, noticeDays: extra.noticeDays };
  }

  /** What only one screen needs, read apart so the others do not pay for it. */
  private async viewData(
    db: ScopedClient,
    companyId: string,
    view: ProductView,
    purchases: boolean,
  ): Promise<ViewData> {
    switch (view) {
      case 'stock':
        return this.stockData(db, companyId);
      case 'etiquetas':
        return this.labelData(db);
      case 'ofertas':
        return this.offerData(db);
      case 'precios': {
        if (!purchases) return { byProduct: () => ({}) };
        const costs = await db.producto.findMany({ select: { id: true, costo: true } });
        const byId = new Map(costs.map((p) => [p.id, p.costo.toNumber()]));
        return { byProduct: (p) => ({ costo: byId.get(p.id) ?? 0 }) };
      }
      default:
        return { byProduct: () => ({}) };
    }
  }

  private async stockData(db: ScopedClient, companyId: string): Promise<ViewData> {
    const [lots, counts, business] = await Promise.all([
      db.lote.findMany({
        where: { cantidad: { gt: 0 }, vencimiento: { not: null } },
        select: { productoId: true, vencimiento: true },
      }),
      db.$queryRaw<Array<{ productoId: string; contado: Date }>>`
        SELECT c."productoId", max(s."aprobadaAt") AS "contado"
        FROM "ConteoInventario" c
        JOIN "SesionInventario" s ON s."id" = c."sesionId" AND s."businessId" = c."businessId"
        WHERE c."businessId" = ${companyId} AND s."estado" = 'APROBADA'
        ${inVisibleDeposits(companyId, Prisma.sql`s."ubicacionId"`)}
        GROUP BY 1`,
      db.empresa.findUnique({ where: { id: companyId }, select: { configuracion: true } }),
    ]);
    const expiries = new Map<string, number[]>();
    for (const { productoId, vencimiento } of lots) {
      if (!vencimiento) continue;
      const dates = expiries.get(productoId);
      if (dates) dates.push(vencimiento.getTime());
      else expiries.set(productoId, [vencimiento.getTime()]);
    }
    const counted = new Map(counts.map((c) => [c.productoId, c.contado?.getTime() ?? null]));
    return {
      byProduct: (p) => ({
        vencimientos: expiries.get(p.id) ?? [],
        contado: counted.get(p.id) ?? null,
      }),
      // SSD-INV-001 D-INV-06 A: each Business sets how many days ahead it is told.
      noticeDays: inventorySettingsOf(
        business?.configuracion ?? null,
        defaultExpiryNoticeDays(process.env.INVENTARIO_ALERTA_VENCIMIENTO_DIAS),
      ).diasAvisoVencimiento,
    };
  }

  private async labelData(db: ScopedClient): Promise<ViewData> {
    const [qrs, printed] = await Promise.all([
      db.identificadorProducto.findMany({
        where: { tipo: 'QR_WAPSELL', activo: true },
        select: { productoId: true },
      }),
      db.trabajoImpresionItem.findMany({
        select: { productoId: true },
        distinct: ['productoId'],
      }),
    ]);
    const withQr = new Set(qrs.map((q) => q.productoId));
    const withLabel = new Set(printed.map((i) => i.productoId));
    return { byProduct: (p) => ({ conQr: withQr.has(p.id), impresa: withLabel.has(p.id) }) };
  }

  private async offerData(db: ScopedClient): Promise<ViewData> {
    const now = new Date();
    const offers = await db.oferta.findMany({
      select: {
        tipo: true,
        nombre: true,
        descuentoPorcentaje: true,
        precioOferta: true,
        desde: true,
        hasta: true,
        terminadaEn: true,
        familiaId: true,
        OfertaProducto: { select: { productoId: true } },
      },
    });
    const byProduct = new Map<string, NonNullable<ProductViewData['ofertas']>>();
    const byCategory = new Map<string, NonNullable<ProductViewData['ofertas']>>();
    const add = (to: typeof byProduct, id: string, offer: OfferInView) =>
      to.set(id, [...(to.get(id) ?? []), offer]);
    for (const o of offers) {
      const offer: OfferInView = {
        nombre: o.nombre,
        tipo: o.tipo,
        estado: offerState(o, now),
        descuentoPorcentaje: o.descuentoPorcentaje?.toNumber() ?? null,
        precioOferta: o.precioOferta?.toNumber() ?? null,
      };
      if (o.familiaId) add(byCategory, o.familiaId, offer);
      for (const link of o.OfertaProducto) add(byProduct, link.productoId, offer);
    }
    return {
      byProduct: (p) => ({
        ofertas: [...(byProduct.get(p.id) ?? []), ...(byCategory.get(p.familiaId) ?? [])],
      }),
    };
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
               (coalesce(p."codigoBarras", '') <> '' OR coalesce(c."deFabrica", false))
                 AS "tieneCodigoBarras",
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
          WHERE "businessId" = ${companyId}
          ${inVisibleDeposits(companyId, Prisma.sql`"ubicacionId"`)} GROUP BY 1
        ) l ON l."productoId" = p."id"
        LEFT JOIN (
          SELECT "productoId", count(*)::int AS "fotos" FROM "ProductoFoto"
          WHERE "businessId" = ${companyId} GROUP BY 1
        ) f ON f."productoId" = p."id"
        LEFT JOIN (
          SELECT "productoId", array_agg("codigo") AS "codigos",
                 bool_or("deFabrica") AS "deFabrica"
          FROM (
            SELECT "productoId", "valor" AS "codigo",
                   "tipo" IN ('EAN13', 'EAN8', 'UPC', 'GTIN14') AS "deFabrica"
            FROM "IdentificadorProducto"
            WHERE "businessId" = ${companyId} AND "activo"
            UNION ALL
            SELECT "productoId", "codigoBarras", true FROM "Presentacion"
            WHERE "businessId" = ${companyId} AND "activo" AND "codigoBarras" IS NOT NULL
          ) k GROUP BY 1
        ) c ON c."productoId" = p."id"
        LEFT JOIN (
          SELECT "productoId", array_agg(DISTINCT "proveedorId") AS "proveedores",
                 array_remove(array_agg("codigoProveedor"), NULL) AS "codigosProveedor"
          FROM (
            SELECT "productoId", "proveedorId", "codigoProveedor" FROM "ProductoProveedor"
            WHERE "businessId" = ${companyId} AND ${purchases}
            UNION ALL
            -- A supplier's products are also the ones ever bought from it, linked or not.
            SELECT i."productoId", b."proveedorId", NULL FROM "CompraItem" i
            JOIN "Compra" b ON b."id" = i."compraId" AND b."businessId" = i."businessId"
            WHERE i."businessId" = ${companyId} AND ${purchases}
          ) q GROUP BY 1
        ) s ON s."productoId" = p."id"
        WHERE p."businessId" = ${companyId}
      ) x`;
    return JSON.parse(filas ?? '[]') as LightRow[];
  }

  /** One page of what matches, with the cards and the options of every filter. */
  async search(companyId: string, holder: RoleHolder, query: Record<string, unknown>) {
    const { db, rows, names } = await this.load(companyId, holder, 'productos');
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
    const { db, rows, names } = await this.load(companyId, holder, 'productos');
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
      tarjetas: found.tarjetas,
      products,
    };
  }

  /**
   * One page of a screen of products (Stock, Etiquetas y QR, Ofertas, Precios): the rows with what
   * that screen needs, its number cards and its options. Each controller asks for its permission.
   */
  async view(
    companyId: string,
    holder: RoleHolder,
    query: Record<string, unknown>,
    view: ProductView,
  ) {
    const { db, rows, names, noticeDays } = await this.load(companyId, holder, view);
    const found = searchProducts(rows, names, productSearchParams(query, view), {
      view,
      noticeDays,
    });
    const byId = new Map(rows.map((r) => [r.id, r]));
    return {
      db,
      rows,
      noticeDays,
      ids: found.ids,
      filas: found.pageIds.flatMap((id) => byId.get(id) ?? []),
      resultados: {
        total: found.total,
        pagina: found.pagina,
        paginas: found.paginas,
        porPagina: found.porPagina,
        tarjetas: found.tarjetasVista,
        opciones: found.opciones,
        sugerencias: found.sugerencias,
      },
    };
  }

  /**
   * BR-SRC-010/011: every product that matches, for an action over all the results. The filters
   * are applied again here, never trusted from the screen; up to MAX_IDS.
   */
  async ids(
    companyId: string,
    holder: RoleHolder,
    query: Record<string, unknown>,
    view: ProductView = 'productos',
  ) {
    const { ids, resultados } = await this.view(companyId, holder, query, view);
    return { ids: ids.slice(0, MAX_IDS), total: resultados.total, maximo: MAX_IDS };
  }
}
