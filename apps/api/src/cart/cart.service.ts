import { Prisma } from '@prisma/client';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { currentOffers } from '../offers/current-offers';
import { sellingPrice } from '../offers/offer-price';
import { bestLinePrice } from '../offers/best-price';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { lineInBaseUnits, unitListPrice } from '../catalog/presentations';

/**
 * C5B Cart Service — Multi-Tenant Isolation
 *
 * IMPORTANT: Cart and CartItem models are NOT included in CompanyScopedPrisma's
 * automatic filtering (MODELS_WITH_COMPANY_ID). This means every query MUST
 * explicitly include businessId validation. Do not add Cart queries without
 * verifying businessId scoping.
 *
 * Pattern: Use `where: { id, cart: { businessId } }` for CartItem queries,
 * or `where: { id, businessId }` for Cart queries. Verify at query time,
 * not post-query.
 */
@Injectable()
export class CartService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly inventoryService: InventoryService,
  ) {}

  async getOrCreateCart(customerId: string, businessId: string) {
    const db = this.prismaFactory.forCompany(businessId);

    // Verify customer exists and belongs to this business
    const customer = await db.cliente.findFirst({
      where: { id: customerId, businessId: businessId, activo: true },
      select: { id: true },
    });
    if (!customer) {
      throw new NotFoundException('Cliente no encontrado o inactivo en este negocio');
    }

    let cart = await db.cart.findFirst({
      where: { customerId, businessId },
      include: {
        CartItem: { include: { Producto: { select: { nombre: true, precioMinorista: true } } } },
      },
    });

    if (!cart) {
      cart = await db.cart.create({
        data: {
          customerId,
          businessId,
          CartItem: { create: [] },
        },
        include: {
          CartItem: { include: { Producto: { select: { nombre: true, precioMinorista: true } } } },
        },
      });
    }

    // Answer exactly what GET /cart/:id answers (owner decision 2026-11-09),
    // so the two endpoints cannot drift apart.
    return this.getCart(cart.id, businessId);
  }

  /**
   * F1c: `cantidad` comes in the chosen presentation («2» packs) and is stored in base units with
   * the presentation's factor, one line per product and presentation.
   */
  async addItem(
    cartId: string,
    productoId: string,
    cantidad: number,
    businessId: string,
    presentacionId: string | null = null,
  ) {
    if (cantidad <= 0) {
      throw new BadRequestException('Cantidad debe ser mayor a 0');
    }

    const db = this.prismaFactory.forCompany(businessId);

    // Verify cart exists
    const cart = await db.cart.findFirst({
      where: { id: cartId, businessId },
      select: { id: true, customerId: true },
    });
    if (!cart) {
      throw new NotFoundException('Carrito no encontrado');
    }

    // Verify product exists and belongs to this business
    const product = await db.producto.findFirst({
      where: { id: productoId, businessId, activo: true },
      select: { id: true, nombre: true, unidadBase: true },
    });
    if (!product) {
      throw new NotFoundException('Producto no encontrado o inactivo en este negocio');
    }
    const presentation = presentacionId
      ? await db.presentacion.findFirst({
          where: { id: presentacionId, productoId, activo: true },
          select: { factorConversion: true },
        })
      : null;
    if (presentacionId && !presentation) {
      throw new NotFoundException('Presentación no encontrada o inactiva');
    }
    const line = lineInBaseUnits(
      product.unidadBase,
      cantidad,
      presentation?.factorConversion ?? null,
    );
    if ('problem' in line) throw new BadRequestException(line.problem);

    // Verify stock availability (informative only, the cart does not reserve). OR-B4-049: what
    // confirmed orders reserved is not available.
    const stocks = await this.inventoryService.consolidatedStock(businessId);
    const productStock = stocks.find((s) => s.productoId === productoId);
    const availableStock = productStock?.disponible ?? 0;
    // Every line of the product counts (the bottle and the pack draw on the same stock).
    const inCart = await db.cartItem.aggregate({
      where: { cartId, productoId, Cart: { businessId } },
      _sum: { cantidad: true },
    });
    if (availableStock < line.cantidad + Number(inCart._sum.cantidad ?? 0)) {
      throw new BadRequestException(
        `Stock insuficiente para ${product.nombre}. Disponible: ${availableStock}`,
      );
    }

    // Check if item already exists in cart
    // SECURITY: Include Cart.businessId in where to prevent cross-tenant access
    const existingItem = await db.cartItem.findFirst({
      where: {
        cartId,
        productoId,
        presentacionId,
        Cart: { businessId }, // Explicit businessId validation at query time
      },
    });

    let item;
    if (existingItem) {
      // Atomic increment, constrained again by cart and tenant to avoid a
      // time-of-check/time-of-use gap between lookup and mutation.
      const updated = await db.cartItem.updateMany({
        where: { id: existingItem.id, cartId, Cart: { businessId } },
        data: { cantidad: { increment: line.cantidad } },
      });
      if (updated.count !== 1) {
        throw new NotFoundException('Item del carrito no encontrado');
      }
      item = await db.cartItem.findFirstOrThrow({
        where: { id: existingItem.id, cartId, Cart: { businessId } },
        include: { Producto: { select: { nombre: true, precioMinorista: true } } },
      });
    } else {
      // Create new item
      item = await db.cartItem.create({
        data: {
          businessId,
          cartId,
          productoId,
          presentacionId,
          factor: line.factor,
          cantidad: line.cantidad,
        },
        include: { Producto: { select: { nombre: true, precioMinorista: true } } },
      });
    }

    return item;
  }

  /**
   * OR-B4-063 — the customer's cart left exactly as «Tu carrito» shows it, in one go: the lines come
   * as StoreCatalogService.cartLines read them (this business's products, whole packs, within the
   * stock). Lines that stay keep their place; two saves at once go one after the other.
   */
  async setItems(
    customerId: string,
    businessId: string,
    lines: ReadonlyArray<{
      productoId: string;
      presentacionId: string | null;
      /** As sold: packs when the line is a pack of `factor` units. */
      cantidad: number;
      factor: number;
    }>,
  ) {
    const db = this.prismaFactory.forCompany(businessId);
    const key = (line: { productoId: string; presentacionId: string | null }) =>
      `${line.productoId}|${line.presentacionId ?? ''}`;
    const units = (line: { cantidad: number; factor: number }) =>
      new Prisma.Decimal(line.cantidad).times(line.factor);
    const wanted = new Map(lines.map((line) => [key(line), line]));
    await db.cart.createMany({ data: [{ customerId, businessId }], skipDuplicates: true });
    await db.$transaction(async (tx) => {
      // Touching the cart first makes a second save wait for this one.
      const cart = await tx.cart.update({
        where: { customerId_businessId: { customerId, businessId } },
        data: { updatedAt: new Date() },
        select: { id: true },
      });
      const own = { cartId: cart.id, Cart: { businessId } };
      const saved = await tx.cartItem.findMany({
        where: own,
        select: { id: true, productoId: true, presentacionId: true, cantidad: true },
      });
      const kept = new Set(saved.map(key).filter((k) => wanted.has(k)));
      await tx.cartItem.deleteMany({
        where: {
          ...own,
          id: { in: saved.filter((item) => !kept.has(key(item))).map((item) => item.id) },
        },
      });
      for (const item of saved) {
        const line = wanted.get(key(item));
        if (!line || units(line).equals(item.cantidad)) continue;
        await tx.cartItem.updateMany({
          where: { ...own, id: item.id },
          data: { cantidad: units(line), factor: line.factor },
        });
      }
      const now = Date.now();
      const added = [...wanted.values()].filter((line) => !kept.has(key(line)));
      await tx.cartItem.createMany({
        data: added.map((line, i) => ({
          businessId,
          cartId: cart.id,
          productoId: line.productoId,
          presentacionId: line.presentacionId,
          factor: line.factor,
          cantidad: units(line),
          // One millisecond apart, so they are read back in this order.
          createdAt: new Date(now + i),
        })),
      });
    });
  }

  async updateItemQuantity(
    cartId: string,
    cartItemId: string,
    cantidad: number,
    businessId: string,
  ) {
    if (cantidad <= 0) {
      throw new BadRequestException('Cantidad debe ser mayor a 0');
    }

    const db = this.prismaFactory.forCompany(businessId);

    // SECURITY: Include Cart.businessId in where clause for primary validation
    // Do not rely on post-query checks alone (defense in depth)
    const item = await db.cartItem.findFirst({
      where: {
        id: cartItemId,
        cartId,
        Cart: { businessId }, // Validate item, route cart, and tenant at query time
      },
      include: { Cart: true, Producto: true },
    });

    if (!item) {
      throw new NotFoundException('Item del carrito no encontrado');
    }

    // F1c: the quantity comes in the line's presentation; stored in base units.
    const line = lineInBaseUnits(
      item.Producto.unidadBase,
      cantidad,
      item.presentacionId ? item.factor : null,
    );
    if ('problem' in line) throw new BadRequestException(line.problem);

    // Verify stock availability (OR-B4-049: without what confirmed orders reserved), counting
    // the product's other lines too.
    const stocks = await this.inventoryService.consolidatedStock(businessId);
    const productStock = stocks.find((s) => s.productoId === item.productoId);
    const availableStock = productStock?.disponible ?? 0;
    const others = await db.cartItem.aggregate({
      where: { cartId, productoId: item.productoId, NOT: { id: cartItemId }, Cart: { businessId } },
      _sum: { cantidad: true },
    });
    if (availableStock < line.cantidad + Number(others._sum.cantidad ?? 0)) {
      throw new BadRequestException(`Stock insuficiente. Disponible: ${availableStock}`);
    }

    const updated = await db.cartItem.updateMany({
      where: { id: cartItemId, cartId, Cart: { businessId } },
      data: { cantidad: line.cantidad },
    });
    if (updated.count !== 1) {
      throw new NotFoundException('Item del carrito no encontrado');
    }

    return db.cartItem.findFirstOrThrow({
      where: { id: cartItemId, cartId, Cart: { businessId } },
      include: { Producto: { select: { nombre: true, precioMinorista: true } } },
    });
  }

  async removeItem(cartId: string, cartItemId: string, businessId: string) {
    const db = this.prismaFactory.forCompany(businessId);

    // SECURITY: Include Cart.businessId in where clause for primary validation
    const deleted = await db.cartItem.deleteMany({
      where: { id: cartItemId, cartId, Cart: { businessId } },
    });

    if (deleted.count !== 1) {
      throw new NotFoundException('Item del carrito no encontrado');
    }
  }

  /**
   * OR-B4-029: the cart must belong to this Customer in this Business. A cart of someone
   * else answers exactly like a missing one (404), so ids reveal nothing.
   */
  async assertOwnedCart(cartId: string, customerId: string, businessId: string) {
    const db = this.prismaFactory.forCompany(businessId);
    const cart = await db.cart.findFirst({
      where: { id: cartId, customerId, businessId },
      select: { id: true },
    });
    if (!cart) {
      throw new NotFoundException('Carrito no encontrado');
    }
  }

  async getCart(cartId: string, businessId: string) {
    const db = this.prismaFactory.forCompany(businessId);

    const cart = await db.cart.findFirst({
      where: { id: cartId, businessId },
      include: {
        CartItem: {
          include: {
            Producto: {
              select: {
                id: true,
                nombre: true,
                familiaId: true,
                precioMinorista: true,
                precioMayorista: true,
                descuentoPorcentaje: true,
              },
            },
            Presentacion: {
              select: { id: true, nombre: true, factorConversion: true, precioManual: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!cart) {
      throw new NotFoundException('Carrito no encontrado');
    }

    return this.withPrices(db, cart);
  }

  /**
   * OR-B4-046 §4.4, stage C3: each line carries the price the store charges today (`precio`), with
   * the product's discount or the best offer in force (never both), and the offer behind it.
   */
  private async withPrices<
    C extends {
      CartItem: Array<{
        cantidad: Prisma.Decimal;
        Presentacion?: {
          nombre: string;
          factorConversion: Prisma.Decimal;
          precioManual: Prisma.Decimal | null;
        } | null;
        Producto: {
          id: string;
          familiaId: string;
          precioMinorista: Prisma.Decimal;
          descuentoPorcentaje: Prisma.Decimal | null;
          precioMayorista: Prisma.Decimal | null;
        };
      }>;
      customerId?: string | null;
    },
  >(db: ReturnType<CompanyScopedPrismaService['forCompany']>, cart: C) {
    const offers = await currentOffers(
      db,
      cart.CartItem.map((item) => item.Producto),
      'tienda',
    );
    // OR-B4-051 (D6): a wholesale customer sees their price; the lowest candidate wins (D5).
    const wholesale = cart.customerId
      ? ((
          await db.cliente.findFirst({
            where: { id: cart.customerId },
            select: { esMayorista: true },
          })
        )?.esMayorista ?? false)
      : false;
    return {
      ...cart,
      CartItem: cart.CartItem.map((item) => {
        const shown = sellingPrice(
          item.Producto.precioMinorista,
          item.Producto.descuentoPorcentaje,
          offers.get(item.Producto.id) ?? [],
        );
        const presentation = item.Presentacion ?? null;
        const line = bestLinePrice({
          // F1c: per base unit; a presentation with a manual price brings its own.
          list: unitListPrice(item.Producto.precioMinorista, presentation),
          productDiscount: item.Producto.descuentoPorcentaje,
          offers: offers.get(item.Producto.id) ?? [],
          wholesale: wholesale ? item.Producto.precioMayorista : null,
        });
        const factor = presentation ? presentation.factorConversion : new Prisma.Decimal(1);
        return {
          ...item,
          // Price of one unit as sold: one pack when the line is a presentation.
          precio: line.precioEfectivo.times(factor).toFixed(2),
          presentacion: presentation?.nombre ?? null,
          cantidadPresentacion: new Prisma.Decimal(item.cantidad).dividedBy(factor).toNumber(),
          oferta: line.origen === 'OFERTA' ? shown.oferta : null,
        };
      }),
    };
  }

  async clearCart(cartId: string, businessId: string) {
    const db = this.prismaFactory.forCompany(businessId);

    const cart = await db.cart.findFirst({
      where: { id: cartId, businessId },
    });

    if (!cart) {
      throw new NotFoundException('Carrito no encontrado');
    }

    await db.cartItem.deleteMany({
      where: { cartId, Cart: { businessId } },
    });
  }

  async getCartForCustomer(customerId: string, businessId: string) {
    const db = this.prismaFactory.forCompany(businessId);

    const cart = await db.cart.findFirst({
      where: { customerId, businessId },
      include: {
        CartItem: {
          include: {
            Producto: {
              select: {
                id: true,
                nombre: true,
                familiaId: true,
                precioMinorista: true,
                precioMayorista: true,
                descuentoPorcentaje: true,
              },
            },
            Presentacion: {
              select: { id: true, nombre: true, factorConversion: true, precioManual: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    return cart ? this.withPrices(db, cart) : cart;
  }

  async assertCartBelongsToCustomer(cartId: string, customerId: string, businessId: string) {
    const db = this.prismaFactory.forCompany(businessId);

    const cart = await db.cart.findFirst({
      where: { id: cartId, customerId, businessId },
      select: { id: true },
    });

    if (!cart) {
      throw new ForbiddenException('El carrito no pertenece a este cliente');
    }
  }
}
