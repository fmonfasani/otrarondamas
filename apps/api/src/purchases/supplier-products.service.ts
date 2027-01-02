import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { PurchasesService } from './purchases.service';

const toNumber = (value: Prisma.Decimal | null) => (value === null ? null : value.toNumber());

/**
 * The purchase suggestion brings each product to twice its minimum stock: enough to not be low
 * again right away. The person edits the quantities before creating the order.
 */
export function suggestedQuantity(available: number, minimum: number): number {
  return Math.max(1, Math.ceil(minimum * 2 - available));
}

/**
 * F2b (Owner 2026-12-12): what to order from a supplier, in its unit. The base units needed become
 * its boxes (rounded up), then a whole number of its multiple, never under its minimum.
 */
export function purchaseQuantity(
  neededBase: number,
  factor: number,
  minimum: number | null,
  multiple: number | null,
): number {
  const step = multiple && multiple > 0 ? multiple : 1;
  let units = Math.ceil(neededBase / factor - 1e-9);
  units = Math.ceil(units / step - 1e-9) * step;
  if (minimum && units < minimum) units = Math.ceil(minimum / step - 1e-9) * step;
  return Math.round(Math.max(units, step) * 10_000) / 10_000;
}

const presentationSelect = { select: { id: true, nombre: true, factorConversion: true } } as const;

/**
 * D-PROC-12: the other supplier's offer when it is cheaper per base unit than the usual supplier's
 * cost, or when the usual one has no cost; null otherwise. Prices are per base unit.
 */
export function cheaperThan(
  offer: { proveedor: { id: string; nombre: string }; costo: number } | undefined,
  usualCost: number | null,
): { proveedor: { id: string; nombre: string }; costoUnidadBase: number } | null {
  if (!offer) return null;
  if (usualCost !== null && offer.costo >= usualCost) return null;
  return { proveedor: offer.proveedor, costoUnidadBase: offer.costo };
}

/**
 * OR-B4-052 (stage D1) — the products each supplier provides (its code, last cost, last purchase and
 * whether it is the usual supplier), and the purchase suggestion: the products under their minimum
 * stock, grouped by their usual supplier, ready to become a draft purchase. Everything is read and
 * written through the business's scoped client.
 */
@Injectable()
export class SupplierProductsService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly inventory: InventoryService,
    private readonly purchases: PurchasesService,
  ) {}

  private async supplierOrFail(companyId: string, supplierId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const supplier = await db.proveedor.findFirst({ where: { id: supplierId } });
    if (!supplier) throw new NotFoundException('Proveedor no encontrado');
    return supplier;
  }

  async list(companyId: string, supplierId: string) {
    await this.supplierOrFail(companyId, supplierId);
    const db = this.prismaFactory.forCompany(companyId);
    const links = await db.productoProveedor.findMany({
      where: { proveedorId: supplierId },
      include: {
        Producto: { select: { nombre: true, codigoInterno: true, costo: true } },
        Presentacion: presentationSelect,
      },
      orderBy: { Producto: { nombre: 'asc' } },
    });
    return links.map((link) => ({
      productoId: link.productoId,
      nombre: link.Producto.nombre,
      codigoInterno: link.Producto.codigoInterno,
      codigoProveedor: link.codigoProveedor,
      costoUnitario: toNumber(link.costoUnitario),
      ultimaCompra: link.ultimaCompra?.toISOString() ?? null,
      habitual: link.habitual,
      presentacionId: link.presentacionId,
      presentacion: link.Presentacion
        ? {
            nombre: link.Presentacion.nombre,
            factor: link.Presentacion.factorConversion.toNumber(),
          }
        : null,
      pedidoMinimo: toNumber(link.pedidoMinimo),
      multiplo: toNumber(link.multiplo),
      listaFecha: link.listaFecha?.toISOString() ?? null,
    }));
  }

  /**
   * D-PROC-12 / PROC-V09: every supplier of a product, to choose where to buy. The cost is compared
   * per base unit (a box of 12 at $1.200 is $100 each); suppliers without a cost go last. The
   * decision stays with the person: nothing here changes the usual supplier.
   */
  async compare(companyId: string, productId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const product = await db.producto.findFirst({
      where: { id: productId },
      select: { id: true, nombre: true, codigoInterno: true, costo: true, stockMinimo: true },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    const [links, stock] = await Promise.all([
      db.productoProveedor.findMany({
        where: { productoId: productId },
        include: {
          Proveedor: { select: { id: true, nombre: true, activo: true, plazoPagoDias: true } },
          Presentacion: presentationSelect,
        },
      }),
      db.lote.aggregate({ where: { productoId: productId }, _sum: { cantidad: true } }),
    ]);
    const rows = links.map((link) => {
      const factor = link.Presentacion?.factorConversion.toNumber() ?? 1;
      const base = toNumber(link.costoUnitario);
      return {
        proveedorId: link.proveedorId,
        proveedor: link.Proveedor.nombre,
        activo: link.Proveedor.activo,
        plazoPagoDias: link.Proveedor.plazoPagoDias,
        codigoProveedor: link.codigoProveedor,
        habitual: link.habitual,
        presentacion: link.Presentacion ? { nombre: link.Presentacion.nombre, factor } : null,
        costoUnidadBase: base,
        costoCaja: base === null ? null : Math.round(base * factor * 100) / 100,
        pedidoMinimo: toNumber(link.pedidoMinimo),
        multiplo: toNumber(link.multiplo),
        listaFecha: link.listaFecha?.toISOString() ?? null,
        ultimaCompra: link.ultimaCompra?.toISOString() ?? null,
      };
    });
    rows.sort((a, b) => {
      if (a.activo !== b.activo) return a.activo ? -1 : 1;
      if (a.costoUnidadBase === null)
        return b.costoUnidadBase === null ? a.proveedor.localeCompare(b.proveedor) : 1;
      if (b.costoUnidadBase === null) return -1;
      return a.costoUnidadBase - b.costoUnidadBase || a.proveedor.localeCompare(b.proveedor);
    });
    return {
      producto: {
        id: product.id,
        nombre: product.nombre,
        codigoInterno: product.codigoInterno,
        costo: toNumber(product.costo),
        stockMinimo: toNumber(product.stockMinimo),
        stock: toNumber(stock._sum.cantidad) ?? 0,
      },
      proveedores: rows,
    };
  }

  /** Links a product to the supplier (or changes the link); marking it usual unmarks the previous one. */
  async save(
    companyId: string,
    supplierId: string,
    productId: string,
    data: {
      codigoProveedor?: string | null;
      costoUnitario?: number | null;
      habitual?: boolean;
      presentacionId?: string | null;
      pedidoMinimo?: number | null;
      multiplo?: number | null;
      listaFecha?: string | null;
    },
  ) {
    await this.supplierOrFail(companyId, supplierId);
    const db = this.prismaFactory.forCompany(companyId);
    const product = await db.producto.findFirst({ where: { id: productId }, select: { id: true } });
    if (!product) throw new NotFoundException('Producto no encontrado');
    if (data.presentacionId) {
      const box = await db.presentacion.findFirst({
        where: { id: data.presentacionId, productoId: productId, activo: true },
        select: { id: true },
      });
      if (!box) throw new BadRequestException('Esa presentación no es de este producto.');
    }
    // F2b: a cost typed by hand is today's list unless a date comes with it.
    const listDate =
      data.listaFecha !== undefined
        ? data.listaFecha
          ? new Date(data.listaFecha)
          : null
        : data.costoUnitario != null
          ? new Date()
          : undefined;
    const fields = {
      ...(data.presentacionId === undefined ? {} : { presentacionId: data.presentacionId }),
      ...(data.pedidoMinimo === undefined ? {} : { pedidoMinimo: data.pedidoMinimo }),
      ...(data.multiplo === undefined ? {} : { multiplo: data.multiplo }),
      ...(listDate === undefined ? {} : { listaFecha: listDate }),
      ...(data.codigoProveedor === undefined
        ? {}
        : { codigoProveedor: data.codigoProveedor?.trim() || null }),
      ...(data.costoUnitario === undefined ? {} : { costoUnitario: data.costoUnitario }),
      ...(data.habitual === undefined ? {} : { habitual: data.habitual }),
    };
    return db.$transaction(async (tx) => {
      if (data.habitual) {
        await tx.productoProveedor.updateMany({
          where: { productoId: productId, habitual: true, NOT: { proveedorId: supplierId } },
          data: { habitual: false },
        });
      }
      // findFirst + create/update: companyScopeExtension has no tenant handling for upsert.
      const link = await tx.productoProveedor.findFirst({
        where: { productoId: productId, proveedorId: supplierId },
        select: { id: true },
      });
      return link
        ? tx.productoProveedor.update({ where: { id: link.id }, data: fields })
        : tx.productoProveedor.create({
            data: {
              businessId: companyId,
              productoId: productId,
              proveedorId: supplierId,
              ...fields,
            },
          });
    });
  }

  async remove(companyId: string, supplierId: string, productId: string) {
    await this.supplierOrFail(companyId, supplierId);
    const db = this.prismaFactory.forCompany(companyId);
    const { count } = await db.productoProveedor.deleteMany({
      where: { proveedorId: supplierId, productoId: productId },
    });
    if (count === 0) throw new NotFoundException('Ese producto no está en el proveedor');
    return { quitados: count };
  }

  /** The products under their minimum stock, by usual supplier (or without one). */
  async suggestion(companyId: string) {
    const low = await this.inventory.consolidatedStock(companyId, undefined, true);
    const ids = low.map((row) => row.productoId);
    const db = this.prismaFactory.forCompany(companyId);
    const [products, links] = await Promise.all([
      db.producto.findMany({ where: { id: { in: ids } }, select: { id: true, costo: true } }),
      db.productoProveedor.findMany({
        // BR-PROC-005: an inactive usual supplier does not group the suggestion.
        where: { productoId: { in: ids }, habitual: true, Proveedor: { activo: true } },
        include: {
          Proveedor: { select: { id: true, nombre: true } },
          Presentacion: presentationSelect,
        },
      }),
    ]);
    // D-PROC-12: an active supplier that lists the product cheaper per base unit than the usual one.
    const offers = await db.productoProveedor.findMany({
      where: {
        productoId: { in: ids },
        habitual: false,
        costoUnitario: { not: null },
        Proveedor: { activo: true },
      },
      select: {
        productoId: true,
        costoUnitario: true,
        Proveedor: { select: { id: true, nombre: true } },
      },
    });
    const cheapestOf = new Map<
      string,
      { proveedor: { id: string; nombre: string }; costo: number }
    >();
    for (const offer of offers) {
      const cost = toNumber(offer.costoUnitario);
      if (cost === null) continue;
      const best = cheapestOf.get(offer.productoId);
      if (!best || cost < best.costo)
        cheapestOf.set(offer.productoId, { proveedor: offer.Proveedor, costo: cost });
    }
    const costOf = new Map(products.map((p) => [p.id, p.costo]));
    const usualOf = new Map(links.map((link) => [link.productoId, link]));
    const groups = new Map<
      string,
      { proveedor: { id: string; nombre: string } | null; productos: unknown[] }
    >();
    for (const row of low) {
      const link = usualOf.get(row.productoId);
      const key = link?.proveedorId ?? '';
      if (!groups.has(key)) groups.set(key, { proveedor: link?.Proveedor ?? null, productos: [] });
      // F2b: in the supplier's box, minimum and multiple; the cost is per that unit.
      const factor = link?.Presentacion?.factorConversion.toNumber() ?? 1;
      const baseCost = toNumber(link?.costoUnitario ?? costOf.get(row.productoId) ?? null);
      groups.get(key)!.productos.push({
        productoId: row.productoId,
        nombre: row.nombre,
        codigoInterno: row.codigoInterno,
        variante: row.variante,
        codigoProveedor: link?.codigoProveedor ?? null,
        disponible: row.disponible,
        stockMinimo: row.stockMinimo,
        cantidadSugerida: purchaseQuantity(
          suggestedQuantity(row.disponible, row.stockMinimo),
          factor,
          toNumber(link?.pedidoMinimo ?? null),
          toNumber(link?.multiplo ?? null),
        ),
        unidadCompra: link?.Presentacion ? { nombre: link.Presentacion.nombre, factor } : null,
        costoUnitario: baseCost === null ? null : Math.round(baseCost * factor * 100) / 100,
        masBarato: cheaperThan(
          cheapestOf.get(row.productoId),
          link ? toNumber(link.costoUnitario) : null,
        ),
      });
    }
    // Suppliers by name, and the products without a usual supplier last.
    return [...groups.values()].sort((a, b) =>
      !a.proveedor ? 1 : !b.proveedor ? -1 : a.proveedor.nombre.localeCompare(b.proveedor.nombre),
    );
  }

  /** A draft purchase from the suggestion, at each product's last cost with that supplier. */
  async draftFromSuggestion(
    companyId: string,
    userId: string,
    supplierId: string,
    items: Array<{ productoId: string; cantidad: number }>,
  ) {
    await this.supplierOrFail(companyId, supplierId);
    const db = this.prismaFactory.forCompany(companyId);
    const ids = items.map((i) => i.productoId);
    const [products, links] = await Promise.all([
      db.producto.findMany({ where: { id: { in: ids } }, select: { id: true, costo: true } }),
      db.productoProveedor.findMany({
        where: { proveedorId: supplierId, productoId: { in: ids } },
        include: { Presentacion: { select: { id: true, factorConversion: true, activo: true } } },
      }),
    ]);
    if (products.length !== new Set(ids).size)
      throw new NotFoundException('Producto no encontrado');
    const productCost = new Map(products.map((p) => [p.id, p.costo]));
    const linkOf = new Map(links.map((l) => [l.productoId, l]));
    return this.purchases.createPurchase(
      companyId,
      {
        proveedorId: supplierId,
        items: items.map((item) => {
          // F2b: quantities come in the supplier's box; the order keeps it (cost per box).
          const link = linkOf.get(item.productoId);
          const box = link?.Presentacion?.activo ? link.Presentacion : null;
          const baseCost = Number(link?.costoUnitario ?? productCost.get(item.productoId));
          const factor = box ? box.factorConversion.toNumber() : 1;
          return {
            productoId: item.productoId,
            cantidadPedida: item.cantidad,
            costoUnitario: Math.round(baseCost * factor * 10_000) / 10_000,
            ...(box ? { presentacionId: box.id } : {}),
          };
        }),
      },
      userId,
    );
  }
}
