import { Injectable, NotFoundException } from '@nestjs/common';
import { EstadoPedido, Prisma, UnidadBase } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import {
  BEST_SELLERS_DAYS,
  browse,
  suggest,
  type BrowseParams,
  type CatalogRow,
} from './store-catalog';
import { currentOffers } from '../offers/current-offers';
import { sellingPrice, type PriceShown } from '../offers/offer-price';
import { bestLinePrice } from '../offers/best-price';
import { lotsOf, storeStock } from '../branches/branch-stock';
import { reservedByProduct } from '../inventory/reservations';
import { unitListPrice } from '../catalog/presentations';
import { storedAttributes } from '../catalog/product-attributes';
import { fitToStock, type CartLineState } from './cart-stock';
import { PUBLIC_PRODUCT } from '../moderation/suspension';
import { photoAdjustOf, STORE_PHOTO_SELECT, storePhotoRef } from '../catalog/product-photos';
import type { Ajuste } from '../catalog/photo-adjust';

/** Orders whose units count as sold: from confirmed on, and not cancelled or failed. */
const SOLD_ORDER_STATES: EstadoPedido[] = [
  'CONFIRMADO',
  'EN_PREPARACION',
  'LISTO',
  'ASIGNADO',
  'EN_CAMINO',
  'ENTREGADO',
  'PARCIALMENTE_ENTREGADO',
];

type StoreRow = CatalogRow & {
  precio: string;
  precioSinDescuento: string | null;
  descuentoPorcentaje: number | null;
  /** The offer that sets the price (stage C3), with its end, for the «Oferta» mark. */
  oferta: PriceShown['oferta'];
  /** The first photo (OR-B4-046 rule 12), shown in the store's list. */
  foto: string | null;
  /** SSD-CAT-FOTO-001 §24.3: its adjustment, applied when it is shown. */
  fotoAjuste: Ajuste | null;
};

/** What the store shows of a product in a list (no cost, no internal counts). */
const publicItem = (row: StoreRow) => ({
  productoId: row.productoId,
  nombre: row.nombre,
  marca: row.marca,
  codigoInterno: row.codigoInterno,
  familiaId: row.familiaId,
  subfamiliaId: row.subfamiliaId,
  unidadBase: row.unidadBase,
  destacado: row.destacado,
  foto: row.foto,
  fotoAjuste: row.fotoAjuste,
  precio: row.precio,
  precioSinDescuento: row.precioSinDescuento,
  descuentoPorcentaje: row.descuentoPorcentaje,
  oferta: row.oferta,
  disponible: row.stockTotal > 0,
  stockTotal: row.stockTotal,
});

/** What someone put in their cart: a product, how it is sold and how many, as sold. */
export type CartPick = { productoId: string; presentacionId: string | null; cantidad: number };

/** That line today: the price the store charges for one, and whether it can still be bought. */
export type CartLineToday = CartPick & {
  nombre: string;
  presentacion: string | null;
  unidadBase: UnidadBase;
  /** Base units in one: a pack x6 holds 6. */
  factor: number;
  foto: string | null;
  precio: string;
  /** The price before an offer or a discount, when one lowers it. */
  precioSinDescuento: string | null;
  /** Base units of the product left in the store; its lines share them. */
  stock: number;
  estado: CartLineState;
};

const sumBy = (rows: Array<{ productoId: string; cantidad: Prisma.Decimal }>) => {
  const totals = new Map<string, number>();
  for (const r of rows)
    totals.set(r.productoId, (totals.get(r.productoId) ?? 0) + Number(r.cantidad));
  return totals;
};

/**
 * OR-B4-047 — the practical store over the Catálogo (OR-B4-046): search without accents,
 * categories with counts, filters, order, best sellers, paging, suggestions and the product page.
 * Everything is read through the Business's scoped client, so another Business's products never
 * enter the listing. The rules themselves live in store-catalog.ts.
 */
@Injectable()
export class StoreCatalogService {
  constructor(private readonly prismaFactory: CompanyScopedPrismaService) {}

  /** The published products, with their price, stock and (when asked) units sold in 30 days. */
  private async rows(
    companyId: string,
    options: { hideOutOfStock: boolean; withSales: boolean },
  ): Promise<StoreRow[]> {
    const db = this.prismaFactory.forCompany(companyId);
    const published = PUBLIC_PRODUCT;
    const since = new Date(Date.now() - BEST_SELLERS_DAYS * 24 * 60 * 60 * 1000);
    const [products, batches, photos, sales, orders] = await Promise.all([
      db.producto.findMany({
        where: published,
        select: {
          id: true,
          nombre: true,
          marca: true,
          codigoInterno: true,
          familiaId: true,
          subfamiliaId: true,
          unidadBase: true,
          destacado: true,
          createdAt: true,
          precioMinorista: true,
          descuentoPorcentaje: true,
        },
      }),
      // D-SUC-10 A: the store sells what the branch that prepares its orders has.
      storeStock((of) =>
        db.lote.findMany({
          where: { Producto: published, ...lotsOf(of) },
          select: { productoId: true, cantidad: true },
        }),
      ),
      db.productoFoto.findMany({
        where: { Producto: published },
        orderBy: { orden: 'asc' },
        select: { ...STORE_PHOTO_SELECT, productoId: true },
      }),
      options.withSales
        ? db.ventaItem.findMany({
            where: { Venta: { estado: 'CONFIRMADA', createdAt: { gte: since } } },
            select: { productoId: true, cantidad: true },
          })
        : [],
      options.withSales
        ? db.pedidoItem.findMany({
            where: { Pedido: { estado: { in: SOLD_ORDER_STATES }, createdAt: { gte: since } } },
            select: { productoId: true, cantidad: true },
          })
        : [],
    ]);
    const stock = sumBy(batches);
    // OR-B4-049: the store offers what is available; what confirmed orders reserved is promised.
    const reserved = await storeStock((of) => reservedByProduct(db, of, [...stock.keys()]));
    for (const [productId, quantity] of reserved) {
      stock.set(productId, Math.max(0, (stock.get(productId) ?? 0) - quantity));
    }
    const sold = sumBy([...sales, ...orders]);
    // OR-B4-046 §4.4, stage C3: the store sees every offer in force, «solo tienda» included.
    const offers = await currentOffers(db, products, 'tienda');
    const cover = new Map<string, { ref: string; ajuste: Ajuste | null }>();
    for (const photo of photos)
      if (!cover.has(photo.productoId))
        cover.set(photo.productoId, { ref: storePhotoRef(photo), ajuste: photoAdjustOf(photo) });
    const rows = products.map((p) => {
      const price = sellingPrice(p.precioMinorista, p.descuentoPorcentaje, offers.get(p.id) ?? []);
      return {
        productoId: p.id,
        nombre: p.nombre,
        marca: p.marca,
        codigoInterno: p.codigoInterno,
        familiaId: p.familiaId,
        subfamiliaId: p.subfamiliaId,
        unidadBase: p.unidadBase,
        destacado: p.destacado,
        createdAt: p.createdAt,
        precioCentavos: Math.round(Number(price.precio) * 100),
        stockTotal: stock.get(p.id) ?? 0,
        vendidos: sold.get(p.id) ?? 0,
        foto: cover.get(p.id)?.ref ?? null,
        fotoAjuste: cover.get(p.id)?.ajuste ?? null,
        ...price,
        enOferta: price.precioSinDescuento !== null,
      };
    });
    return options.hideOutOfStock ? rows.filter((r) => r.stockTotal > 0) : rows;
  }

  private async hierarchy(companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const [familias, subfamilias] = await Promise.all([
      db.familia.findMany({
        where: { activo: true },
        select: { id: true, nombre: true },
        orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
      }),
      db.subfamilia.findMany({
        where: { activo: true },
        select: { id: true, nombre: true, familiaId: true, prefijo: true },
        orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
      }),
    ]);
    return {
      familias,
      subfamilias: subfamilias.map((s) => ({ ...s, general: s.prefijo === 'GEN' })),
    };
  }

  /**
   * Marketplace, step 3 — what Wapsell's search across stores reads of one store: the products a
   * customer can buy now (with stock), with the store's own price, the name of its category and
   * the units sold in 30 days.
   */
  async available(companyId: string) {
    const [rows, familias] = await Promise.all([
      this.rows(companyId, { hideOutOfStock: true, withSales: true }),
      this.prismaFactory.forCompany(companyId).familia.findMany({
        where: { activo: true },
        select: { id: true, nombre: true },
      }),
    ]);
    const categories = new Map(familias.map((f) => [f.id, f.nombre]));
    return rows.map((r) => ({
      ...publicItem(r),
      categoria: categories.get(r.familiaId) ?? null,
      precioCentavos: r.precioCentavos,
      vendidos: r.vendidos,
      createdAt: r.createdAt,
      enOferta: r.enOferta,
    }));
  }

  /** The store listing: one page plus the facets the customer can still pick from. */
  async browse(companyId: string, params: BrowseParams, settings: { hideOutOfStock: boolean }) {
    const [rows, hierarchy] = await Promise.all([
      this.rows(companyId, {
        hideOutOfStock: settings.hideOutOfStock,
        withSales: params.orden === 'vendidos',
      }),
      this.hierarchy(companyId),
    ]);
    const result = browse(rows, params, hierarchy);
    return { ...result, productos: result.productos.map(publicItem) };
  }

  /** Suggestions while typing: a few products and the categories whose name matches. */
  async suggestions(companyId: string, q: string, settings: { hideOutOfStock: boolean }) {
    const [rows, hierarchy] = await Promise.all([
      this.rows(companyId, { hideOutOfStock: settings.hideOutOfStock, withSales: false }),
      this.hierarchy(companyId),
    ]);
    const found = suggest(rows, q, hierarchy.familias);
    return {
      productos: found.productos.map((r) => ({
        productoId: r.productoId,
        nombre: r.nombre,
        marca: r.marca,
        precio: r.precio,
      })),
      categorias: found.categorias,
    };
  }

  /** What can be sold of each product: OR-B4-049, what confirmed orders reserved is not available. */
  private async stockLeft(
    db: ReturnType<CompanyScopedPrismaService['forCompany']>,
    productIds: string[],
  ): Promise<Map<string, number>> {
    const [batches, reserved] = await Promise.all([
      storeStock((of) =>
        db.lote.findMany({
          where: { productoId: { in: productIds }, ...lotsOf(of) },
          select: { productoId: true, cantidad: true },
        }),
      ),
      storeStock((of) => reservedByProduct(db, of, productIds)),
    ]);
    const stock = sumBy(batches);
    for (const [id, quantity] of reserved) {
      stock.set(id, Math.max(0, (stock.get(id) ?? 0) - quantity));
    }
    return stock;
  }

  /**
   * OR-B4-063 — the lines of a cart as they stand today, in the order they come: name, photo, the
   * price the store charges (the lowest one, as in the checkout) and how many fit in what is left.
   *
   * Whoever has no account in the store sees only what it publishes, as in its window: anything
   * else is left out of the answer. Its customers may also hold what it shared with them in the
   * chat (OR-B4-046 rule 2), and what is no longer sold comes back saying so.
   */
  async cartLines(
    companyId: string,
    picks: readonly CartPick[],
    { publicOnly, wholesale = false }: { publicOnly: boolean; wholesale?: boolean },
  ): Promise<CartLineToday[]> {
    if (picks.length === 0) return [];
    const db = this.prismaFactory.forCompany(companyId);
    const products = await db.producto.findMany({
      where: {
        id: { in: [...new Set(picks.map((p) => p.productoId))] },
        ...(publicOnly ? PUBLIC_PRODUCT : {}),
      },
      select: {
        id: true,
        nombre: true,
        unidadBase: true,
        activo: true,
        publicado: true,
        suspendidoAt: true,
        familiaId: true,
        precioMinorista: true,
        precioMayorista: true,
        descuentoPorcentaje: true,
        ProductoFoto: { orderBy: { orden: 'asc' }, take: 1, select: STORE_PHOTO_SELECT },
        Presentacion: {
          where: {
            id: { in: picks.flatMap((p) => p.presentacionId ?? []) },
            ...(publicOnly ? { activo: true } : {}),
          },
          select: {
            id: true,
            nombre: true,
            activo: true,
            factorConversion: true,
            precioManual: true,
          },
        },
      },
    });
    const [stock, offers] = await Promise.all([
      this.stockLeft(
        db,
        products.map((p) => p.id),
      ),
      currentOffers(db, products, 'tienda'),
    ]);
    const byId = new Map(products.map((p) => [p.id, p]));
    const found = picks.flatMap((pick) => {
      const product = byId.get(pick.productoId);
      const presentation = product?.Presentacion.find((p) => p.id === pick.presentacionId) ?? null;
      if (!product || (pick.presentacionId && !presentation)) return [];
      const list = unitListPrice(product.precioMinorista, presentation);
      const price = bestLinePrice({
        list,
        productDiscount: product.descuentoPorcentaje,
        offers: offers.get(product.id) ?? [],
        // OR-B4-051 (D6): a wholesale customer sees their price.
        wholesale: wholesale ? product.precioMayorista : null,
      });
      const factor = presentation?.factorConversion ?? new Prisma.Decimal(1);
      const reduced = price.origen === 'OFERTA' || price.origen === 'DESCUENTO_PRODUCTO';
      const line = {
        productoId: product.id,
        presentacionId: presentation?.id ?? null,
        cantidad: pick.cantidad,
        nombre: product.nombre,
        presentacion: presentation?.nombre ?? null,
        unidadBase: product.unidadBase,
        factor: factor.toNumber(),
        // The photos of an unpublished product are not served.
        foto:
          product.publicado && product.ProductoFoto[0]
            ? storePhotoRef(product.ProductoFoto[0])
            : null,
        precio: price.precioEfectivo.times(factor).toFixed(2),
        precioSinDescuento: reduced ? list.times(factor).toFixed(2) : null,
        stock: stock.get(product.id) ?? 0,
      };
      const sold = product.activo && !product.suspendidoAt && (presentation?.activo ?? true);
      return [{ line, sold }];
    });
    const fit = fitToStock(found.map(({ line, sold }) => ({ ...line, sold })));
    return found.map(({ line }, i) => ({ ...line, ...fit[i] }));
  }

  /**
   * The product page of a published product. A product without stock is still shown, as «Sin
   * stock», even when the Business hides those from the listing: someone may have its link.
   */
  async product(companyId: string, productId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const product = await db.producto.findFirst({
      where: { id: productId, ...PUBLIC_PRODUCT },
      select: {
        id: true,
        nombre: true,
        marca: true,
        codigoInterno: true,
        descripcion: true,
        atributos: true,
        unidadBase: true,
        destacado: true,
        precioMinorista: true,
        descuentoPorcentaje: true,
        familiaId: true,
        Familia: { select: { id: true, nombre: true } },
        Subfamilia: { select: { id: true, nombre: true, prefijo: true } },
        ProductoFoto: { orderBy: { orden: 'asc' }, select: STORE_PHOTO_SELECT },
        // F1d: the other ways it is sold (pack x6…), for the selector on the product page.
        Presentacion: {
          where: { activo: true },
          orderBy: [{ orden: 'asc' }, { factorConversion: 'asc' }],
          select: { id: true, nombre: true, factorConversion: true, precioManual: true },
        },
      },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    const stockTotal = (await this.stockLeft(db, [product.id])).get(product.id) ?? 0;
    const offers =
      (await currentOffers(db, [{ id: product.id, familiaId: product.familiaId }], 'tienda')).get(
        product.id,
      ) ?? [];
    // F1d: each presentation at the price the cart will charge — the unit price as sold in it
    // (with discount or offer), times the units it holds; available while the stock covers one.
    const presentaciones = product.Presentacion.map((p) => ({
      presentacionId: p.id,
      nombre: p.nombre,
      factor: Number(p.factorConversion),
      precio: new Prisma.Decimal(
        sellingPrice(unitListPrice(product.precioMinorista, p), product.descuentoPorcentaje, offers)
          .precio,
      )
        .times(p.factorConversion)
        .toFixed(2),
      disponible: stockTotal >= Number(p.factorConversion),
    }));
    return {
      productoId: product.id,
      nombre: product.nombre,
      marca: product.marca,
      codigoInterno: product.codigoInterno,
      descripcion: product.descripcion,
      atributos: storedAttributes(product.atributos),
      unidadBase: product.unidadBase,
      destacado: product.destacado,
      // SSD-CAT-FOTO-001 BR-FOTO-005: the name of each photo says which file the store shows.
      fotos: product.ProductoFoto.map(storePhotoRef),
      // §24.3: the adjustment of each photo, in the same order (null: as it is).
      ajustes: product.ProductoFoto.map(photoAdjustOf),
      categoria: product.Familia,
      subcategoria:
        product.Subfamilia.prefijo === 'GEN'
          ? null
          : { id: product.Subfamilia.id, nombre: product.Subfamilia.nombre },
      ...sellingPrice(product.precioMinorista, product.descuentoPorcentaje, offers),
      disponible: stockTotal > 0,
      stockTotal,
      presentaciones,
    };
  }
}
