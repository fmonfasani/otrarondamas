import { normalizeCode } from '../attribution/attribution-capture';
import { hit } from '../common/rate-limit/rate-limit';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  GoneException,
  HttpCode,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { ApiTags } from '@nestjs/swagger';
import { BusinessContextService } from '../business-context/business-context.service';
import { PrismaService } from '../prisma/prisma.service';
import { Public } from '../auth/decorators/public.decorator';
import { AllowCustomer } from '../auth/decorators/allow-customer.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  CanonicalPermission,
  CUSTOMER_POLICY,
} from '../authorization/canonical-permission.decorator';
import {
  CustomerOrderDto,
  DeclareTransferDto,
  DeliveryChoiceDto,
  SaveAddressDto,
} from './dto/customer-order.dto';
import { RECEIPT_MAX_BYTES, StoreTransferService, transferOffered } from './store-transfer.service';
import { BrowseCatalogDto } from './dto/browse-catalog.dto';
import { StoreService, type OrderDelivery } from './store.service';
import { AddressesService } from './addresses.service';
import { StoreCatalogService } from './store-catalog.service';
import { NO_ONLINE_PAYMENTS } from './orders-closed';
import {
  ProductPhotosService,
  requirePhotoDir,
  sendPhoto,
} from '../catalog/product-photos.service';
import { ProductIdentificationService } from '../catalog/product-identification.service';
import { photoPath } from '../catalog/product-photos';
import { brandOf, storeBrand } from '../negocio/marca';
import { MercadoPagoAccountService } from '../payments/mercadopago/mercadopago-account.service';
import { MercadoPagoCheckoutService } from '../payments/mercadopago/mercadopago-checkout.service';
import { DevolucionesService } from '../devoluciones/devoluciones.service';
import { contactOf, storeSettingsOf } from '../negocio/negocio.service';
import { deliveryOf, deliveryQuote, offeredDelivery } from '../negocio/envio';
import { insideArgentina, locationOf, publicLocation } from '../negocio/ubicacion';
import { CustomerReturnDto } from '../devoluciones/dto';
import { STORE_ON, STORE_SUSPENDED } from '../moderation/suspension';
import { parseStorePhotoRef } from '../catalog/product-photos';

/** SSD-ATR-001 §29: checkouts with a creator's code one customer may open per window. */
const CODES_TRIED = 10;
const CODES_WINDOW_MS = 10 * 60_000;

/**
 * STORE-V1-02 — slug-scoped public Store surface.
 * The Business is resolved through the canonical BusinessContext. The
 * controller never accepts a raw tenant id and never creates StoreTenantContext.
 * Legacy /tienda/* routes remain available during TRANSITION.
 *
 * STORE-V1-03 — the signed-in customer of this store: their orders. The Customer comes
 * from the session (resolveForCustomer), never from the body, and must belong to the
 * Business of the slug; a customer of another Business is refused.
 */
@ApiTags('tienda')
@Controller(':businessSlug/tienda')
export class PublicStoreController {
  constructor(
    private readonly businessContext: BusinessContextService,
    private readonly storeService: StoreService,
    private readonly storeCatalog: StoreCatalogService,
    private readonly photos: ProductPhotosService,
    private readonly prisma: PrismaService,
    private readonly mercadoPago: MercadoPagoAccountService,
    private readonly checkout: MercadoPagoCheckoutService,
    private readonly returns: DevolucionesService,
    private readonly addresses: AddressesService,
    private readonly identification: ProductIdentificationService,
    private readonly transfers: StoreTransferService,
  ) {}

  private async companyId(businessSlug: string): Promise<string> {
    return (await this.businessContext.resolveForAnonymous(businessSlug)).businessId;
  }

  /** OR-B4-046 rule 3: whether the Business hides published products without stock. */
  private async storeSettings(businessId: string) {
    const business = await this.prisma.empresa.findUnique({
      where: { id: businessId },
      select: { configuracion: true },
    });
    return { hideOutOfStock: storeSettingsOf(business?.configuracion ?? null).ocultarSinStock };
  }

  /** The signed-in customer, checked against the store's Business. */
  private async customerOf(user: AuthenticatedUser, businessSlug: string) {
    const businessId = await this.companyId(businessSlug);
    const context = await this.businessContext.resolveForCustomer(user);
    if (context.businessId !== businessId) {
      throw new ForbiddenException('Tu cuenta es de otra tienda');
    }
    return { businessId, customerId: context.customerId as string };
  }

  /** GET /:slug/tienda — the store's public name and contact details (Ajustes), for its header. */
  @Public()
  @Get()
  async info(@Param('businessSlug') businessSlug: string) {
    const businessId = await this.companyId(businessSlug);
    const business = await this.prisma.empresa.findUnique({
      where: { id: businessId },
      select: {
        nombre: true,
        slug: true,
        configuracion: true,
        suspendidaAt: true,
        pausadaPorPagoAt: true,
      },
    });
    if (!business) throw new NotFoundException('Business no encontrado');
    // OR-B4-065: of a suspended store only its name is left, and where to find it, for whoever has
    // an order in progress there.
    // OR-B4-074: a store paused for its unpaid plan closes the same way; `pausada` lets the page
    // say it without the word «suspendida» (the customer never learns why).
    const pausada = business.suspendidaAt === null && business.pausadaPorPagoAt !== null;
    const suspendida = business.suspendidaAt !== null || pausada;
    const contacto = contactOf(business.configuracion);
    const shown = suspendida ? null : business.configuracion;
    // OR-B4-032: whether customers can pay confirmed orders online in this store.
    const pagosOnline = !suspendida && (await this.mercadoPago.takesOnlinePayments(businessId));
    return {
      nombre: business.nombre,
      slug: business.slug,
      suspendida,
      pausada,
      contacto: suspendida ? { ...contacto, descripcion: '' } : contacto,
      pagosOnline,
      // D-PAY-22: whether customers can pay an order by transfer to the store's account. The
      // account itself is shown only to a customer paying a checkout (mis-checkouts/:id).
      transferencia: !suspendida && transferOffered(business.configuracion) !== null,
      // OR-B4-054, fase 2b: how customers can receive orders.
      entrega: offeredDelivery(shown),
      // Where the map opens: the same point Wapsell's map shows (a zone stays rounded).
      centro: publicLocation(locationOf(shown)),
      // Tu marca (2026-12-01): the store's palette and logo, and how its products are shown.
      marca: storeBrand(brandOf(shown)),
    };
  }

  /**
   * GET /:slug/tienda/logo — the store's uploaded logo. The page asks for it with the logo's
   * version, so a new logo gets a new address and the old one may stay cached.
   */
  @Public()
  @Get('logo')
  async logo(@Param('businessSlug') businessSlug: string, @Res() res: Response) {
    const businessId = await this.companyId(businessSlug);
    const business = await this.prisma.empresa.findFirst({
      where: { id: businessId, ...STORE_ON },
      select: { configuracion: true },
    });
    const logo = brandOf(business?.configuracion ?? null).logo;
    const full = logo?.tipo === 'IMAGEN' ? photoPath(requirePhotoDir(), logo.storageKey) : null;
    if (!logo || logo.tipo !== 'IMAGEN' || !full)
      throw new NotFoundException('Esta tienda no tiene logo');
    sendPhoto(res, { path: full, mimeType: logo.mimeType }, 'public');
  }

  @Public()
  @Get('productos')
  async catalog(
    @Param('businessSlug') businessSlug: string,
    @Query('search') search?: string,
    @Query('familiaId') familyId?: string,
    @Query('subfamiliaId') subfamilyId?: string,
  ) {
    const businessId = await this.companyId(businessSlug);
    return this.storeService.catalog(
      search,
      familyId,
      subfamilyId,
      businessId,
      await this.storeSettings(businessId),
    );
  }

  /**
   * GET /:slug/tienda/catalogo — OR-B4-047: the practical store. Search without accents,
   * categories with counts, brand, price and stock filters, order (featured, best sellers, price,
   * newest) and pages of 24, with the facets the customer can still pick from.
   */
  @Public()
  @Get('catalogo')
  async browse(@Param('businessSlug') businessSlug: string, @Query() query: BrowseCatalogDto) {
    const businessId = await this.companyId(businessSlug);
    return this.storeCatalog.browse(
      businessId,
      {
        q: query.q,
        cat: query.cat,
        sub: query.sub,
        marcas: query.marca,
        min: query.min,
        max: query.max,
        conStock: Boolean(query.stock),
        enOferta: Boolean(query.oferta),
        orden: query.orden,
        pagina: query.pagina,
      },
      await this.storeSettings(businessId),
    );
  }

  /** GET /:slug/tienda/sugerencias?q= — a few products and categories while the customer types. */
  @Public()
  @Get('sugerencias')
  async suggestions(@Param('businessSlug') businessSlug: string, @Query('q') q?: string) {
    const businessId = await this.companyId(businessSlug);
    return this.storeCatalog.suggestions(
      businessId,
      String(q ?? '').slice(0, 100),
      await this.storeSettings(businessId),
    );
  }

  /**
   * GET /:slug/tienda/combos — SSD-CAT-COMBO-001 COMBO-V03: the combos the store shows, with their
   * price, what they save and their products (BR-COMBO-008).
   */
  @Public()
  @Get('combos')
  async combos(@Param('businessSlug') businessSlug: string) {
    return this.storeService.combos(await this.companyId(businessSlug));
  }

  /**
   * GET /:slug/tienda/productos/:productoId/fotos/:fotoId — a photo of a published product
   * (OR-B4-046 rule 12). A photo never changes, so browsers and proxies may keep it.
   */
  @Public()
  @Get('productos/:productoId/fotos/:fotoId')
  async photo(
    @Param('businessSlug') businessSlug: string,
    @Param('productoId') productId: string,
    @Param('fotoId') photoId: string,
    @Res() res: Response,
  ) {
    const businessId = await this.companyId(businessSlug);
    // SSD-CAT-FOTO-001: «<id>.<time>» is the file the store shows now (storePhotoRef).
    const { id, version } = parseStorePhotoRef(photoId);
    const file = await this.photos.file(businessId, productId, id, {
      publishedOnly: true,
      version,
    });
    sendPhoto(res, file, 'public');
  }

  /** GET /:slug/tienda/productos/:productoId — the product page of a published product. */
  @Public()
  @Get('productos/:productoId')
  async product(
    @Param('businessSlug') businessSlug: string,
    @Param('productoId') productId: string,
  ) {
    const businessId = await this.companyId(businessSlug);
    const business = await this.prisma.empresa.findUnique({
      where: { id: businessId },
      select: { configuracion: true },
    });
    // OR-B4-072: the attributes are public only once the Owner chose to show them.
    const layout = brandOf(business?.configuracion ?? null).publicacion.atributos;
    const { atributos, ...product } = await this.storeCatalog.product(businessId, productId);
    return { ...product, atributos: layout === 'NO' ? [] : atributos };
  }

  /**
   * GET /:slug/tienda/qr/:token — SSD-INV-QR-001 §4.2: where the QR of a product label leads.
   * Only an active, published product of this store answers with its id; anything else answers
   * «no disponible», without saying why (§13: the QR shows no private data).
   */
  @Public()
  @Get('qr/:token')
  async qr(@Param('businessSlug') businessSlug: string, @Param('token') token: string) {
    if (!/^[0-9A-Za-z]{1,16}$/.test(token)) return { disponible: false };
    return this.identification.publicTarget(await this.companyId(businessSlug), token);
  }

  @Public()
  @Get('jerarquia')
  async hierarchy(@Param('businessSlug') businessSlug: string) {
    return this.storeService.hierarchy(await this.companyId(businessSlug));
  }

  /**
   * GET /:slug/tienda/envio?lat=&lng= — OR-B4-054: what a delivery to that point costs (or why
   * there is none), and whether the store offers pickup. Only the fee and the kilometres leave:
   * never the store's point (a store that shows only its zone is measured from that zone).
   */
  @Public()
  @Get('envio')
  async deliveryQuote(
    @Param('businessSlug') businessSlug: string,
    @Query('lat') lat?: string,
    @Query('lng') lng?: string,
  ) {
    const point = { lat: Number(lat), lng: Number(lng) };
    if (!insideArgentina(point.lat, point.lng)) {
      throw new BadRequestException('Ese punto no está en Argentina.');
    }
    const business = await this.prisma.empresa.findUnique({
      where: { id: await this.companyId(businessSlug) },
      select: { configuracion: true },
    });
    const configuracion = business?.configuracion ?? null;
    const settings = deliveryOf(configuracion);
    return {
      retiro: settings.retiro,
      envio: deliveryQuote(locationOf(configuracion), settings, point),
    };
  }

  /**
   * OR-B4-055 — the old order without an account nor payment is closed: every order is paid at
   * checkout, before it exists, and only a signed-in customer pays.
   */
  @Public()
  @Post('pedidos')
  createOrder() {
    throw new GoneException('Para pedir, entrá con tu cuenta y pagá el pedido con Mercado Pago.');
  }

  @Public()
  @Get('pedidos/:id')
  async tracking(@Param('businessSlug') businessSlug: string, @Param('id') id: string) {
    return this.storeService.tracking(id, await this.companyId(businessSlug));
  }

  /**
   * OR-B4-054, fase 2b — the customer's choice checked against the store: pickup must be offered;
   * a delivery must fall inside the radius, and its fee is computed here (never taken from the
   * request).
   */
  private async deliveryFor(businessId: string, choice: DeliveryChoiceDto): Promise<OrderDelivery> {
    const business = await this.prisma.empresa.findUnique({
      where: { id: businessId },
      select: { configuracion: true },
    });
    const configuracion = business?.configuracion ?? null;
    const settings = deliveryOf(configuracion);
    if (choice.tipo === 'RETIRO') {
      if (!settings.retiro) {
        throw new BadRequestException('Este negocio no ofrece retiro en el local: elegí envío.');
      }
      return {
        tipoEntrega: 'RETIRO',
        direccionEntrega: null,
        indicacionesEntrega: null,
        latEntrega: null,
        lngEntrega: null,
        kmEntrega: null,
        costoEnvio: 0,
      };
    }
    const point = { lat: Number(choice.lat), lng: Number(choice.lng) };
    if (!insideArgentina(point.lat, point.lng)) {
      throw new BadRequestException('Ese punto no está en Argentina. Mové el pin a tu dirección.');
    }
    const quote = deliveryQuote(locationOf(configuracion), settings, point);
    if ('motivo' in quote) throw new BadRequestException(quote.motivo);
    const indicaciones = choice.indicaciones?.trim();
    return {
      tipoEntrega: 'ENVIO',
      direccionEntrega: (choice.direccion ?? '').trim(),
      indicacionesEntrega: indicaciones || null,
      latEntrega: point.lat,
      lngEntrega: point.lng,
      kmEntrega: quote.km,
      costoEnvio: quote.costo,
    };
  }

  /** POST /:slug/tienda/mis-pedidos — order as the signed-in customer (name/email from the account). */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Post('mis-pedidos')
  async placeCustomerOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Body() dto: CustomerOrderDto,
  ) {
    const { businessId, customerId } = await this.customerOf(user, businessSlug);
    // OR-B4-055: every order is paid at checkout, before it exists. D-PAY-22: by Mercado Pago, or
    // by transfer to the store's account when the store takes transfers.
    const medio = dto.medio ?? 'MERCADOPAGO';
    if (medio === 'transferencia') {
      const store = await this.prisma.empresa.findFirst({
        where: { id: businessId, ...STORE_ON },
        select: { configuracion: true },
      });
      if (!store || !transferOffered(store.configuracion)) {
        throw new ConflictException('Este negocio no recibe transferencias.');
      }
    } else if (!(await this.mercadoPago.takesOnlinePayments(businessId))) {
      throw new ConflictException(NO_ONLINE_PAYMENTS);
    }
    const delivery = dto.entrega ? await this.deliveryFor(businessId, dto.entrega) : undefined;
    const code = normalizeCode(dto.codigoAtribucion);
    const tooManyCodes =
      code !== '' && hit(`atribucion-codigo:${customerId}`, CODES_TRIED, CODES_WINDOW_MS) > 0;
    const checkout = await this.storeService.openCheckout(customerId, dto.items, businessId, {
      delivery,
      observaciones: dto.observaciones?.trim() || null,
      medioPago: medio,
      // SSD-ATR-001 §29: nobody finds codes by trying; past the limit they are not even looked up.
      atribucion: tooManyCodes
        ? undefined
        : {
            codigo: dto.codigoAtribucion,
            via: dto.codigoVia ?? 'CODIGO_CHECKOUT',
            linkVistoAt: dto.linkVistoAt ? new Date(dto.linkVistoAt) : undefined,
          },
    });
    const captured = tooManyCodes
      ? { codigo: code.slice(0, 20), estado: 'NO_VALIDA' as const }
      : checkout.atribucion;
    const atribucion = captured ? { atribucion: captured } : {};
    if (medio === 'transferencia') {
      // Where to transfer, and the exact amount, come with the checkout's own page.
      return {
        checkoutId: checkout.id,
        total: checkout.total,
        costoEnvio: checkout.costoEnvio,
        medio,
        ...atribucion,
        ...(await this.transfers.status(businessId, customerId, checkout.id)),
      };
    }
    const { url } = await this.checkout.checkoutPaymentUrl({
      businessId,
      customerId,
      checkoutId: checkout.id,
      storeSlug: businessSlug,
    });
    return {
      checkoutId: checkout.id,
      total: checkout.total,
      costoEnvio: checkout.costoEnvio,
      pagar: url,
      ...atribucion,
    };
  }

  /**
   * GET /:slug/tienda/mis-checkouts/:id — D-PAY-22..24: the customer's own checkout: its state,
   * the amount and, while they still have to transfer, the store's account.
   */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Get('mis-checkouts/:id')
  async checkoutStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('id', new ParseUUIDPipe()) checkoutId: string,
  ) {
    const { businessId, customerId } = await this.customerOf(user, businessSlug);
    return this.transfers.status(businessId, customerId, checkoutId);
  }

  /**
   * POST /:slug/tienda/mis-checkouts/:id/transferencia — «Ya transferí» (BR-PAY-037): optional
   * operation number and receipt photo (field `comprobante`). The business has 30 minutes to
   * confirm it; meanwhile the order's units are held.
   */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Post('mis-checkouts/:id/transferencia')
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('comprobante', { limits: { fileSize: RECEIPT_MAX_BYTES } }))
  async declareTransfer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('id', new ParseUUIDPipe()) checkoutId: string,
    @Body() dto: DeclareTransferDto,
    @UploadedFile() comprobante?: Express.Multer.File,
  ) {
    const { businessId, customerId } = await this.customerOf(user, businessSlug);
    return this.transfers.declare(businessId, customerId, checkoutId, {
      referencia: dto.referencia,
      receipt: comprobante ? { buffer: comprobante.buffer, size: comprobante.size } : undefined,
    });
  }

  /** POST /:slug/tienda/mis-checkouts/:id/pagar — OR-B4-055: back to the payment of a checkout. */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Post('mis-checkouts/:id/pagar')
  @HttpCode(200)
  async payCheckout(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('id', new ParseUUIDPipe()) checkoutId: string,
  ) {
    const { businessId, customerId } = await this.customerOf(user, businessSlug);
    // OR-B4-065: a payment left halfway opens no order in a store suspended meanwhile.
    const open = await this.prisma.empresa.count({ where: { id: businessId, ...STORE_ON } });
    if (!open) throw new ConflictException(STORE_SUSPENDED);
    return this.checkout.checkoutPaymentUrl({
      businessId,
      customerId,
      checkoutId,
      storeSlug: businessSlug,
    });
  }

  /**
   * GET /:slug/tienda/mis-direcciones — OR-B4-054, fase 2b: the addresses saved in the customer's
   * Wapsell account. An account of this store alone has none, and cannot save them.
   */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Get('mis-direcciones')
  async savedAddresses(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
  ) {
    const buyerId = await this.buyerOf(user, businessSlug);
    return {
      direcciones: buyerId ? await this.addresses.list(buyerId) : [],
      puedeGuardar: buyerId !== null,
    };
  }

  /** POST /:slug/tienda/mis-direcciones — save an address in the customer's Wapsell account. */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Post('mis-direcciones')
  async saveAddress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Body() dto: SaveAddressDto,
  ) {
    return this.addresses.create(await this.ownBuyer(user, businessSlug), dto);
  }

  /** PUT /:slug/tienda/mis-direcciones/:id — change one of the customer's saved addresses. */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Put('mis-direcciones/:id')
  async updateAddress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SaveAddressDto,
  ) {
    return this.addresses.update(await this.ownBuyer(user, businessSlug), id, dto);
  }

  /** DELETE /:slug/tienda/mis-direcciones/:id — forget one of the customer's saved addresses. */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Delete('mis-direcciones/:id')
  async removeAddress(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.addresses.remove(await this.ownBuyer(user, businessSlug), id);
  }

  private async buyerOf(user: AuthenticatedUser, businessSlug: string) {
    const { businessId, customerId } = await this.customerOf(user, businessSlug);
    return this.addresses.buyerOf(businessId, customerId);
  }

  private async ownBuyer(user: AuthenticatedUser, businessSlug: string) {
    const buyerId = await this.buyerOf(user, businessSlug);
    if (!buyerId) {
      throw new ForbiddenException(
        'Para guardar direcciones, entrá con tu cuenta de Wapsell. Igual podés escribirla para este pedido.',
      );
    }
    return buyerId;
  }

  /** GET /:slug/tienda/mis-pedidos — the signed-in customer's orders in this store. */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Get('mis-pedidos')
  async customerOrders(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
  ) {
    const { businessId, customerId } = await this.customerOf(user, businessSlug);
    return this.storeService.customerOrders(customerId, businessId);
  }

  /** POST /:slug/tienda/mis-pedidos/:id/pagar — Mercado Pago checkout for a confirmed order. */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Post('mis-pedidos/:id/pagar')
  @HttpCode(200)
  async payOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('id') orderId: string,
  ) {
    const { businessId, customerId } = await this.customerOf(user, businessSlug);
    return this.checkout.checkoutUrl({ businessId, customerId, orderId, storeSlug: businessSlug });
  }

  /** GET /:slug/tienda/mis-compras — OR-B4-035 rule 1: the customer's purchases and their returns. */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Get('mis-compras')
  async customerPurchases(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
  ) {
    const { businessId, customerId } = await this.customerOf(user, businessSlug);
    return this.returns.customerPurchases(businessId, customerId);
  }

  /** POST /:slug/tienda/mis-compras/:ventaId/devolucion — the customer asks for a return. */
  @AllowCustomer()
  @CanonicalPermission(CUSTOMER_POLICY)
  @Post('mis-compras/:ventaId/devolucion')
  async requestReturn(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessSlug') businessSlug: string,
    @Param('ventaId') ventaId: string,
    @Body() dto: CustomerReturnDto,
  ) {
    const { businessId, customerId } = await this.customerOf(user, businessSlug);
    return this.returns.createForCustomer(businessId, customerId, { ...dto, ventaId });
  }
}
