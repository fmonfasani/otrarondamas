import { bumpDailyCounter, isPaymentRejection } from './sale-daily-counters';
import { currentOffers } from '../offers/current-offers';
import { bestLinePrice } from '../offers/best-price';
import { sellingPrice } from '../offers/offer-price';
import { paymentDiscountFor, pricingSettingsOf } from '../negocio/pricing-settings';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { lockOpenRegisterForCash } from '../cash-register/cash-lock';
import { InventoryService } from '../inventory/inventory.service';
import { visibleLots } from '../branches/branch-stock';
import { reservedByProduct } from '../inventory/reservations';
import { LoyaltyService } from '../loyalty/loyalty.service';
import { CustomersService } from '../customers/customers.service';
import { assertMayOwe } from '../customers/credit-state';
import { CreateSaleDto } from './dto/create-sale.dto';
import { QuoteSaleDto } from './dto/quote-sale.dto';
import { counterSearch } from '../catalog/counter-search';
import { lineInBaseUnits, unitListPrice } from '../catalog/presentations';
import { CreateSalePaymentDto } from './dto/create-sale-payment.dto';
import { ListSalesDto } from './dto/list-sales.dto';
import { AuthorizationsService } from '../authorizations/authorizations.service';
import { captureAttribution } from '../attribution/attribution-capture';
import { recordAudit } from '../auditoria/audit-catalog';
import { hasCardCoupon, isCardMethod } from '../payments/payment-methods';

/**
 * BR-PAY-029 (D-PAY-16): a card payment is recorded by hand with the terminal's receipt number
 * (cupón). Without it there is nothing to trace the charge to.
 */
export function assertCardCoupon(payment: { medio: string; referencia?: string }) {
  if (isCardMethod(payment.medio) && !hasCardCoupon(payment.referencia)) {
    throw new BadRequestException('CUPON_REQUERIDO');
  }
}

/** The calendar day in Argentina, YYYY-MM-DD. */
const businessDay = (at: Date) =>
  at.toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });

/**
 * RF-05 (in-person sales).
 *
 * Inc-1: integrity validations (RN-VTA-06, 07, 11, 18, INV-VTA-07).
 * Inc-2: computation with Prisma.Decimal and rounding to 2 decimals per
 *        line (RN-VTA-02).
 * Inc-3: sequential commercial number (D-VTA-10), POST /ventas/:id/pagos
 *        with montoRecibido/vuelto/referencia (RF-VTA-14-15-16), cash
 *        blocked with closed cash register (D-VTA-07/A), derived balance
 *        in GET /ventas/:id.
 */
/** The scoped client or its transaction: both expose the same scoped models. */
type PaymentReader = Pick<ReturnType<CompanyScopedPrismaService['forCompany']>, 'pago' | 'venta'>;
/** What writing a payment touches, on the scoped client's transaction. */
export type PaymentWriter = Pick<
  ReturnType<CompanyScopedPrismaService['forCompany']>,
  'pago' | 'movimientoCaja' | 'auditLog'
>;

/**
 * D-SAL-09 (SSD-SAL-001): the return status of a sale is derived, never stored. It compares what
 * each line sold with what PROCESSED returns gave back; requested, authorised or received returns
 * do not count yet.
 */
const RETURNED_ITEMS_SELECT = {
  cantidad: true,
  DevolucionClienteItem: {
    where: { DevolucionCliente: { estado: 'PROCESADA' as const } },
    select: { cantidad: true },
  },
} satisfies Prisma.VentaItemSelect;

/** What a list shows of each sale. */
const SALE_LIST_INCLUDE = {
  Usuario: { select: { id: true, nombre: true } },
  Cliente: { select: { id: true, nombre: true } },
  Pago: { where: { estado: 'APROBADO' }, select: { monto: true, medio: true } },
  _count: { select: { Pago: true } },
  VentaItem: { select: RETURNED_ITEMS_SELECT },
} satisfies Prisma.VentaInclude;
type SaleInList = Prisma.VentaGetPayload<{ include: typeof SALE_LIST_INCLUDE }>;

export type ReturnStatus = 'SIN_DEVOLUCION' | 'PARCIALMENTE_DEVUELTA' | 'DEVUELTA';

export function returnStatusOf(
  items: ReadonlyArray<{
    cantidad: Prisma.Decimal | string | number;
    DevolucionClienteItem: ReadonlyArray<{ cantidad: Prisma.Decimal | string | number }>;
  }>,
): ReturnStatus {
  let anyReturned = false;
  let allReturned = items.length > 0;
  for (const item of items) {
    const returned = item.DevolucionClienteItem.reduce(
      (acc, r) => acc.plus(new Prisma.Decimal(r.cantidad)),
      new Prisma.Decimal(0),
    );
    if (returned.greaterThan(0)) anyReturned = true;
    if (returned.lessThan(new Prisma.Decimal(item.cantidad))) allReturned = false;
  }
  if (!anyReturned) return 'SIN_DEVOLUCION';
  return allReturned ? 'DEVUELTA' : 'PARCIALMENTE_DEVUELTA';
}

/** OR-B4-082: given by POST /ventas only; an exchange pays its sale right after creating it. */
export type CreditCheck = { puedeAutorizar: boolean };

/** D-SAL-06: the sales settings of a business, kept in Empresa.configuracion.ventas. */
export type SalesSettings = { topeDescuentoManual: number };

export function salesSettingsOf(configuracion: Prisma.JsonValue | null): SalesSettings {
  const raw = ((configuracion ?? {}) as { ventas?: Record<string, unknown> }).ventas ?? {};
  const cap = raw.topeDescuentoManual;
  return {
    topeDescuentoManual:
      typeof cap === 'number' && Number.isFinite(cap) && cap > 0
        ? Math.min(100, Math.round(cap * 100) / 100)
        : 0,
  };
}

@Injectable()
export class SalesService {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly inventoryService: InventoryService,
    private readonly loyaltyService: LoyaltyService,
    private readonly customersService: CustomersService,
    @Optional() private readonly authorizationsService?: AuthorizationsService,
  ) {}

  // Inc-2: subtotal per line with Decimal, round half up to 2 decimals.
  private calculateLineSubtotal(
    unitPrice: Prisma.Decimal,
    quantity: Prisma.Decimal,
    loyaltyDiscountPercentage: Prisma.Decimal | null,
    itemDiscount: Prisma.Decimal,
  ): Prisma.Decimal {
    const gross = unitPrice.times(quantity);
    const afterLoyalty = loyaltyDiscountPercentage
      ? gross.times(new Prisma.Decimal(1).minus(loyaltyDiscountPercentage.dividedBy(100)))
      : gross;
    return afterLoyalty.minus(itemDiscount).toDecimalPlaces(2);
  }

  private async resolveItems(
    companyId: string,
    items: Array<{
      productoId: string;
      presentacionId?: string;
      cantidad: number;
      descuentoItem?: number;
      motivoDescuento?: string;
    }>,
    customerId?: string,
    paymentMethod?: string,
  ) {
    const db = this.prismaFactory.forCompany(companyId);

    const productIds = [...new Set(items.map((i) => i.productoId))];
    const products = await db.producto.findMany({ where: { id: { in: productIds } } });
    const productById = new Map(products.map((p) => [p.id, p]));

    for (const item of items) {
      const product = productById.get(item.productoId);
      if (!product) throw new NotFoundException('PRODUCTO_NO_ENCONTRADO');
      if (!product.activo) throw new UnprocessableEntityException('PRODUCTO_INACTIVO');
    }

    // Mercadería F1c: the presentations sold, active and of the same product; each line goes to
    // base units with its factor (stock is always counted in base units).
    const presentationIds = items.flatMap((i) => (i.presentacionId ? [i.presentacionId] : []));
    const presentations = presentationIds.length
      ? await db.presentacion.findMany({ where: { id: { in: presentationIds }, activo: true } })
      : [];
    const presentationById = new Map(presentations.map((p) => [p.id, p]));
    const lines = items.map((item) => {
      const product = productById.get(item.productoId)!;
      const presentation = item.presentacionId
        ? (presentationById.get(item.presentacionId) ?? null)
        : null;
      if (item.presentacionId && presentation?.productoId !== product.id) {
        throw new UnprocessableEntityException('PRESENTACION_NO_DISPONIBLE');
      }
      const base = lineInBaseUnits(
        product.unidadBase,
        item.cantidad,
        presentation?.factorConversion ?? null,
      );
      if ('problem' in base) throw new UnprocessableEntityException(base.problem);
      return { item, product, presentation, ...base };
    });

    const customerLevel = customerId
      ? await this.customersService.calculateLevel(companyId, customerId)
      : null;
    const activeRules = customerLevel ? await this.loyaltyService.listActiveRules(companyId) : [];
    // OR-B4-046 §4.4 (C3): the offers in force at the counter (not «solo tienda»).
    const offers = await currentOffers(db, products, 'mostrador');
    // OR-B4-051 (C4): a wholesale customer's price (D6) and the payment-method discount compete
    // with the rest; nothing adds up (D5).
    const wholesale = customerId
      ? ((await db.cliente.findFirst({ where: { id: customerId }, select: { esMayorista: true } }))
          ?.esMayorista ?? false)
      : false;
    const settings = pricingSettingsOf(
      (await db.empresa.findUnique({ where: { id: companyId }, select: { configuracion: true } }))
        ?.configuracion ?? null,
    );
    const paymentDiscount = paymentDiscountFor(settings, paymentMethod);

    return lines.map(({ item, product, presentation, cantidad, factor }) => {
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
      const price = bestLinePrice({
        // Per base unit; a presentation with a manual price brings its own (F1c).
        list: unitListPrice(product.precioMinorista, presentation),
        productDiscount: product.descuentoPorcentaje,
        offers: offers.get(product.id) ?? [],
        wholesale: wholesale ? product.precioMayorista : null,
        paymentDiscount,
        loyalty: loyaltyDiscount
          ? { reglaId: loyaltyDiscount.reglaId, porcentaje: loyaltyDiscount.descuentoPorcentaje }
          : null,
      });
      return {
        ...item,
        presentacionId: presentation?.id ?? null,
        factor,
        cantidad,
        precioUnitario: price.precioUnitario,
        ofertaId: price.ofertaId,
        origenPrecio: price.origen,
        descuentoFidelizacionPorcentaje: price.descuentoFidelizacionPorcentaje,
        reglaFidelizacionId: price.reglaFidelizacionId,
      };
    });
  }

  /**
   * D-SAL-06 (SSD-SAL-001 §37.3): the manual discounts of a sale. Each one is in pesos, never more
   * than what the line costs after its automatic discount, and needs a reason when the sale is
   * recorded. `overCap` = some line's discount is over the business's cap (a percent of that line).
   */
  private async manualDiscounts(
    companyId: string,
    items: ReadonlyArray<{
      productoId: string;
      cantidad: number | string;
      precioUnitario: Prisma.Decimal | number | string;
      descuentoFidelizacionPorcentaje?: Prisma.Decimal | number | string | null;
      descuentoItem?: number;
      motivoDescuento?: string;
    }>,
    requireReason: boolean,
  ) {
    const capPct = await this.discountCapOf(companyId);
    const lines: Array<{ productoId: string; monto: string; porcentaje: string; motivo: string }> =
      [];
    let overCap = false;
    for (const item of items) {
      const discount = new Prisma.Decimal(item.descuentoItem ?? 0);
      if (discount.lessThanOrEqualTo(0)) continue;
      const reason = item.motivoDescuento?.trim() ?? '';
      if (requireReason && reason.length < 3) {
        throw new BadRequestException('MOTIVO_DESCUENTO_REQUERIDO');
      }
      const lineAmount = this.calculateLineSubtotal(
        new Prisma.Decimal(item.precioUnitario.toString()),
        new Prisma.Decimal(item.cantidad),
        item.descuentoFidelizacionPorcentaje
          ? new Prisma.Decimal(item.descuentoFidelizacionPorcentaje.toString())
          : null,
        new Prisma.Decimal(0),
      );
      if (discount.greaterThan(lineAmount)) throw new BadRequestException('DESCUENTO_EXCEDE_LINEA');
      const percent = lineAmount.isZero()
        ? new Prisma.Decimal(100)
        : discount.dividedBy(lineAmount).times(100).toDecimalPlaces(2);
      if (percent.greaterThan(capPct)) overCap = true;
      lines.push({
        productoId: item.productoId,
        monto: discount.toDecimalPlaces(2).toString(),
        porcentaje: percent.toString(),
        motivo: reason,
      });
    }
    return { capPct: capPct.toString(), overCap, lines };
  }

  /** D-SAL-06: the business's cap, kept in Empresa.configuracion.ventas; 0 = every discount asks. */
  private async discountCapOf(companyId: string): Promise<Prisma.Decimal> {
    const business = await this.prismaFactory
      .forCompany(companyId)
      .empresa.findUnique({ where: { id: companyId }, select: { configuracion: true } });
    return new Prisma.Decimal(salesSettingsOf(business?.configuracion ?? null).topeDescuentoManual);
  }

  /** D-SAL-06: GET /ventas/configuracion. */
  async getSettings(companyId: string) {
    const business = await this.prismaFactory
      .forCompany(companyId)
      .empresa.findUnique({ where: { id: companyId }, select: { configuracion: true } });
    return salesSettingsOf(business?.configuracion ?? null);
  }

  /** D-SAL-06: PUT /ventas/configuracion — the cap, kept in configuracion.ventas, audited. */
  updateSettings(companyId: string, userId: string, data: SalesSettings) {
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      const business = await tx.empresa.findUnique({
        where: { id: companyId },
        select: { configuracion: true },
      });
      if (!business) throw new NotFoundException('Negocio no encontrado');
      const before = salesSettingsOf(business.configuracion);
      const after = salesSettingsOf({ ventas: data } as Prisma.JsonValue);
      const current = (business.configuracion ?? {}) as Record<string, unknown>;
      await tx.empresa.update({
        where: { id: companyId },
        data: { configuracion: { ...current, ventas: after } as Prisma.InputJsonValue },
      });
      await recordAudit(tx, companyId, userId, {
        accion: 'VENTAS_TOPE_DESCUENTO',
        entidad: 'Empresa',
        entidadId: companyId,
        antes: before,
        despues: after,
      });
      return after;
    });
  }

  // Inc-3 (D-VTA-07/A): checks whether there is a current cash register
  // opening. The company may have no cash register configured (initial
  // startup) — in that case it is treated as a closed cash register.
  private async isCashRegisterOpen(companyId: string): Promise<boolean> {
    const db = this.prismaFactory.forCompany(companyId);
    const cashRegister = await db.caja.findUnique({ where: { businessId: companyId } });
    if (!cashRegister) return false;
    const opening = await db.aperturaCaja.findFirst({
      where: { cajaId: cashRegister.id, fechaCierre: null },
    });
    return !!opening;
  }

  /** POST /ventas. D-SAL-13: a payment refused by a rule counts in today's totals. */
  async create(
    dto: CreateSaleDto,
    companyId: string,
    userId: string,
    canAdjust = false,
    credit?: CreditCheck,
  ) {
    try {
      return await this.createSale(dto, companyId, userId, canAdjust, credit);
    } catch (error) {
      if (dto.pagos?.length && isPaymentRejection(error)) {
        await bumpDailyCounter(this.prismaFactory, companyId, 'cobrosRechazados');
      }
      throw error;
    }
  }

  private async createSale(
    dto: CreateSaleDto,
    companyId: string,
    userId: string,
    canAdjust: boolean,
    credit?: CreditCheck,
  ) {
    // Inc-1: idempotencia
    if (dto.idempotencyKey) {
      const db = this.prismaFactory.forCompany(companyId);
      // D-SAL-12: the key is unique per business; the scoped client adds the businessId.
      const existing = await db.venta.findFirst({
        where: { idempotencyKey: dto.idempotencyKey },
        include: { VentaItem: true, Pago: true },
      });
      if (existing) {
        const totalPaid = existing.Pago.filter((p) => p.estado === 'APROBADO').reduce(
          (s, p) => s.plus(p.monto),
          new Prisma.Decimal(0),
        );
        const balance = new Prisma.Decimal(existing.total.toString()).minus(totalPaid);
        return { ...existing, saldo: balance.toString(), advertenciasStockVencido: [] };
      }
    }

    // Inc-1: valid customer for this company
    if (dto.clienteId) {
      const customer = await this.customersService.get(companyId, dto.clienteId);
      if (!customer.activo) throw new NotFoundException('CLIENTE_NO_ENCONTRADO');
    }

    const itemsWithPrice = await this.resolveItems(
      companyId,
      dto.items,
      dto.clienteId,
      dto.medioPago,
    );
    // OR-B4-051 rule 1: a sale priced with a payment-method discount must be paid with that method.
    const discountedMethod = itemsWithPrice.some((item) => item.origenPrecio === 'MEDIO_PAGO')
      ? (dto.medioPago ?? null)
      : null;

    // D-SAL-06: manual discounts — each with its reason, never more than the line; over the cap
    // they need SALES_ADJUST, the seller's own or the credentials of whoever authorizes.
    const discounts = await this.manualDiscounts(companyId, itemsWithPrice, true);
    let discountAuthorizer: { id: string } | null = null;
    if (discounts.overCap && !canAdjust) {
      if (!dto.autorizacionDescuento) {
        throw new ForbiddenException('DESCUENTO_REQUIERE_AUTORIZACION');
      }
      if (!this.authorizationsService)
        throw new ForbiddenException('DESCUENTO_REQUIERE_AUTORIZACION');
      discountAuthorizer = await this.authorizationsService.verifyAuthorizer(
        companyId,
        { operacion: 'ventas.descuentoSobreTope', ...dto.autorizacionDescuento },
        [userId],
      );
    }

    // Inc-2: total with Decimal
    const total = itemsWithPrice.reduce((acc, item) => {
      const subtotal = this.calculateLineSubtotal(
        new Prisma.Decimal(item.precioUnitario.toString()),
        new Prisma.Decimal(item.cantidad),
        item.descuentoFidelizacionPorcentaje
          ? new Prisma.Decimal(item.descuentoFidelizacionPorcentaje.toString())
          : null,
        new Prisma.Decimal(item.descuentoItem ?? 0),
      );
      return acc.plus(subtotal);
    }, new Prisma.Decimal(0));

    // D-SAL-04: the payments that come with the sale are checked before anything is written.
    const payments = dto.pagos ?? [];
    this.assertPaymentsFit(payments, total, discountedMethod);
    // D-SAL-05 (C, until Cuenta corriente): what is left unpaid is owed by someone known.
    // A walk-in customer (no clienteId) pays the whole sale at once.
    if (!dto.clienteId && this.paidOf(payments).lessThan(total)) {
      throw new UnprocessableEntityException('VENTA_CON_SALDO_REQUIERE_CLIENTE');
    }

    const db = this.prismaFactory.forCompany(companyId);

    return db.$transaction(async (tx) => {
      // OR-B4-082: read under the customer's lock, so two sales at once cannot both use the limit.
      const onCredit = total.minus(this.paidOf(payments));
      const overRule =
        credit && dto.clienteId && onCredit.greaterThan(0)
          ? await assertMayOwe(tx, companyId, dto.clienteId, onCredit, {
              autorizado: credit.puedeAutorizar && dto.autorizarFiado === true,
            })
          : null;
      const sale = await tx.venta.create({
        data: {
          businessId: companyId,
          usuarioId: userId,
          clienteId: dto.clienteId,
          canal: dto.canal,
          total,
          // D-SAL-03: the "Venta_numerar" trigger assigns the number per business.
          estado: 'CONFIRMADA',
          idempotencyKey: dto.idempotencyKey ?? null,
          medioPagoDescuento: discountedMethod,
          VentaItem: {
            create: itemsWithPrice.map((item) => ({
              productoId: item.productoId,
              presentacionId: item.presentacionId,
              factor: new Prisma.Decimal(item.factor),
              cantidad: new Prisma.Decimal(item.cantidad),
              precioUnitario: new Prisma.Decimal(item.precioUnitario.toString()),
              descuentoItem: new Prisma.Decimal(item.descuentoItem ?? 0),
              motivoDescuento:
                item.descuentoItem && item.descuentoItem > 0
                  ? (item.motivoDescuento?.trim() ?? null)
                  : null,
              descuentoFidelizacionPorcentaje: item.descuentoFidelizacionPorcentaje
                ? new Prisma.Decimal(item.descuentoFidelizacionPorcentaje.toString())
                : null,
              reglaFidelizacionId: item.reglaFidelizacionId,
              ofertaId: item.ofertaId,
              origenPrecio: item.origenPrecio,
            })),
          },
        },
        include: { VentaItem: true },
      });

      // Inc-1: AuditLog in the same transaction
      await tx.auditLog.create({
        data: {
          businessId: companyId,
          usuarioId: userId,
          accion: 'CREATE',
          entidadAfectada: 'Venta',
          entidadId: sale.id,
          valoresPosteriores: {
            numero: sale.numero,
            total: total.toString(),
            canal: dto.canal,
            items: dto.items.length,
            // D-SAL-06: every manual discount, its reason and, over the cap, who authorized it.
            ...(discounts.lines.length
              ? {
                  descuentos: discounts.lines,
                  topeDescuento: discounts.capPct,
                  ...(discountAuthorizer ? { descuentoAutorizadoPor: discountAuthorizer.id } : {}),
                }
              : {}),
          },
          ventaId: sale.id,
        },
      });
      if (overRule) {
        await recordAudit(tx, companyId, userId, {
          accion: 'FIADO_AUTORIZADO',
          entidad: 'Venta',
          entidadId: sale.id,
          despues: { clienteId: dto.clienteId, fiado: onCredit.toFixed(2), ...overRule },
        });
      }
      if (discountAuthorizer && this.authorizationsService) {
        await this.authorizationsService.record(tx, companyId, discountAuthorizer.id, {
          operacion: 'ventas.descuentoSobreTope',
          entidadAfectada: 'Venta',
          entidadId: sale.id,
          motivo: discounts.lines.map((l) => l.motivo).join(' · '),
        });
      }

      // OR-B4-049: the counter cannot sell what confirmed orders reserved.
      // BR-SUC-030: it leaves from the stock of the sale's branch.
      const of = { sucursalId: sale.sucursalId };
      const reserved = await reservedByProduct(
        tx,
        of,
        itemsWithPrice.map((item) => item.productoId),
      );
      const productsWithExpiredBatch = new Set<string>();
      for (const item of itemsWithPrice) {
        const hasExpiredBatchNow = await this.inventoryService.deductStock(
          tx,
          companyId,
          item.productoId,
          item.cantidad,
          'Venta',
          'VENTA',
          sale.id,
          userId,
          of,
          reserved.get(item.productoId) ?? 0,
        );
        if (hasExpiredBatchNow) {
          productsWithExpiredBatch.add(item.productoId);
        }
      }

      // D-SAL-04: sale and payments commit together; if a payment fails, nothing is recorded.
      const recorded = [];
      let paid = new Prisma.Decimal(0);
      for (const payment of payments) {
        const amount = new Prisma.Decimal(payment.monto);
        recorded.push(
          await this.writePayment(
            tx,
            sale.numero,
            sale.id,
            { ...payment, idempotencyKey: undefined },
            companyId,
            userId,
            amount,
          ),
        );
        paid = paid.plus(amount);
      }

      // D-RED-15: the creator's code is written with the sale; a bad one never stops it.
      const atribucion = await captureAttribution(
        tx,
        companyId,
        { tipo: 'VENTA', id: sale.id },
        { codigo: dto.codigoAtribucion, via: 'CODIGO_MOSTRADOR' },
      );

      return {
        ...sale,
        pagos: recorded,
        ...(atribucion ? { atribucion } : {}),
        saldo: total.minus(paid).toDecimalPlaces(2).toString(),
        advertenciasStockVencido: [...productsWithExpiredBatch],
      };
    });
  }

  // Inc-2: preliminary quote without creating the sale
  /** POST /ventas/cotizacion. D-SAL-13: each quote answered counts in today's totals. */
  async quote(dto: QuoteSaleDto, companyId: string) {
    const quote = await this.quoteSale(dto, companyId);
    await bumpDailyCounter(this.prismaFactory, companyId, 'cotizaciones');
    return quote;
  }

  private async quoteSale(dto: QuoteSaleDto, companyId: string) {
    if (dto.clienteId) {
      const customer = await this.customersService.get(companyId, dto.clienteId);
      if (!customer.activo) throw new NotFoundException('CLIENTE_NO_ENCONTRADO');
    }

    const itemsWithPrice = await this.resolveItems(
      companyId,
      dto.items,
      dto.clienteId,
      dto.medioPago,
    );

    const lines = itemsWithPrice.map((item) => {
      const priceDecimal = new Prisma.Decimal(item.precioUnitario.toString());
      const quantityDecimal = new Prisma.Decimal(item.cantidad);
      const loyaltyPct = item.descuentoFidelizacionPorcentaje
        ? new Prisma.Decimal(item.descuentoFidelizacionPorcentaje.toString())
        : null;
      const manualDiscount = new Prisma.Decimal(item.descuentoItem ?? 0);
      const subtotal = this.calculateLineSubtotal(
        priceDecimal,
        quantityDecimal,
        loyaltyPct,
        manualDiscount,
      );
      return {
        productoId: item.productoId,
        // F1c: in base units, with the presentation and how many of it.
        presentacionId: item.presentacionId,
        cantidadPresentacion: quantityDecimal.dividedBy(item.factor).toString(),
        precioUnitario: priceDecimal.toString(),
        cantidad: quantityDecimal.toString(),
        // OR-B4-051: which discount won, so the counter can say why each line costs what it costs.
        origenPrecio: item.origenPrecio,
        descuentoFidelizacionPorcentaje: loyaltyPct?.toString() ?? null,
        reglaFidelizacionId: item.reglaFidelizacionId ?? null,
        descuentoItem: manualDiscount.toString(),
        subtotal: subtotal.toString(),
      };
    });

    const total = lines
      .reduce((acc, l) => acc.plus(new Prisma.Decimal(l.subtotal)), new Prisma.Decimal(0))
      .toDecimalPlaces(2);

    // D-SAL-06: the counter learns before charging whether the discounts need authorization.
    const discounts = await this.manualDiscounts(companyId, itemsWithPrice, false);
    return {
      lineas: lines,
      total: total.toString(),
      topeDescuento: discounts.capPct,
      descuentoSobreTope: discounts.overCap,
    };
  }

  // Inc-3 (RF-VTA-14, RF-VTA-15, RF-VTA-16): record a payment on a sale.
  // D-VTA-07/A: block cash if the cash register is closed.
  // D-VTA-04/B: leaving with a balance is allowed — the derived balance is
  // computed by findOne().
  async findPaymentsBySale(saleId: string, companyId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    const sale = await db.venta.findUnique({ where: { id: saleId } });
    if (!sale || sale.businessId !== companyId) {
      throw new NotFoundException('Venta no encontrada');
    }
    return db.pago.findMany({
      where: { ventaId: saleId, businessId: companyId },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** POST /ventas/:id/pagos. D-SAL-13: a payment refused by a rule counts in today's totals. */
  async createPayment(
    saleId: string,
    dto: CreateSalePaymentDto,
    companyId: string,
    userId: string,
  ) {
    try {
      return await this.registerPayment(saleId, dto, companyId, userId);
    } catch (error) {
      if (isPaymentRejection(error)) {
        await bumpDailyCounter(this.prismaFactory, companyId, 'cobrosRechazados');
      }
      throw error;
    }
  }

  private async registerPayment(
    saleId: string,
    dto: CreateSalePaymentDto,
    companyId: string,
    userId: string,
  ) {
    const db = this.prismaFactory.forCompany(companyId);

    const sale = await db.venta.findUnique({
      where: { id: saleId },
      include: { Pago: { where: { estado: 'APROBADO' } } },
    });
    if (!sale) throw new NotFoundException('Venta no encontrada');
    if (sale.businessId !== companyId) throw new NotFoundException('Venta no encontrada');
    if (sale.estado === 'ANULADA') throw new ConflictException('VENTA_ANULADA');
    // OR-B4-051 rule 1: the payment-method discount holds only if the sale is paid with that method.
    if (sale.medioPagoDescuento && dto.medio !== sale.medioPagoDescuento) {
      throw new ConflictException('MEDIO_PAGO_DEL_DESCUENTO');
    }

    const totalPaid = sale.Pago.reduce((s, p) => s.plus(p.monto), new Prisma.Decimal(0));
    const balance = new Prisma.Decimal(sale.total.toString())
      .plus(sale.costoEnvio)
      .minus(totalPaid);

    if (balance.lessThanOrEqualTo(0)) {
      throw new BadRequestException('PAGO_EXCEDE_SALDO');
    }

    const amountDecimal = new Prisma.Decimal(dto.monto);
    if (amountDecimal.greaterThan(balance.plus(new Prisma.Decimal('0.001')))) {
      throw new BadRequestException('PAGO_EXCEDE_SALDO');
    }

    assertCardCoupon(dto);

    // Inc-3 D-VTA-07/A: efectivo requiere caja abierta
    if (dto.medio === 'efectivo') {
      const open = await this.isCashRegisterOpen(companyId);
      if (!open) throw new ConflictException('CAJA_CERRADA');

      // RN-VTA-12: in cash, montoRecibido may exceed the amount
      const received = dto.montoRecibido ? new Prisma.Decimal(dto.montoRecibido) : amountDecimal;
      if (received.lessThan(amountDecimal)) {
        throw new BadRequestException('MONTO_RECIBIDO_INSUFICIENTE');
      }
    }

    try {
      return await this.recordPayment(db, sale, saleId, dto, companyId, userId, amountDecimal);
    } catch (error) {
      // Two requests with the same key at once: the unique index lets one win; return it.
      if (
        dto.idempotencyKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const replay = await this.paymentReplay(db, saleId, dto.idempotencyKey);
        if (replay) return replay;
      }
      throw error;
    }
  }

  /** The payment already recorded with this key for this sale, with the sale's current balance. */
  private async paymentReplay(db: PaymentReader, saleId: string, key: string) {
    const existing = await db.pago.findFirst({ where: { idempotencyKey: key } });
    if (!existing) return null;
    if (existing.ventaId !== saleId) throw new ConflictException('IDEMPOTENCY_KEY_REUSED');
    return { pago: existing, saldo: (await this.saleBalance(db, saleId)).toString() };
  }

  private async saleBalance(db: PaymentReader, saleId: string) {
    const sale = await db.venta.findUniqueOrThrow({
      where: { id: saleId },
      select: { total: true, costoEnvio: true },
    });
    const paid = await db.pago.aggregate({
      where: { ventaId: saleId, estado: 'APROBADO' },
      _sum: { monto: true },
    });
    return new Prisma.Decimal(sale.total.toString())
      .plus(sale.costoEnvio)
      .minus(paid._sum.monto ?? 0)
      .toDecimalPlaces(2);
  }

  private async recordPayment(
    db: ReturnType<CompanyScopedPrismaService['forCompany']>,
    sale: { numero: number | null },
    saleId: string,
    dto: CreateSalePaymentDto,
    companyId: string,
    userId: string,
    amountDecimal: Prisma.Decimal,
  ) {
    return db.$transaction(async (tx) => {
      // One payment at a time per sale: the balance is re-read under this lock, so two
      // simultaneous payments can never add up to more than the sale.
      await tx.$queryRaw`SELECT "id" FROM "Venta" WHERE "businessId" = ${companyId} AND "id" = ${saleId} FOR UPDATE`;
      if (dto.idempotencyKey) {
        const replay = await this.paymentReplay(tx, saleId, dto.idempotencyKey);
        if (replay) return replay;
      }
      const balance = await this.saleBalance(tx, saleId);
      if (amountDecimal.greaterThan(balance.plus(new Prisma.Decimal('0.001')))) {
        throw new BadRequestException('PAGO_EXCEDE_SALDO');
      }

      const payment = await this.writePayment(
        tx,
        sale.numero,
        saleId,
        dto,
        companyId,
        userId,
        amountDecimal,
      );

      const newBalance = balance.minus(amountDecimal).toDecimalPlaces(2);
      return { pago: payment, saldo: newBalance.toString() };
    });
  }

  /**
   * D-SAL-02: void a counter sale on the day it was made, with a reason. In one transaction the
   * stock goes back to the lots it left, the cash collected leaves the open register, every
   * approved payment is cancelled and the sale keeps who, when and why. After that day, or for a
   * sale born from an order or with a return, the way is a return.
   */
  async annul(saleId: string, reason: string, companyId: string, userId: string) {
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      // One void at a time per sale, and no payment can slip in meanwhile.
      await tx.$queryRaw`SELECT "id" FROM "Venta" WHERE "businessId" = ${companyId} AND "id" = ${saleId} FOR UPDATE`;
      const sale = await tx.venta.findUnique({
        where: { id: saleId },
        include: {
          Pago: { where: { estado: 'APROBADO' } },
          DevolucionCliente: { select: { id: true } },
        },
      });
      if (!sale || sale.businessId !== companyId)
        throw new NotFoundException('Venta no encontrada');
      if (sale.estado === 'ANULADA') throw new ConflictException('VENTA_ANULADA');
      if (sale.pedidoId) throw new ConflictException('VENTA_DE_PEDIDO');
      if (sale.DevolucionCliente.length > 0) throw new ConflictException('VENTA_CON_DEVOLUCION');
      if (businessDay(sale.createdAt) !== businessDay(new Date())) {
        throw new ConflictException('ANULACION_FUERA_DE_PLAZO');
      }

      // Stock: each unit back to the lot it left, valued as it left.
      const outflows = await tx.movimientoStock.findMany({
        where: { businessId: companyId, referenciaId: saleId, tipoMovimiento: 'SALIDA' },
      });
      // D-INV-01 A: Inventory writes the lots and the movements.
      await this.inventoryService.returnToLots(
        tx,
        companyId,
        outflows.map((out) => ({
          productId: out.productoId,
          lotId: out.loteId,
          quantity: Number(out.cantidad),
          unitCost: out.costoUnitario,
        })),
        { cause: 'ANULACION', reason: 'Anulación venta', referenceId: saleId, userId },
      );

      // Cash collected goes back out of the open register; other methods are refunded by hand.
      const cash = sale.Pago.filter((p) => p.medio === 'efectivo').reduce(
        (sum, p) => sum.plus(p.monto),
        new Prisma.Decimal(0),
      );
      if (cash.greaterThan(0)) {
        const register = await lockOpenRegisterForCash(tx, companyId);
        if (!register) throw new ConflictException('CAJA_CERRADA');
        await tx.movimientoCaja.create({
          data: {
            businessId: companyId,
            cajaId: register.cajaId,
            aperturaCajaId: register.aperturaCajaId,
            usuarioId: userId,
            // Counted as money out by the cash count, like a refund of a return.
            tipo: 'Devolucion',
            monto: cash,
            descripcion: `Anulación de la venta ${sale.numero ?? saleId}`,
            referenciaId: saleId,
          },
        });
      }
      await tx.pago.updateMany({
        where: { ventaId: saleId, estado: 'APROBADO' },
        data: { estado: 'CANCELADO' },
      });
      const manualRefunds = sale.Pago.filter((p) => p.medio !== 'efectivo').map((p) => ({
        pagoId: p.id,
        medio: p.medio,
        monto: p.monto.toString(),
        referencia: p.referencia,
      }));

      const voided = await tx.venta.update({
        where: { id: saleId },
        data: {
          estado: 'ANULADA',
          anuladaAt: new Date(),
          anuladaPorId: userId,
          motivoAnulacion: reason,
        },
      });
      await tx.auditLog.create({
        data: {
          businessId: companyId,
          usuarioId: userId,
          accion: 'VENTA_ANULADA',
          entidadAfectada: 'Venta',
          entidadId: saleId,
          valoresAnteriores: { estado: 'CONFIRMADA' },
          valoresPosteriores: {
            estado: 'ANULADA',
            numero: sale.numero,
            motivo: reason,
            efectivoDevuelto: cash.toString(),
            reintegrosManuales: manualRefunds.length,
          },
          ventaId: saleId,
        },
      });
      return { ...voided, efectivoDevuelto: cash.toString(), reintegrosManuales: manualRefunds };
    });
  }

  /**
   * Writes one approved payment of a sale inside the caller's transaction: the Pago, its cash
   * movement (cash only, under the register lock) and its audit entry. Used by POST /ventas/:id/pagos
   * and, D-SAL-04, by POST /ventas with `pagos[]`; and by the current account (OR-B4-081), which
   * locks the sales and checks their balance before calling it.
   */
  async writePayment(
    tx: PaymentWriter,
    saleNumber: number | null,
    saleId: string,
    dto: CreateSalePaymentDto,
    companyId: string,
    userId: string,
    amountDecimal: Prisma.Decimal,
  ) {
    const receivedAmount =
      dto.medio === 'efectivo' && dto.montoRecibido ? new Prisma.Decimal(dto.montoRecibido) : null;
    const change = receivedAmount ? receivedAmount.minus(amountDecimal).toDecimalPlaces(2) : null;

    const payment = await tx.pago.create({
      data: {
        businessId: companyId,
        usuarioId: userId,
        ventaId: saleId,
        monto: amountDecimal,
        medio: dto.medio,
        estado: 'APROBADO',
        montoRecibido: receivedAmount,
        vuelto: change,
        referencia: dto.referencia ?? null,
        idempotencyKey: dto.idempotencyKey ?? null,
      },
    });

    // RF-09: every cash sale collection must be reflected in the active
    // cash opening in the same transaction as Pago. Record the amount
    // collected (not montoRecibido, which includes change returned).
    if (dto.medio === 'efectivo') {
      // Same Caja lock as the shift count and closing (cash-lock.ts): after the count
      // (EN_ARQUEO) the register only accepts the closing.
      const register = await lockOpenRegisterForCash(tx, companyId);
      if (!register) throw new ConflictException('CAJA_CERRADA');

      await tx.movimientoCaja.create({
        data: {
          businessId: companyId,
          cajaId: register.cajaId,
          aperturaCajaId: register.aperturaCajaId,
          usuarioId: userId,
          tipo: 'Venta',
          monto: amountDecimal,
          descripcion: `Cobro en efectivo de venta ${saleNumber ?? saleId}`,
          referenciaId: payment.id,
        },
      });
    }

    // Inc-1 (RN-VTA-18): AuditLog of the collection
    await tx.auditLog.create({
      data: {
        businessId: companyId,
        usuarioId: userId,
        accion: 'PAGO',
        entidadAfectada: 'Pago',
        entidadId: payment.id,
        valoresPosteriores: {
          ventaId: saleId,
          monto: amountDecimal.toString(),
          medio: dto.medio,
          vuelto: change?.toString() ?? null,
        },
        ventaId: saleId,
      },
    });

    return payment;
  }

  private paidOf(payments: CreateSalePaymentDto[]): Prisma.Decimal {
    return payments.reduce(
      (sum, p) => sum.plus(new Prisma.Decimal(p.monto)),
      new Prisma.Decimal(0),
    );
  }

  /** D-SAL-04: the payments sent with a new sale must fit it (same rules as POST /ventas/:id/pagos). */
  private assertPaymentsFit(
    payments: CreateSalePaymentDto[],
    total: Prisma.Decimal,
    discountedMethod: string | null,
  ) {
    let sum = new Prisma.Decimal(0);
    for (const payment of payments) {
      // OR-B4-051 rule 1: a payment-method discount holds only if paid with that method.
      if (discountedMethod && payment.medio !== discountedMethod) {
        throw new ConflictException('MEDIO_PAGO_DEL_DESCUENTO');
      }
      assertCardCoupon(payment);
      const amount = new Prisma.Decimal(payment.monto);
      if (payment.medio === 'efectivo' && payment.montoRecibido !== undefined) {
        if (new Prisma.Decimal(payment.montoRecibido).lessThan(amount)) {
          throw new BadRequestException('MONTO_RECIBIDO_INSUFICIENTE');
        }
      }
      sum = sum.plus(amount);
    }
    if (sum.greaterThan(total.plus(new Prisma.Decimal('0.001')))) {
      throw new BadRequestException('PAGO_EXCEDE_SALDO');
    }
  }

  private calculateCollectionStatus(
    balance: Prisma.Decimal,
    total: Prisma.Decimal,
  ): 'PENDIENTE' | 'PARCIAL' | 'COBRADA' {
    if (balance.equals(total)) return 'PENDIENTE';
    if (balance.isZero()) return 'COBRADA';
    return 'PARCIAL';
  }

  async findAll(companyId: string, dto: ListSalesDto = {}) {
    const {
      desde: from,
      hasta: until,
      estadoCobro: collectionStatus,
      estadoComprobante: receiptStatus,
      usuarioId: userId,
      clienteId: customerId,
      numero: sequenceNumber,
      page = 1,
      pageSize = 25,
    } = dto;

    const createdAtFilter: Prisma.DateTimeFilter | undefined =
      from || until
        ? { ...(from ? { gte: new Date(from) } : {}), ...(until ? { lte: new Date(until) } : {}) }
        : undefined;

    const where: Prisma.VentaWhereInput = {
      businessId: companyId,
      ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
      ...(receiptStatus ? { estadoComprobante: receiptStatus } : {}),
      ...(userId ? { usuarioId: userId } : {}),
      ...(customerId ? { clienteId: customerId } : {}),
      ...(sequenceNumber ? { numero: sequenceNumber } : {}),
    };

    const db = this.prismaFactory.forCompany(companyId);
    const include = SALE_LIST_INCLUDE;

    let sales: SaleInList[];
    let total: number;
    if (collectionStatus) {
      // estadoCobro is derived from the approved payments, not stored. Filter the whole matching
      // set first and paginate after, so the page, `total` and the page count agree.
      const candidates = await db.venta.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          total: true,
          costoEnvio: true,
          Pago: { where: { estado: 'APROBADO' }, select: { monto: true } },
        },
      });
      const matching = candidates
        .filter((v) => this.collectionStatusOf(v.total, v.costoEnvio, v.Pago) === collectionStatus)
        .map((v) => v.id);
      total = matching.length;
      const pageIds = matching.slice((page - 1) * pageSize, page * pageSize);
      sales = pageIds.length
        ? await db.venta.findMany({
            where: { ...where, id: { in: pageIds } },
            orderBy: { createdAt: 'desc' },
            include,
          })
        : [];
    } else {
      [sales, total] = await Promise.all([
        db.venta.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * pageSize,
          take: pageSize,
          include,
        }),
        db.venta.count({ where }),
      ]);
    }

    const data = sales.map((v) => this.listRow(v));

    // D-SAL-08: how many live sales still wait for their receipt (voided ones never need it).
    const sinComprobante = await db.venta.count({
      where: { estadoComprobante: 'PENDIENTE', estado: 'CONFIRMADA' },
    });

    return { data, total, page, pageSize, sinComprobante };
  }

  /** SSD-SRC-001: the rows of one page of the history, in the order of the search. */
  async listByIds(companyId: string, ids: string[]) {
    const sales = await this.prismaFactory.forCompany(companyId).venta.findMany({
      where: { id: { in: ids } },
      include: SALE_LIST_INCLUDE,
    });
    const byId = new Map(sales.map((sale) => [sale.id, this.listRow(sale)]));
    return ids.flatMap((id) => byId.get(id) ?? []);
  }

  private listRow(v: SaleInList) {
    // OR-B4-056: a sale born from an order was paid with its delivery fee (the courier's).
    const totalDecimal = new Prisma.Decimal(v.total).plus(v.costoEnvio);
    const balanceDecimal = totalDecimal.minus(this.sumPayments(v.Pago));
    const formattedNumber = v.numero ? `#${String(v.numero).padStart(8, '0')}` : null;
    return {
      ...v,
      saldo: balanceDecimal.toDecimalPlaces(2).toString(),
      estadoCobro: this.calculateCollectionStatus(balanceDecimal, totalDecimal),
      numeroFormateado: formattedNumber,
      medios: [...new Set(v.Pago.map((p) => p.medio))],
      estadoDevolucion: returnStatusOf(v.VentaItem),
    };
  }

  private sumPayments(payments: ReadonlyArray<{ monto: Prisma.Decimal | string | number }>) {
    return payments.reduce(
      (acc, p) => acc.plus(new Prisma.Decimal(p.monto)),
      new Prisma.Decimal(0),
    );
  }

  private collectionStatusOf(
    saleTotal: Prisma.Decimal | string | number,
    shipping: Prisma.Decimal | string | number,
    payments: ReadonlyArray<{ monto: Prisma.Decimal | string | number }>,
  ) {
    const totalDecimal = new Prisma.Decimal(saleTotal).plus(shipping);
    return this.calculateCollectionStatus(
      totalDecimal.minus(this.sumPayments(payments)),
      totalDecimal,
    );
  }

  async findOne(id: string, companyId: string) {
    const sale = await this.prismaFactory.forCompany(companyId).venta.findFirst({
      where: { id },
      include: {
        Usuario: { select: { id: true, nombre: true } },
        Cliente: { select: { id: true, nombre: true } },
        Pedido: { select: { id: true, numero: true } },
        VentaItem: {
          include: {
            Producto: { select: { id: true, nombre: true, codigoInterno: true } },
            DevolucionClienteItem: RETURNED_ITEMS_SELECT.DevolucionClienteItem,
          },
        },
        Pago: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!sale) throw new NotFoundException('Venta no encontrada');

    // OR-B4-056: a sale born from an order was paid with its delivery fee (the courier's).
    const totalDecimal = new Prisma.Decimal(sale.total).plus(sale.costoEnvio);
    const paymentsSum = sale.Pago.filter((p) => p.estado === 'APROBADO').reduce(
      (acc, p) => acc.plus(new Prisma.Decimal(p.monto)),
      new Prisma.Decimal(0),
    );
    const balanceDecimal = totalDecimal.minus(paymentsSum);
    const collectionStatus = this.calculateCollectionStatus(balanceDecimal, totalDecimal);
    const formattedNumber = sale.numero ? `#${String(sale.numero).padStart(8, '0')}` : null;

    return {
      ...sale,
      saldo: balanceDecimal.toDecimalPlaces(2).toString(),
      estadoCobro: collectionStatus,
      numeroFormateado: formattedNumber,
      estadoDevolucion: returnStatusOf(sale.VentaItem),
      ventaItems: sale.VentaItem.map((item) => ({
        ...item,
        nombre: item.Producto?.nombre ?? item.productoId,
        codigoInterno: item.Producto?.codigoInterno ?? null,
      })),
    };
  }

  async getReceipt(id: string, companyId: string) {
    const sale = await this.findOne(id, companyId);
    // Returns the same structure as findOne — the frontend formats it for
    // printing
    return sale;
  }

  // Inc-1: product search for the POS
  async searchProducts(companyId: string, search: string) {
    if (!search || search.length < 2) {
      throw new BadRequestException('El término de búsqueda debe tener al menos 2 caracteres');
    }

    const db = this.prismaFactory.forCompany(companyId);
    const products = await counterSearch(db, companyId, { search, limit: 50 }, (ids) =>
      db.producto.findMany({
        where: { id: { in: ids } },
        include: {
          Familia: { select: { id: true, nombre: true } },
          Subfamilia: { select: { id: true, nombre: true } },
          // A nested read does not go through the branch limit of the client: it is said here.
          Lote: { where: visibleLots(companyId), select: { cantidad: true } },
          Presentacion: {
            where: { activo: true },
            orderBy: [{ orden: 'asc' }, { factorConversion: 'asc' }],
            select: {
              id: true,
              nombre: true,
              factorConversion: true,
              precioManual: true,
              codigoBarras: true,
            },
          },
        },
      }),
    );
    const offers = await currentOffers(db, products, 'mostrador');

    return products.map((p) => ({
      id: p.id,
      nombre: p.nombre,
      codigoInterno: p.codigoInterno,
      codigoBarras: p.codigoBarras,
      marca: p.marca,
      precioMinorista: p.precioMinorista,
      // Stage C3: what the counter charges today, and the offer behind it.
      ...(({ precio, oferta }) => ({ precioVenta: precio, oferta }))(
        // OR-B4-051 rule 3: the product's own discount applies at the counter too.
        sellingPrice(p.precioMinorista, p.descuentoPorcentaje, offers.get(p.id) ?? []),
      ),
      unidadBase: p.unidadBase,
      activo: p.activo,
      familia: p.Familia,
      subfamilia: p.Subfamilia,
      stockDisponible: p.Lote.reduce((sum, l) => sum + Number(l.cantidad), 0),
      stockMinimo: Number(p.stockMinimo),
      // F1d: the presentations it is sold in, priced as the counter quotes them (unit price as
      // sold in it, with discount or offer, times the units); `escaneada` when the search was
      // that presentation's barcode, so the counter adds the pack and not one unit.
      presentaciones: p.Presentacion.map((pr) => ({
        id: pr.id,
        nombre: pr.nombre,
        factor: Number(pr.factorConversion),
        codigoBarras: pr.codigoBarras,
        precioVenta: new Prisma.Decimal(
          sellingPrice(
            unitListPrice(p.precioMinorista, pr),
            p.descuentoPorcentaje,
            offers.get(p.id) ?? [],
          ).precio,
        )
          .times(pr.factorConversion)
          .toFixed(2),
      })),
      presentacionEscaneada: p.Presentacion.find((pr) => pr.codigoBarras === search)?.id ?? null,
    }));
  }
}
