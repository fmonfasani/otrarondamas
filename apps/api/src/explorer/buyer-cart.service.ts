import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompradorService } from '../auth/comprador/comprador.service';
import { BusinessContextService } from '../business-context/business-context.service';
import { CartService } from '../cart/cart.service';
import { autoRepliesOf, isOpenAt } from '../messaging/auto-replies';
import { offeredDelivery } from '../negocio/envio';
import { brandOf, publicBrand } from '../negocio/marca';
import { transferOf, transferReady } from '../negocio/transferencia';
import { MercadoPagoAccountService } from '../payments/mercadopago/mercadopago-account.service';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { NO_ONLINE_PAYMENTS, ORDERS_OPEN_SELECT, ordersClosedReason } from '../store/orders-closed';
import {
  StoreCatalogService,
  type CartLineToday,
  type CartPick,
} from '../store/store-catalog.service';
import { CART_OF_BLOCKED } from '../store-blocks/blocks';
import { StoreBlocksService } from '../store-blocks/store-blocks.service';
import type { CartStoreDto } from './dto/cart.dto';

/** One store of «Tu carrito»: its lines today and what the customer needs to know to pay there. */
export type CartStore = {
  nombre: string;
  slug: string;
  marca: ReturnType<typeof publicBrand>;
  abiertoAhora: boolean | null;
  entrega: { envio: boolean; retiro: boolean };
  /** Why it cannot be paid online right now, in the customer's words; null when it can. */
  noCobra: string | null;
  /** The cart is in the buyer's account; otherwise it only lives in their phone. */
  guardado: boolean;
  /** The buyer blocked this store (OR-B4-065): the lines stay, and it cannot be paid. */
  bloqueada: boolean;
  lineas: CartLineToday[];
};

type Account = Awaited<ReturnType<CompradorService['storeAccounts']>>[number];

/** Repeated lines of the same product and presentation are one. */
function joined(items: CartStoreDto['items']): CartPick[] {
  const lines = new Map<string, CartPick>();
  for (const { productoId, presentacionId = null, cantidad } of items) {
    const key = `${productoId}|${presentacionId ?? ''}`;
    const line = lines.get(key);
    if (line) line.cantidad += cantidad;
    else lines.set(key, { productoId, presentacionId, cantidad });
  }
  return [...lines.values()];
}

/**
 * OR-B4-063 (Owner, 2026-12-23) — «Tu carrito», one place for what the customer picked in every
 * store. Each store still has its own cart, sells and charges its own part.
 *
 * What a business gets to see does not change: a cart is saved with a store only when the buyer
 * already is its customer. In any other store the lines stay in the phone and here they only get
 * today's price; that business hears of the person when they go to pay (CompradorService.enterBusiness).
 *
 * Stores are read one after another: this answers visitors too, and must not take every
 * connection of the database at once.
 */
@Injectable()
export class BuyerCartService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly businesses: BusinessContextService,
    private readonly buyers: CompradorService,
    private readonly catalog: StoreCatalogService,
    private readonly carts: CartService,
    private readonly mercadoPago: MercadoPagoAccountService,
    private readonly blocks: StoreBlocksService,
  ) {}

  /** What a phone holds, at today's price. Nothing is saved. */
  async price(stores: readonly CartStoreDto[]): Promise<CartStore[]> {
    const priced: CartStore[] = [];
    for (const store of stores) {
      const found = await this.visitorStore(store);
      if (found) priced.push(found);
    }
    return priced;
  }

  /** The carts the buyer left open, in the stores where they are a customer. */
  async saved(compradorId: string): Promise<CartStore[]> {
    const tiendas: CartStore[] = [];
    for (const account of await this.buyers.storeAccounts(compradorId)) {
      if (account.carrito.length === 0) continue;
      const picks = account.carrito.map(({ productoId, presentacionId, cantidad, factor }) => ({
        productoId,
        presentacionId,
        cantidad: new Prisma.Decimal(cantidad).dividedBy(factor).toNumber(),
      }));
      tiendas.push(await this.customerStore(account, picks));
    }
    return this.withBlocks(compradorId, tiendas);
  }

  /**
   * Leaves the cart of each of these stores as the buyer has it on the screen: saved where they are
   * a customer, only priced elsewhere. What a store no longer sells is not saved again.
   */
  async save(compradorId: string, stores: readonly CartStoreDto[]): Promise<CartStore[]> {
    const accounts = new Map(
      (await this.buyers.storeAccounts(compradorId)).map((a) => [a.slug, a]),
    );
    const saved: CartStore[] = [];
    for (const store of stores) {
      const account = accounts.get(store.slug);
      if (!account) {
        const priced = await this.visitorStore(store);
        if (priced) saved.push(priced);
        continue;
      }
      const shown = await this.customerStore(account, joined(store.items));
      await this.carts.setItems(
        account.clienteId,
        account.businessId,
        shown.lineas.filter((line) => line.estado !== 'NO_SE_VENDE'),
      );
      saved.push(shown);
    }
    return this.withBlocks(compradorId, saved);
  }

  private async withBlocks(compradorId: string, stores: CartStore[]): Promise<CartStore[]> {
    if (stores.length === 0) return stores;
    const blocked = await this.blocks.hiddenFrom(compradorId);
    return stores.map((store) =>
      blocked.has(store.slug) ? { ...store, bloqueada: true, noCobra: CART_OF_BLOCKED } : store,
    );
  }

  private async customerStore(account: Account, picks: CartPick[]): Promise<CartStore> {
    const [store, lineas] = await Promise.all([
      this.storefront(account.businessId),
      this.catalog.cartLines(account.businessId, picks, {
        publicOnly: false,
        wholesale: account.esMayorista,
      }),
    ]);
    return { ...store, guardado: true, bloqueada: false, lineas };
  }

  /** Null when no store has that address (any more). */
  private async visitorStore({ slug, items }: CartStoreDto): Promise<CartStore | null> {
    const context = await this.businesses.resolveForAnonymous(slug).catch((error: unknown) => {
      if (error instanceof NotFoundException) return null;
      throw error;
    });
    if (!context) return null;
    const [store, lineas] = await Promise.all([
      this.storefront(context.businessId),
      this.catalog.cartLines(context.businessId, joined(items), { publicOnly: true }),
    ]);
    return { ...store, guardado: false, bloqueada: false, lineas };
  }

  private async storefront(businessId: string, now = new Date()) {
    const business = await this.prismaFactory.forCompany(businessId).empresa.findUniqueOrThrow({
      where: { id: businessId },
      select: { nombre: true, slug: true, configuracion: true, ...ORDERS_OPEN_SELECT },
    });
    const closed = ordersClosedReason(business, now);
    // D-PAY-22: the store charges online with Mercado Pago, or by transfer to its account.
    const transfer = transferOf(business.configuracion);
    const online =
      closed === null &&
      ((transfer.activo && transferReady(transfer)) ||
        (await this.mercadoPago.takesOnlinePayments(businessId)));
    return {
      nombre: business.nombre,
      slug: business.slug,
      marca: publicBrand(brandOf(business.configuracion)),
      abiertoAhora: isOpenAt(autoRepliesOf(business.configuracion).horario, now),
      entrega: offeredDelivery(business.configuracion),
      noCobra: closed ?? (online ? null : NO_ONLINE_PAYMENTS),
    };
  }
}
