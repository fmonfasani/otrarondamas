import { soldAs } from '../catalog/presentations';
import { ACCEPT_MINUTES } from '../orders/order-states';
import { OrderNoticeService } from '../customer-notices/order-notice.service';
import { OrderEventsService } from '../orders/order-events.service';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  captureAttribution,
  passCheckoutCaptureToOrder,
  type CodeGiven,
} from '../attribution/attribution-capture';
import { recordAudit } from '../auditoria/audit-catalog';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { InventoryService } from '../inventory/inventory.service';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { CustomersService } from '../customers/customers.service';
import { CreateOrderDto } from './dto/create-order.dto';
import { currentOffers } from '../offers/current-offers';
import { sellingPrice } from '../offers/offer-price';
import { bestLinePrice } from '../offers/best-price';
import { lineInBaseUnits, unitListPrice } from '../catalog/presentations';
import { ORDERS_OPEN_SELECT, ordersClosedReason } from './orders-closed';
import { storeStock } from '../branches/branch-stock';
import { currentCombos, storeCombos } from '../combos/combo-reader';
import { applyCombos, splitComboPrice } from '../combos/combo-price';

// Same pattern as sales.service.ts/inventory.service.ts: the client of
// CompanyScopedPrismaService.forCompany() is a dynamic type from Prisma
// Client Extensions, it does not fit the base Prisma.TransactionClient.
type CompanyScopedClient = ReturnType<CompanyScopedPrismaService['forCompany']>;
type CompanyScopedTx = Parameters<Parameters<CompanyScopedClient['$transaction']>[0]>[0];

/**
 * OR-B4-054, fase 2b — how the customer receives the order, already checked against the store
 * (pickup offered; delivery inside the radius, fee computed by the server). The fee is all the
 * courier's and stays apart from `total`, which is still what the products cost.
 */
export type OrderDelivery = {
  tipoEntrega: 'RETIRO' | 'ENVIO';
  direccionEntrega: string | null;
  indicacionesEntrega: string | null;
  latEntrega: number | null;
  lngEntrega: number | null;
  kmEntrega: number | null;
  costoEnvio: number;
};

/** OR-B4-055 — an unpaid checkout lapses after this many minutes (OR-B4-054). */
export const CHECKOUT_MINUTES = 30;

/** OR-B4-055 (Owner, 2026-11-27): the store has 3 minutes to accept a paid order. */
export { ACCEPT_MINUTES };

/** A line priced by the server and frozen in a checkout. */
export type PricedLine = {
  productoId: string;
  /** F1c: the presentation chosen and its factor; checkouts frozen before F1c have neither. */
  presentacionId?: string | null;
  factor?: number;
  /** In base units. */
  cantidad: number;
  precioUnitario: string;
  ofertaId: string | null;
  origenPrecio: Prisma.PedidoItemUncheckedCreateInput['origenPrecio'];
  descuentoFidelizacionPorcentaje: Prisma.PedidoItemUncheckedCreateInput['descuentoFidelizacionPorcentaje'];
  reglaFidelizacionId: string | null;
  /** SSD-CAT-COMBO-001 (BR-COMBO-013): the combo this line was sold in; checkouts before have none. */
  comboId?: string | null;
};

/** An order's total from its lines: unit price x quantity, less the line's loyalty %. */
export function orderTotal(
  lines: Array<{
    precioUnitario: string | number | Prisma.Decimal;
    cantidad: string | number | Prisma.Decimal;
    descuentoFidelizacionPorcentaje?: string | number | Prisma.Decimal | null;
  }>,
): number {
  const total = lines.reduce((acc, line) => {
    const gross = Number(line.precioUnitario) * Number(line.cantidad);
    const loyalty = line.descuentoFidelizacionPorcentaje
      ? Number(line.descuentoFidelizacionPorcentaje)
      : 0;
    return acc + gross * (1 - loyalty / 100);
  }, 0);
  return Math.round(total * 100) / 100;
}

/**
 * The online store of each Business (RF-06), reached by its public slug (`/:slug/tienda`) or from
 * the chat. The Business is always explicit: the single-store mode (TIENDA_EMPRESA_ID) is gone
 * (Owner, 2026-11-25).
 */
@Injectable()
export class StoreService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly inventoryService: InventoryService,
    private readonly loyaltyService: LoyaltyService,
    private readonly customersService: CustomersService,
    @Optional() private readonly orderNotices?: OrderNoticeService,
    @Optional() private readonly orderEvents?: OrderEventsService,
  ) {}

  private companyId(explicitCompanyId?: string): string {
    // Fails closed: the store never guesses a Business.
    if (!explicitCompanyId) {
      throw new InternalServerErrorException('Falta el negocio de la tienda');
    }
    return explicitCompanyId;
  }

  /**
   * Public catalog — reuses InventoryService.consolidatedStock() for
   * availability (RF-06: 'availability will be updated according to the
   * system stock'), without duplicating that computation. It adds the price,
   * which that method does not expose (designed for the internal panel,
   * where the price is already seen elsewhere).
   *
   * familiaId/subfamiliaId (Online Store design spec): category navigation
   * in addition to the text search — passed as is to consolidatedStock(),
   * which already knows how to filter by them.
   *
   * OR-B4-046: the store shows only the Catálogo (published products), featured
   * first. A published product without stock shows «Sin stock», unless the
   * Business chose to hide those (`hideOutOfStock`, from its settings).
   */
  async catalog(
    search?: string,
    familyId?: string,
    subfamilyId?: string,
    companyId?: string,
    options: { hideOutOfStock?: boolean } = {},
  ) {
    const resolvedCompanyId = this.companyId(companyId);
    const db = this.prismaFactory.forCompany(resolvedCompanyId);
    const listed = await storeStock((of) =>
      this.inventoryService.consolidatedStock(
        resolvedCompanyId,
        search,
        undefined,
        familyId,
        subfamilyId,
        { publishedOnly: true, of },
      ),
    );
    // OR-B4-049: the store offers what is available (what confirmed orders reserved is promised).
    const stock = options.hideOutOfStock ? listed.filter((s) => s.disponible > 0) : listed;

    const products = await db.producto.findMany({
      where: { id: { in: stock.map((s) => s.productoId) } },
      select: { id: true, familiaId: true, precioMinorista: true, descuentoPorcentaje: true },
    });
    const productById = new Map(products.map((p) => [p.id, p]));
    // OR-B4-046 §4.4, stage C3: the store sees every offer in force.
    const offers = await currentOffers(db, products, 'tienda');

    // Cost, stockMinimo or any other internal field is never exposed —
    // consolidatedStock() already filters to activo=true, here only the public
    // price is added. Phase 6 (RF-06/RF-04): single, global discount over
    // precioMinorista, without quantity/customer rules (D-01/D-02 are still
    // undefined).
    return stock.map((item) => {
      const product = productById.get(item.productoId);
      const price = sellingPrice(
        product?.precioMinorista ?? new Prisma.Decimal(0),
        product?.descuentoPorcentaje ?? null,
        offers.get(item.productoId) ?? [],
      );
      return {
        productoId: item.productoId,
        nombre: item.nombre,
        codigoInterno: item.codigoInterno,
        familiaId: item.familiaId,
        subfamiliaId: item.subfamiliaId,
        tipoId: item.tipoId,
        subtipoId: item.subtipoId,
        unidadBase: item.unidadBase,
        destacado: item.destacado,
        ...price,
        disponible: item.disponible > 0,
        stockTotal: item.disponible,
      };
    });
  }

  /**
   * Active Familia/Subfamilia, to build the filter chips of the public
   * catalog (Online Store design spec) — same criterion as
   * CatalogHierarchyController (internal panel), but without Tipo/Subtipo
   * (the store filter only goes down to Subfamilia) and without auth.
   */
  async hierarchy(companyId?: string) {
    const resolvedCompanyId = this.companyId(companyId);
    const db = this.prismaFactory.forCompany(resolvedCompanyId);
    const [families, subfamilies] = await Promise.all([
      db.familia.findMany({
        where: { activo: true },
        orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
      }),
      db.subfamilia.findMany({
        where: { activo: true },
        orderBy: [{ orden: 'asc' }, { nombre: 'asc' }],
      }),
    ]);
    return { familias: families, subfamilias: subfamilies };
  }

  /**
   * The order's lines priced on the server, never from the request (INV-12): published products
   * (or every active one from the chat), units available now, and the lowest price among the
   * product's discount, the offer, a wholesale price and the loyalty discount (OR-B4-051).
   */
  private async priceLines(
    companyId: string,
    requested: Array<{ productoId: string; presentacionId: string | null; cantidad: number }>,
    existingCustomer: { id: string; esMayorista: boolean } | null,
    channelOrigen: string,
    catalogOnly: boolean,
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    const productIds = [...new Set(requested.map((i) => i.productoId))];
    // OR-B4-046 rule 2: the store sells the Catálogo (published products). A signed-in customer
    // may also order what the Business shared in the chat (a chat checkout passes
    // catalogOnly: false), since the chat sells every active product.
    const products = await db.producto.findMany({
      where: {
        id: { in: productIds },
        activo: true,
        suspendidoAt: null,
        // Owner 2026-12-25: the store does not sell a product shown without a photo.
        ...(catalogOnly ? { publicado: true, ProductoFoto: { some: {} } } : {}),
      },
    });
    const productById = new Map(products.map((p) => [p.id, p]));
    // F1c: the presentations asked for, active and of the same product (the scoped client only
    // finds this business's).
    const presentationIds = requested.flatMap((i) => (i.presentacionId ? [i.presentacionId] : []));
    const presentations = presentationIds.length
      ? await db.presentacion.findMany({ where: { id: { in: presentationIds }, activo: true } })
      : [];
    const presentationById = new Map(presentations.map((p) => [p.id, p]));

    const toPrice = requested.map((item) => {
      const product = productById.get(item.productoId);
      if (!product) throw new BadRequestException(`Producto ${item.productoId} no disponible`);
      const presentation = item.presentacionId ? presentationById.get(item.presentacionId) : null;
      if (item.presentacionId && presentation?.productoId !== product.id) {
        throw new BadRequestException(
          `La presentación pedida de «${product.nombre}» no está disponible`,
        );
      }
      const base = lineInBaseUnits(
        product.unidadBase,
        item.cantidad,
        presentation?.factorConversion ?? null,
      );
      if ('problem' in base) throw new BadRequestException(`${product.nombre}: ${base.problem}`);
      return { product, presentation: presentation ?? null, ...base };
    });

    // Validate stock availability, adding every presentation of the same product (no deduction
    // and no reservation: see above).
    const wanted = new Map<string, number>();
    for (const line of toPrice) {
      wanted.set(line.product.id, (wanted.get(line.product.id) ?? 0) + line.cantidad);
    }
    const productsWithStock = await this.inventoryService.storeStockOf(companyId);
    for (const [productoId, cantidad] of wanted) {
      const product = productsWithStock.find((p) => p.productoId === productoId);
      if (!product || product.disponible < cantidad) {
        const available = product?.disponible ?? 0;
        throw new BadRequestException(
          `Stock insuficiente para ${productoId}: disponible ${available}, solicitado ${cantidad}`,
        );
      }
    }

    const customerLevel = existingCustomer
      ? await this.customersService.calculateLevel(companyId, existingCustomer.id)
      : 'NUEVO';
    const activeRules = await this.loyaltyService.listActiveRules(companyId);
    // OR-B4-046 §4.4, stage C3: the store (web) sees every offer in force; an order taken in the
    // chat skips the «solo tienda» ones. The product's discount and the offer never add up.
    const offers = await currentOffers(
      db,
      products,
      channelOrigen === 'web' ? 'tienda' : 'mostrador',
    );

    // Price frozen from the catalog at the time of the order — same criterion
    // as SalesService (INV-12): a price sent by the client is never accepted.
    // OR-B4-051 rule 2 replaces the earlier owner confirmation that the loyalty % stacked on top of
    // the product's discount: now every discount competes and the lowest price wins (D5).
    const lines = toPrice.map(({ product, presentation, cantidad, factor }) => {
      const loyaltyDiscount = this.loyaltyService.calculateApplicableDiscount(
        activeRules,
        customerLevel,
        {
          familiaId: product.familiaId,
          subfamiliaId: product.subfamiliaId,
          tipoId: product.tipoId,
          subtipoId: product.subtipoId,
          marca: product.marca,
          cantidad,
        },
      );
      // OR-B4-051 (D5, D6): the product's discount, the offer, a wholesale customer's price and the
      // loyalty discount compete; the lowest wins and nothing adds up (no payment-method discount
      // in orders: rule 1 keeps it at the counter).
      const price = bestLinePrice({
        // F1c: per base unit; a presentation with a manual price brings its own.
        list: unitListPrice(product.precioMinorista, presentation),
        productDiscount: product.descuentoPorcentaje,
        offers: offers.get(product.id) ?? [],
        wholesale: existingCustomer?.esMayorista ? product.precioMayorista : null,
        loyalty: loyaltyDiscount
          ? { reglaId: loyaltyDiscount.reglaId, porcentaje: loyaltyDiscount.descuentoPorcentaje }
          : null,
      });
      return {
        productoId: product.id,
        presentacionId: presentation?.id ?? null,
        factor,
        cantidad,
        precioUnitario: price.precioUnitario.toFixed(2),
        ofertaId: price.ofertaId,
        origenPrecio: price.origen as PricedLine['origenPrecio'],
        descuentoFidelizacionPorcentaje: price.descuentoFidelizacionPorcentaje,
        reglaFidelizacionId: price.reglaFidelizacionId,
        comboId: null as string | null,
        /** What one base unit costs this customer loose; only to compare with combos. */
        efectivo: price.precioEfectivo,
      };
    });
    return this.withCombos(db, lines);
  }

  /**
   * SSD-CAT-COMBO-001 (BR-COMBO-010..013, D-COMBO-03/04/11 A) — the combos the order completes.
   * Only the lines sold by the base unit count (D-COMBO-10). A combo is only made when it is cheaper
   * than its products at their best loose price for this customer, the one that saves the most
   * first; its price is shared among its units to the cent, and each product of the combo becomes
   * its own line (COMBO, with the combo's id). The stock is still taken product by product.
   */
  private async withCombos<
    L extends {
      productoId: string;
      presentacionId: string | null;
      cantidad: number;
      efectivo: Prisma.Decimal;
    },
  >(db: Parameters<typeof currentCombos>[0], lines: L[]) {
    const strip = (line: L): Omit<L, 'efectivo'> => {
      const { efectivo, ...kept } = line;
      void efectivo;
      return kept;
    };
    const loose = lines.filter((l) => !l.presentacionId);
    const units = new Map(loose.map((l) => [l.productoId, new Prisma.Decimal(l.cantidad)]));
    const prices = new Map(loose.map((l) => [l.productoId, l.efectivo]));
    const combos = await currentCombos(db, [...units.keys()]);
    if (combos.length === 0) return lines.map(strip);
    const { applied, left } = applyCombos(combos, units, prices);
    if (applied.length === 0) return lines.map(strip);
    const comboLines = applied.flatMap(({ combo, veces }) =>
      splitComboPrice(combo.precio, combo.componentes).map((part) => ({
        productoId: part.productoId,
        presentacionId: null,
        factor: 1,
        cantidad: part.cantidad.times(veces).toNumber(),
        precioUnitario: part.precioUnitario.toFixed(2),
        ofertaId: null,
        origenPrecio: 'COMBO' as PricedLine['origenPrecio'],
        descuentoFidelizacionPorcentaje: null,
        reglaFidelizacionId: null,
        comboId: combo.id,
      })),
    );
    const rest = lines.flatMap((line) => {
      if (line.presentacionId) return [strip(line)];
      const cantidad = left.get(line.productoId)?.toNumber() ?? line.cantidad;
      return cantidad > 0 ? [{ ...strip(line), cantidad }] : [];
    });
    return [...rest, ...comboLines];
  }

  /** SSD-CAT-COMBO-001 COMBO-V03 — the combos the store shows (BR-COMBO-008). */
  async combos(companyId: string) {
    return storeCombos(this.prismaFactory.forCompany(companyId));
  }

  /**
   * OR-B4-053 — what one unit costs this customer today when they order it from the store
   * (the chat's product card shows it): the same competition of discounts as an order.
   */
  async customerUnitPrice(companyId: string, productoId: string, customerId: string | null) {
    const db = this.prismaFactory.forCompany(companyId);
    const product = await db.producto.findFirst({ where: { id: productoId, activo: true } });
    if (!product) return null;
    const customer = customerId
      ? await db.cliente.findFirst({ where: { id: customerId }, select: { esMayorista: true } })
      : null;
    const level = customer
      ? await this.customersService.calculateLevel(companyId, customerId as string)
      : 'NUEVO';
    const rules = await this.loyaltyService.listActiveRules(companyId);
    const loyalty = this.loyaltyService.calculateApplicableDiscount(rules, level, {
      familiaId: product.familiaId,
      subfamiliaId: product.subfamiliaId,
      tipoId: product.tipoId,
      subtipoId: product.subtipoId,
      marca: product.marca,
      cantidad: 1,
    });
    const offers = await currentOffers(db, [product], 'tienda');
    const price = bestLinePrice({
      list: product.precioMinorista,
      productDiscount: product.descuentoPorcentaje,
      offers: offers.get(product.id) ?? [],
      wholesale: customer?.esMayorista ? product.precioMayorista : null,
      loyalty: loyalty
        ? { reglaId: loyalty.reglaId, porcentaje: loyalty.descuentoPorcentaje }
        : null,
    });
    return orderTotal([
      {
        precioUnitario: price.precioUnitario.toFixed(2),
        cantidad: 1,
        descuentoFidelizacionPorcentaje: price.descuentoFidelizacionPorcentaje,
      },
    ]).toFixed(2);
  }

  /**
   * Tracking without login: anyone with the order id can query its status.
   * It does not expose another customer's data (the id is an unguessable
   * UUID, there is no public order listing) nor internal fields like
   * usuarioId.
   */
  /**
   * OR-B4-055 — the customer closes the open order (the cart, which grows freely) to pay it. The
   * lines and prices are frozen here, with the delivery; nothing reaches the store until Mercado
   * Pago approves the payment (closeCheckout). Unpaid, it lapses after 30 minutes.
   */
  async openCheckout(
    customerId: string,
    items: CreateOrderDto['items'],
    companyId: string,
    {
      delivery,
      channel = 'web',
      conversationId = null,
      observaciones = null,
      medioPago = 'MERCADOPAGO',
      atribucion: code,
    }: {
      delivery?: OrderDelivery;
      channel?: string;
      conversationId?: string | null;
      observaciones?: string | null;
      /** D-PAY-22: how the customer will pay it. */
      medioPago?: 'MERCADOPAGO' | 'transferencia';
      /** SSD-ATR-001: the creator's code it came with (web store only, D-ATR-10 A). */
      atribucion?: CodeGiven;
    } = {},
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    const customer = await db.cliente.findFirst({
      where: { id: customerId },
      select: { id: true, esMayorista: true },
    });
    if (!customer) throw new NotFoundException('Cliente no encontrado');
    const business = await db.empresa.findUnique({
      where: { id: companyId },
      select: ORDERS_OPEN_SELECT,
    });
    const closed = business && ordersClosedReason(business);
    if (closed) throw new ConflictException(closed);
    // One line per product and presentation (F1c), adding repeated ones.
    const requested = new Map<
      string,
      { productoId: string; presentacionId: string | null; cantidad: number }
    >();
    for (const item of items) {
      const presentacionId = item.presentacionId ?? null;
      const key = `${item.productoId}|${presentacionId ?? ''}`;
      const line = requested.get(key);
      if (line) line.cantidad += item.cantidad;
      else
        requested.set(key, {
          productoId: item.productoId,
          presentacionId,
          cantidad: item.cantidad,
        });
    }
    const toPrice = [...requested.values()];
    // OR-B4-046 rule 2: a signed-in customer (every checkout has one) may also order what the
    // business shared in the chat, published in the Catálogo or not; only active products.
    const lines = await this.priceLines(companyId, toPrice, customer, channel, false);
    // D-ATR-08 A: the code waits on the checkout, written in its own transaction.
    return db.$transaction(async (tx: CompanyScopedTx) => {
      const checkout = await tx.checkoutPedido.create({
        data: {
          businessId: companyId,
          clienteId: customer.id,
          canalOrigen: channel,
          lineas: lines as unknown as Prisma.InputJsonValue,
          total: orderTotal(lines),
          ...delivery,
          observaciones,
          conversationId,
          medioPago,
          venceAt: new Date(Date.now() + CHECKOUT_MINUTES * 60_000),
        } satisfies Prisma.CheckoutPedidoUncheckedCreateInput,
      });
      const atribucion = code
        ? await captureAttribution(tx, companyId, { tipo: 'CHECKOUT', id: checkout.id }, code)
        : undefined;
      return { ...checkout, ...(atribucion ? { atribucion } : {}) };
    });
  }

  /**
   * OR-B4-055 — Mercado Pago approved the payment: the checkout becomes the store's order
   * (RECIBIDO; the database gives it its N°), exactly once. A checkout that lapsed is still
   * honoured: the customer paid. Returns the order, and whether this call created it.
   *
   * D-PAY-27 (`transfer`): the business confirmed that the customer's transfer arrived, while it
   * could (confirmarAntes). The order is born without the 3 minutes to accept (the business just
   * looked at it) and with the transfer recorded as an approved payment (BR-PAY-039).
   */
  async closeCheckout(
    companyId: string,
    checkoutId: string,
    { transfer }: { transfer?: { userId: string } } = {},
  ) {
    const db = this.prismaFactory.forCompany(companyId);
    const created = await db.$transaction(async (tx: CompanyScopedTx) => {
      const claimed = await tx.checkoutPedido.updateMany({
        where: transfer
          ? {
              id: checkoutId,
              medioPago: 'transferencia',
              estado: 'ESPERA_TRANSFERENCIA',
              confirmarAntes: { gt: new Date() },
            }
          : { id: checkoutId, medioPago: 'MERCADOPAGO', estado: { in: ['PENDIENTE', 'VENCIDO'] } },
        data: { estado: 'PAGADO' },
      });
      if (claimed.count !== 1) return null;
      const checkout = await tx.checkoutPedido.findUniqueOrThrow({ where: { id: checkoutId } });
      const lines = checkout.lineas as unknown as Array<PricedLine>;
      const order = await tx.pedido.create({
        data: {
          businessId: companyId,
          clienteId: checkout.clienteId,
          usuarioId: null,
          estado: 'RECIBIDO',
          canalOrigen: checkout.canalOrigen,
          total: checkout.total,
          idempotencyKey: `checkout:${checkout.id}`,
          tipoEntrega: checkout.tipoEntrega,
          direccionEntrega: checkout.direccionEntrega,
          indicacionesEntrega: checkout.indicacionesEntrega,
          observaciones: checkout.observaciones,
          latEntrega: checkout.latEntrega,
          lngEntrega: checkout.lngEntrega,
          kmEntrega: checkout.kmEntrega,
          costoEnvio: checkout.costoEnvio,
          // OR-B4-055: not accepted by then, it is rejected and refunded. A confirmed transfer
          // has no deadline: the business accepts it right after (D-PAY-27).
          aceptarAntes: transfer ? null : new Date(Date.now() + ACCEPT_MINUTES * 60_000),
          PedidoItem: {
            create: lines.map((line) => ({
              productoId: line.productoId,
              presentacionId: line.presentacionId ?? null,
              factor: line.factor ?? 1,
              cantidad: line.cantidad,
              precioUnitario: line.precioUnitario,
              ofertaId: line.ofertaId,
              origenPrecio: line.origenPrecio,
              descuentoFidelizacionPorcentaje: line.descuentoFidelizacionPorcentaje,
              reglaFidelizacionId: line.reglaFidelizacionId,
              comboId: line.comboId ?? null,
            })),
          },
        } satisfies Prisma.PedidoUncheckedCreateInput,
        include: { PedidoItem: true },
      });
      await tx.checkoutPedido.update({ where: { id: checkoutId }, data: { pedidoId: order.id } });
      await passCheckoutCaptureToOrder(tx, companyId, checkoutId, order.id);
      if (transfer) {
        // BR-PAY-039: the transfer the business saw arrive, for the whole amount.
        await tx.pago.create({
          data: {
            businessId: companyId,
            pedidoId: order.id,
            usuarioId: transfer.userId,
            monto: checkout.total.add(checkout.costoEnvio),
            medio: 'transferencia',
            estado: 'APROBADO',
            referencia: checkout.referenciaTransferencia,
          },
        });
        await recordAudit(tx, companyId, transfer.userId, {
          accion: 'TRANSFERENCIA_CONFIRMADA',
          entidad: 'CheckoutPedido',
          entidadId: checkout.id,
          despues: { pedidoId: order.id, monto: Number(checkout.total.add(checkout.costoEnvio)) },
        });
      }
      // SSD-ORD-001 D-ORD-03 A: the order's birth is in the audit trail, with no person (the
      // system turns the paid checkout into the order). No `estado` in it, on purpose: the
      // process event log reads every row with an `estado` as a transition (order-event-log.ts),
      // and the case already starts at Pedido.createdAt.
      await recordAudit(tx, companyId, null, {
        accion: 'PEDIDO_CREADO',
        entidad: 'Pedido',
        entidadId: order.id,
        despues: {
          numero: order.numero,
          total: Number(order.total),
          canalOrigen: order.canalOrigen,
          tipoEntrega: order.tipoEntrega,
          checkoutId: checkout.id,
        },
      });
      if (checkout.conversationId) {
        await tx.conversationAssociation.create({
          data: {
            conversationId: checkout.conversationId,
            businessId: companyId,
            entityType: 'ORDER',
            entityId: order.id,
            reason: 'Pedido pagado desde el chat (OR-B4-055)',
          },
        });
      }
      return order;
    });
    if (created) {
      // Fase 3: the team's open screens ring at once.
      this.orderEvents?.changed(companyId, created.id, created.clienteId, true);
      // OR-B4-037 / OR-B4-053: the paid order enters the customer's chat as its card.
      await this.orderNotices?.received(companyId, created);
      return { order: created, created: true };
    }
    const checkout = await db.checkoutPedido.findFirst({
      where: { id: checkoutId },
      select: { pedidoId: true },
    });
    const order = checkout?.pedidoId
      ? await db.pedido.findFirst({
          where: { id: checkout.pedidoId },
          include: { PedidoItem: true },
        })
      : null;
    return { order, created: false };
  }

  /** STORE-V1-03 — the customer's latest orders in this Business, newest first. */
  async customerOrders(customerId: string, companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const orders = await db.pedido.findMany({
      where: { clienteId: customerId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: {
        PedidoItem: {
          include: {
            Producto: { select: { nombre: true } },
            Presentacion: { select: { nombre: true } },
          },
        },
        Pago: { where: { estado: 'APROBADO' }, select: { monto: true } },
        // BR-PAY-040: by Mercado Pago, or by transfer by hand.
        ReembolsoPedido: {
          select: { estado: true, monto: true, Pago: { select: { medio: true } } },
        },
      },
    });
    return orders.map((order) => ({
      id: order.id,
      numero: order.numero,
      estado: order.estado,
      total: order.total,
      // OR-B4-032: approved payments so far; the store offers to pay the rest once confirmed.
      pagado: order.Pago.reduce((sum, pago) => sum + Number(pago.monto), 0).toFixed(2),
      // OR-B4-054: delivery or pickup, and the courier's fee (apart from the products).
      // OR-B4-055: until the store accepts it the customer may cancel it; and its refunds.
      aceptarAntes: order.aceptarAntes,
      reembolsos: order.ReembolsoPedido.map((r) => ({
        estado: r.estado,
        monto: r.monto,
        medio: r.Pago.medio,
      })),
      tipoEntrega: order.tipoEntrega,
      direccionEntrega: order.direccionEntrega,
      costoEnvio: order.costoEnvio,
      createdAt: order.createdAt,
      items: order.PedidoItem.map((i) => soldAs(i)),
    }));
  }

  async tracking(orderId: string, companyId?: string) {
    const resolvedCompanyId = this.companyId(companyId);
    const db = this.prismaFactory.forCompany(resolvedCompanyId);
    const order = await db.pedido.findUnique({
      where: { id: orderId },
      include: {
        PedidoItem: {
          include: {
            Producto: { select: { nombre: true } },
            Presentacion: { select: { nombre: true } },
          },
        },
      },
    });
    if (!order) {
      throw new BadRequestException('Pedido no encontrado');
    }
    // No `numero` here: anyone with the link reads this, and the number tells how many orders
    // the Business has. The customer's own list (customerOrders) carries it.
    return {
      id: order.id,
      estado: order.estado,
      total: order.total,
      createdAt: order.createdAt,
      items: order.PedidoItem.map((i) => ({
        producto: i.Producto.nombre,
        // In base units, with its unit price; F1c adds how it was sold (pack x6…).
        cantidad: i.cantidad,
        presentacion: i.Presentacion?.nombre ?? null,
        cantidadPresentacion: soldAs(i).cantidad,
        precioUnitario: i.precioUnitario,
      })),
    };
  }
}
