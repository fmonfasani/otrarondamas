import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Patch,
  Put,
  Post,
  Query,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import 'multer';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { BusinessContextService } from '../business-context/business-context.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CreateProductDto } from './dto/create-product.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { PublishProductsDto } from './dto/publish-products.dto';
import { ReviewSuggestedPriceDto } from './dto/review-suggested-price.dto';
import { CatalogStructureService } from './catalog-structure.service';
import { resolveCode } from './code-resolver';
import { QuickCreateDto } from './dto/quick-create.dto';
import { baseLinkFor, lookupCode, type BaseLink } from './quick-create-suggestion';
import { cleanAttributes } from './product-attributes';
import { LABEL, externalCodeOf, isGtinType, normalizeExternal } from './product-identifiers';
import { ProductIdentificationService } from './product-identification.service';
import { NEW_PRODUCT_FLAGS, nextCatalogFlags } from './catalog-flags';
import { gtinProblem, normalizeGtin } from './gtin';
import { ReorderPhotosDto } from './dto/reorder-photos.dto';
import { CutoutDto, UpdatePhotoDto } from './dto/photo-tags.dto';
import { PHOTO_MAX_BYTES, photoVersionOf } from './product-photos';
import { ProductPhotosService, sendPhoto } from './product-photos.service';
import { productAuditEntry, recordAudit, recordAuditMany } from '../auditoria/product-audit';
import {
  CanonicalPermission,
  PRODUCT_UPDATE,
} from '../authorization/canonical-permission.decorator';
import { hasCanonicalPermission } from '../authorization/canonical-permissions';
import { PRICE_HISTORY_READ, priceHistory } from './price-history';
import { canSeeCost, hideCost } from './cost-visibility';
import { ProductSearchService } from './product-search.service';
import { PRODUCT_VIEWS } from './product-search';
import { assertCanPublish } from '../negocio/plan-limits';
import { lockBarcode } from './barcode-lock';

/** D-CAT-08 A: the answer when the unique index finds the code on another product. */
const BARCODE_TAKEN_BY_PRODUCT = 'Ese código de barras ya lo usa otro producto.';

type CompanyScopedTx = Parameters<
  Parameters<ReturnType<CompanyScopedPrismaService['forCompany']>['$transaction']>[0]
>[0];

function attributesOf(list: ReadonlyArray<{ nombre: string; valor: string }>) {
  const clean = cleanAttributes(list);
  if ('problema' in clean) throw new BadRequestException(clean.problema);
  return clean.atributos;
}

/**
 * Product CRUD on RF-03 + the hierarchical catalog categorization model
 * (Family → Subfamily → Type → Subtype, see schema.prisma and the catalog
 * definition session). Does not implement the rest of
 * docs/spec-catalogo-productos.md (separate Presentation/SKU variant, origin
 * code, import/reconciliation) — that document remains unapproved for
 * everything else (see docs/scaffolding-notas.md, section 8).
 *
 * No physical DELETE: RF-03 only asks to deactivate (activo=false) via PATCH,
 * same as INV-02 for sales. No endpoint deletes a product from the database.
 *
 * S-V1-04: BusinessContext enters through THE ENTRY BOUNDARY of this surface.
 * The controller resolves the context of the authenticated actor
 * (User → ACTIVE Membership → businessId) and hands the derived empresaId to
 * CompanyScopedPrismaService, which remains the enforcement.
 *
 * Deliberate behavior change: the four handlers no longer read `user.empresaId`
 * from the JWT. That field still exists (the JWT is not touched in this slice,
 * the debt is accepted during the transition) but for Catalog the effective
 * tenant comes from the actor's Membership. If the token said one company and
 * the Membership says another, the Membership wins: it is impossible to change
 * the effective tenant from the caller.
 *
 * This is NOT a second isolation or authorization mechanism: the global guards
 * (JwtAuthGuard + PermissionsGuard) and ApprovedDossierGuard are unchanged,
 * validateHierarchy() is preserved intact, and the final enforcement remains
 * CompanyScopedPrismaService + companyScopeExtension + B3 relation ownership.
 */
@ApiTags('catalogo')
@ApiBearerAuth()
@Controller('catalogo/productos')
@UseGuards(ApprovedDossierGuard) // RF-17: real business operation, see cash-register.controller.ts
export class CatalogController {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly businessContext: BusinessContextService,
    private readonly structure: CatalogStructureService,
    private readonly photos: ProductPhotosService,
    private readonly identification: ProductIdentificationService,
    private readonly productSearch: ProductSearchService,
  ) {}

  /**
   * Single point of translation context → empresaId for this surface.
   * Fails closed (Forbidden/NotFound/Conflict) without a valid ACTIVE
   * Membership, before touching the domain: the error comes from
   * BusinessContextService, not from a comparison here.
   */
  private async resolveCompanyIdFromContext(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  /** The Business and the actor's role in it, for what depends on both (D-SRC-05: costs). */
  private async resolveActor(user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    const companyId = await this.businessContext.resolveCompanyId(context.businessId);
    return { companyId, holder: context };
  }

  /**
   * SSD-SRC-001 stage 1: the search of the Business's products, with its filters, cards and
   * options. The whole query string is read by productSearchParams (unknown filters are ignored).
   */
  @CanonicalPermission('CATALOG_VIEW')
  @Get('buscar')
  async searchProducts(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: Record<string, unknown>,
  ) {
    const { companyId, holder } = await this.resolveActor(user);
    return this.productSearch.search(companyId, holder, query);
  }

  /** BR-SRC-010: the products of every page, for an action over all the results. */
  @CanonicalPermission('CATALOG_VIEW')
  @Get('buscar/ids')
  async searchProductIds(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: Record<string, unknown>,
  ) {
    const { companyId, holder } = await this.resolveActor(user);
    // `vista`: the screen whose own filters are in the query; an unknown one is Productos.
    const view = PRODUCT_VIEWS.find((v) => v === query.vista && v !== 'precios');
    return this.productSearch.ids(companyId, holder, query, view);
  }

  @CanonicalPermission('CATALOG_VIEW')
  @Get()
  async listProducts(
    @CurrentUser() user: AuthenticatedUser,
    @Query('activo') active?: string,
    @Query('search') search?: string,
  ) {
    const { companyId, holder } = await this.resolveActor(user);
    const db = this.prismaFactory.forCompany(companyId);
    const where: Prisma.ProductoWhereInput = {
      ...(active === undefined ? {} : { activo: active === 'true' }),
      // Simple search by name or internal code, case-insensitive.
      // With `search` the result is limited to 50 rows: without this limit, a
      // full listing of the real catalog (4,342 products, see
      // docs/scaffolding-notas.md section 10) is impractical to render in a
      // sale selector. Without `search`, the previous behavior is kept
      // (full listing, no limit) so existing uses of the endpoint keep working.
      /* eslint-disable indent -- known false positive of the `indent` rule
         with a ternary returning a nested object (same pattern as in
         dto/login.dto.ts) */
      ...(search
        ? {
            OR: [
              { nombre: { contains: search, mode: 'insensitive' } },
              { codigoInterno: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
      /* eslint-enable indent */
    };
    const products = await db.producto.findMany({
      where,
      orderBy: { nombre: 'asc' },
      // Owner 2026-12-25: the panel marks a published product without a photo («Falta foto»).
      include: { _count: { select: { ProductoFoto: true } } },
      ...(search ? { take: 50 } : {}),
    });
    const costs = canSeeCost(holder);
    return products.map((p) => hideCost(p, costs));
  }

  /**
   * SSD-PROC-DOC-001 DOC-V04 (D-DOC-10): the products made from a supplier document that nobody
   * reviewed yet (they stay unpublished until then), newest first.
   */
  @CanonicalPermission('CATALOG_VIEW')
  @Get('para-revisar')
  async toReview(@CurrentUser() user: AuthenticatedUser) {
    const { companyId, holder } = await this.resolveActor(user);
    const db = this.prismaFactory.forCompany(companyId);
    const products = await db.producto.findMany({
      where: { revisarDesdeDocumento: true, activo: true },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        nombre: true,
        codigoInterno: true,
        costo: true,
        precioMinorista: true,
        publicado: true,
        createdAt: true,
        _count: { select: { ProductoFoto: true } },
      },
    });
    const costs = canSeeCost(holder);
    return products.map((p) => hideCost(p, costs));
  }

  /** DOC-V04: «Listo»: the product leaves «Nuevos para revisar» (published or not). */
  @CanonicalPermission('CATALOG_MANAGE')
  @Post(':id/revisado')
  @HttpCode(200)
  async reviewed(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    const db = this.prismaFactory.forCompany(companyId);
    const product = await db.producto.findFirst({
      where: { id },
      select: { id: true, nombre: true, revisarDesdeDocumento: true },
    });
    if (!product) throw new NotFoundException('Producto no encontrado');
    if (!product.revisarDesdeDocumento) return { id, revisarDesdeDocumento: false };
    return db.$transaction(async (tx) => {
      await tx.producto.update({ where: { id }, data: { revisarDesdeDocumento: false } });
      await recordAudit(tx, companyId, user.id, {
        accion: 'PRODUCTO_EDITADO',
        entidad: 'Producto',
        entidadId: id,
        antes: { nombre: product.nombre, revisarDesdeDocumento: true },
        despues: { nombre: product.nombre, revisarDesdeDocumento: false },
      });
      return { id, revisarDesdeDocumento: false };
    });
  }

  @CanonicalPermission('CATALOG_VIEW')
  @Get(':id')
  async getProduct(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    // The client is already filtered by the company resolved from the context
    // (see company-scope.extension.ts): if the product belongs to another
    // company, this query simply does not find it, without this controller
    // having to know anything about isolation.
    const { companyId, holder } = await this.resolveActor(user);
    const db = this.prismaFactory.forCompany(companyId);
    const product = await db.producto.findUnique({ where: { id } });
    if (!product) {
      throw new NotFoundException('Producto no encontrado');
    }
    return hideCost(product, canSeeCost(holder));
  }

  /**
   * SSD-CAT-001 D-CAT-04 A: the price history of a product, read from the audit trail (no table
   * of its own). Whoever sees the catalog sees its prices; who made each change follows the audit
   * rule (OR-B4-041): every name with AUDIT_VIEW_ALL, otherwise only one's own.
   */
  @CanonicalPermission('CATALOG_VIEW')
  @Get(':id/historial-precios')
  async getPriceHistory(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    const companyId = await this.businessContext.resolveCompanyId(context.businessId);
    const db = this.prismaFactory.forCompany(companyId);
    const product = await db.producto.findUnique({ where: { id }, select: { id: true } });
    if (!product) {
      throw new NotFoundException('Producto no encontrado');
    }
    const rows = await db.auditLog.findMany({
      where: { entidadAfectada: 'Producto', entidadId: id },
      include: { Usuario: { select: { id: true, nombre: true } } },
      orderBy: { fechaHora: 'desc' },
      take: PRICE_HISTORY_READ,
    });
    return priceHistory(rows, {
      usuarioId: user.id,
      todo: hasCanonicalPermission(context, 'AUDIT_VIEW_ALL'),
      costos: canSeeCost(context),
    });
  }

  @CanonicalPermission(['CATALOG_MANAGE', 'PRICING_CHANGE'])
  @Post()
  async createProduct(@Body() dto: CreateProductDto, @CurrentUser() user: AuthenticatedUser) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    const db = this.prismaFactory.forCompany(companyId);
    return this.insertProduct(db, companyId, user.id, dto);
  }

  /**
   * SSD-CAT-ALTA-001 — the product with its code, QR and attributes in one go (BR-ALTA-009),
   * with the rules of the create above (BR-ALTA-001). The photo travels apart, afterwards.
   */
  @CanonicalPermission(['CATALOG_MANAGE', 'PRICING_CHANGE'])
  @Post('alta-rapida')
  async quickCreate(@Body() dto: QuickCreateDto, @CurrentUser() user: AuthenticatedUser) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    const db = this.prismaFactory.forCompany(companyId);
    const made = await this.quickCreated(db, companyId, dto.claveIdempotencia);
    if (made) return made;

    const { barcode, own } = await this.quickCode(db, dto.codigo);
    // D-ALTA-04 A: a product made from a base suggestion gets that base's updates (F1e E4).
    const base = await baseLinkFor(db, dto.catalogoBaseItemId, barcode);

    try {
      const product = await this.insertProduct(
        db,
        companyId,
        user.id,
        { ...dto, codigoBarras: barcode },
        {
          claveAlta: dto.claveIdempotencia,
          // D-DOC-10: made from a supplier document, it waits in «Nuevos para revisar».
          origen: dto.desdeDocumento ? 'DOCUMENTO_PROVEEDOR' : 'ALTA_RAPIDA',
          base,
          after: async (tx, productId) => {
            if (own) {
              await tx.identificadorProducto.create({
                data: {
                  businessId: companyId,
                  productoId: productId,
                  tipo: 'OTRO',
                  valor: own,
                  origen: 'NEGOCIO',
                },
              });
              await recordAudit(tx, companyId, user.id, {
                accion: 'PRODUCTO_IDENTIFICADOR_AGREGADO',
                entidad: 'Producto',
                entidadId: productId,
                despues: { nombre: dto.nombre, tipo: LABEL.OTRO, codigo: own },
              });
            }
            if (dto.crearQr) {
              await this.identification.ensureQrs(tx, companyId, [productId], user.id);
            }
          },
        },
      );
      return { producto: product, qr: await this.qrOf(db, companyId, product.id), repetido: false };
    } catch (error) {
      // Two sends of the same form at once: the second one answers with what the first made.
      const already = await this.quickCreated(db, companyId, dto.claveIdempotencia);
      if (already) return already;
      throw error;
    }
  }

  /**
   * SSD-CAT-ALTA-001 §24 — the code read in the quick create: the product that already has it, or
   * what the published base catalogs know about it (D-ALTA-04 A). Nothing is saved (BR-ALTA-002).
   */
  @CanonicalPermission(['CATALOG_MANAGE', 'PRICING_CHANGE'])
  @Get('alta-rapida/codigo/:codigo')
  async quickCodeLookup(@Param('codigo') codigo: string, @CurrentUser() user: AuthenticatedUser) {
    const raw = codigo.trim();
    if (!raw || raw.length > 200) throw new BadRequestException('Leé o escribí un código.');
    const companyId = await this.resolveCompanyIdFromContext(user);
    return lookupCode(this.prismaFactory.forCompany(companyId), raw);
  }

  /** Where the read code goes; a code the business already has stops the create (BR-ALTA-007). */
  private async quickCode(
    db: ReturnType<CompanyScopedPrismaService['forCompany']>,
    codigo: string | undefined,
  ): Promise<{ barcode?: string; own: string | null }> {
    const raw = codigo?.trim() ?? '';
    if (!raw) return { own: null };
    const read = externalCodeOf(raw);
    if ('problema' in read) throw new BadRequestException(read.problema);
    const owner = await resolveCode(db, raw).catch((error) => {
      if (error instanceof NotFoundException) return null;
      throw error;
    });
    if (owner) throw new ConflictException(`Ese código ya es de «${owner.producto.nombre}».`);
    if (isGtinType(read.tipo)) return { barcode: read.valor, own: null };
    const normalized = normalizeExternal('OTRO', read.valor);
    if ('problema' in normalized) throw new BadRequestException(normalized.problema);
    return { own: normalized.valor };
  }

  private async qrOf(
    db: ReturnType<CompanyScopedPrismaService['forCompany']>,
    companyId: string,
    productoId: string,
  ) {
    const qr = await db.identificadorProducto.findFirst({
      where: { productoId, tipo: 'QR_WAPSELL', activo: true },
      select: { id: true, valor: true },
    });
    if (!qr) return null;
    return this.identification.qrView(
      qr.id,
      qr.valor,
      await this.identification.slugOf(db, companyId),
    );
  }

  private async quickCreated(
    db: ReturnType<CompanyScopedPrismaService['forCompany']>,
    companyId: string,
    claveAlta: string,
  ) {
    const product = await db.producto.findFirst({ where: { claveAlta } });
    if (!product) return null;
    return { producto: product, qr: await this.qrOf(db, companyId, product.id), repetido: true };
  }

  private async insertProduct(
    db: ReturnType<CompanyScopedPrismaService['forCompany']>,
    companyId: string,
    userId: string,
    dto: CreateProductDto,
    extra: {
      claveAlta?: string;
      origen?: 'ALTA_RAPIDA' | 'DOCUMENTO_PROVEEDOR';
      base?: BaseLink | null;
      after?: (tx: CompanyScopedTx, productId: string) => Promise<void>;
    } = {},
  ) {
    await this.validateHierarchy(db, {
      familiaId: dto.familiaId,
      subfamiliaId: dto.subfamiliaId,
      tipoId: dto.tipoId,
      subtipoId: dto.subtipoId,
    });
    // empresaId comes from the resolved context (the actor's Membership),
    // never from the JWT or the body: companyScopeExtension also forces it on
    // `create`, so an arbitrary empresaId from the request cannot change the
    // effective tenant. The explicit Prisma.ProductoUncheckedCreateInput
    // annotation ("unchecked" form: familiaId etc. as a plain string, not
    // `familia: { connect: ... } }`) is required because, through the generic
    // type returned by the extension, TypeScript cannot resolve the
    // `Exact<XOR<...>>` that Prisma demands for `create` and rejects it with a
    // confusing error.
    // OR-B4-046: a new product stays outside the store unless it is published.
    const codigoBarras = await this.checkedBarcode(db, dto.codigoBarras);
    // A new product has no photos yet, so it cannot be published at once (Owner 2026-12-25).
    const fromDocument = extra.origen === 'DOCUMENTO_PROVEEDOR';
    const flags = nextCatalogFlags(
      { ...NEW_PRODUCT_FLAGS, fotos: 0 },
      {
        activo: dto.activo,
        // BR-DOC-008: a product made from a document is never published at once.
        publicado: fromDocument ? false : dto.publicado,
        destacado: dto.destacado,
      },
    );
    // D-PLT-03: a published product takes a place of the plan.
    if (flags.publicado) await assertCanPublish(db, companyId);
    const data: Prisma.ProductoUncheckedCreateInput = {
      nombre: dto.nombre,
      codigoInterno: dto.codigoInterno?.trim() ?? '',
      codigoBarras,
      marca: dto.marca,
      familiaId: dto.familiaId,
      subfamiliaId: dto.subfamiliaId,
      tipoId: dto.tipoId,
      subtipoId: dto.subtipoId,
      unidadBase: dto.unidadBase,
      costo: dto.costo,
      precioMinorista: dto.precioMinorista,
      precioMayorista: dto.precioMayorista,
      descuentoPorcentaje: dto.descuentoPorcentaje,
      ...flags,
      descripcion: descriptionOf(dto.descripcion),
      ...(dto.atributos ? { atributos: attributesOf(dto.atributos) } : {}),
      claveAlta: extra.claveAlta,
      revisarDesdeDocumento: fromDocument,
      ...(extra.base
        ? { catalogoBaseItemId: extra.base.itemId, catalogoBaseVersion: extra.base.version }
        : {}),
      // OR-B4-046 rule 9: whether its lots carry an expiry date.
      controlaVencimiento: dto.controlaVencimiento,
      // D-CAT-01 A: 21 % and not reviewed unless a person chose the rate.
      ...(dto.alicuotaIva ? { alicuotaIva: dto.alicuotaIva, alicuotaIvaRevisada: true } : {}),
      stockMinimo: dto.stockMinimo,
      businessId: companyId,
    };
    // OR-B4-028: a typed code is kept (a duplicate is a 409); an omitted one is
    // generated and regenerated if another product took it in the meantime.
    const generate = !dto.codigoInterno?.trim();
    for (let attempt = 0; ; attempt++) {
      if (generate) data.codigoInterno = await this.structure.nextProductCode(db, dto.familiaId);
      try {
        // OR-B4-041: the new product and its prices go to the audit trail with it.
        return await db.$transaction(async (tx) => {
          // D-CAT-08 A: the presentations are checked again inside the transaction.
          await this.barcodeFreeOfPresentations(tx, companyId, data.codigoBarras);
          const product = await tx.producto.create({ data });
          await recordAudit(tx, companyId, userId, {
            accion: 'PRODUCTO_CREADO',
            entidad: 'Producto',
            entidadId: product.id,
            despues: {
              nombre: product.nombre,
              codigoInterno: product.codigoInterno,
              costo: product.costo,
              precioMinorista: product.precioMinorista,
              precioMayorista: product.precioMayorista,
              descuentoPorcentaje: product.descuentoPorcentaje,
              publicado: product.publicado,
              ...(extra.origen ? { origen: extra.origen } : {}),
              ...(extra.base ? { catalogoBase: extra.base.catalogo } : {}),
            },
          });
          await extra.after?.(tx, product.id);
          return product;
        });
      } catch (error) {
        const duplicate =
          error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
        if (!duplicate) throw error;
        if (String(error.meta?.target ?? '').includes('codigoBarras')) {
          throw new ConflictException(BARCODE_TAKEN_BY_PRODUCT);
        }
        // A repeated quick-create key is not a code clash: the caller answers it.
        if (String(error.meta?.target ?? '').includes('claveAlta')) throw error;
        if (!generate || attempt >= 4) {
          throw new ConflictException('Ya existe un producto con ese código interno');
        }
      }
    }
  }

  @CanonicalPermission(PRODUCT_UPDATE)
  @Patch(':id')
  async updateProduct(
    @Param('id') id: string,
    @Body() dto: UpdateProductDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    const db = this.prismaFactory.forCompany(companyId);
    const existing = await db.producto.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Producto no encontrado');
    }
    // Partial scope: if the body carries ONLY some of the 4 levels (e.g. only
    // the Subtype within the same Subfamily), it is completed with what the
    // product already had before validating the chain — the hierarchy is
    // always validated complete, never partially.
    if (dto.familiaId || dto.subfamiliaId || dto.tipoId || dto.subtipoId) {
      await this.validateHierarchy(db, {
        familiaId: dto.familiaId ?? existing.familiaId,
        subfamiliaId: dto.subfamiliaId ?? existing.subfamiliaId,
        tipoId: dto.tipoId ?? existing.tipoId,
        subtipoId: dto.subtipoId ?? existing.subtipoId,
      });
    }
    // OR-B4-046: deactivating or unpublishing takes the product out of the store and drops the
    // featured mark; publishing an inactive product is refused.
    const fotos =
      dto.publicado === true && !existing.publicado
        ? await db.productoFoto.count({ where: { productoId: id } })
        : undefined;
    const flags = nextCatalogFlags(
      { ...existing, fotos },
      {
        activo: dto.activo,
        publicado: dto.publicado,
        destacado: dto.destacado,
      },
    );
    if (flags.publicado && !existing.publicado) await assertCanPublish(db, companyId);
    // A code that does not change is kept as it is (older codes may predate the GTIN rule).
    const barcodeChanges =
      dto.codigoBarras !== undefined && (dto.codigoBarras.trim() || null) !== existing.codigoBarras;
    const codigoBarras = barcodeChanges
      ? await this.checkedBarcode(db, dto.codigoBarras, id)
      : undefined;
    const data: Prisma.ProductoUncheckedUpdateInput = {
      ...dto,
      codigoBarras: barcodeChanges ? codigoBarras : undefined,
      ...flags,
      ...(dto.descripcion === undefined ? {} : { descripcion: descriptionOf(dto.descripcion) }),
      atributos: dto.atributos === undefined ? undefined : attributesOf(dto.atributos),
      // D-CAT-01 A: a person chose or confirmed the IVA rate.
      ...(dto.alicuotaIva ? { alicuotaIvaRevisada: true } : {}),
      // D10: a person set the price, so the pending suggestion is answered.
      ...(dto.precioMinorista === undefined ? {} : { precioSugerido: null }),
    };
    // OR-B4-041: price changes, (de)activations, store changes and edits, with before and after.
    return db
      .$transaction(async (tx) => {
        if (barcodeChanges) await this.barcodeFreeOfPresentations(tx, companyId, codigoBarras);
        const updated = await tx.producto.update({ where: { id }, data });
        const entry = productAuditEntry(existing, updated);
        if (entry) await recordAudit(tx, companyId, user.id, entry);
        return updated;
      })
      .catch((error: unknown) => {
        // D-CAT-08 A: another product took the code between the check and the write.
        if (
          error instanceof Prisma.PrismaClientKnownRequestError &&
          error.code === 'P2002' &&
          String(error.meta?.target ?? '').includes('codigoBarras')
        ) {
          throw new ConflictException(BARCODE_TAKEN_BY_PRODUCT);
        }
        throw error;
      });
  }

  /**
   * OR-B4-046 — publish or unpublish many products at once: the ones picked in the list, or a
   * whole category. Only active products are published; unpublishing also drops «destacado».
   * Products already in the asked state are left alone, and each one that changes goes to the
   * audit trail. The ones Wapsell suspended are not published: `suspendidos` says how many.
   */
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('publicacion')
  @HttpCode(200)
  async publish(@Body() dto: PublishProductsDto, @CurrentUser() user: AuthenticatedUser) {
    const byIds = Boolean(dto.ids?.length);
    if (byIds === Boolean(dto.familiaId)) {
      throw new BadRequestException('Elegí los productos o una categoría.');
    }
    const companyId = await this.resolveCompanyIdFromContext(user);
    const db = this.prismaFactory.forCompany(companyId);
    const chosen: Prisma.ProductoWhereInput = {
      ...(byIds ? { id: { in: dto.ids } } : { familiaId: dto.familiaId }),
      publicado: !dto.publicado,
      ...(dto.publicado ? { activo: true } : {}),
    };
    return db.$transaction(async (tx) => {
      const products = await tx.producto.findMany({
        where: {
          ...chosen,
          ...(dto.publicado ? { suspendidoAt: null, ProductoFoto: { some: {} } } : {}),
        },
        select: { id: true, nombre: true },
      });
      const suspendidos = dto.publicado
        ? await tx.producto.count({ where: { ...chosen, suspendidoAt: { not: null } } })
        : 0;
      // Owner 2026-12-25: nothing is published without a photo; those are left out and counted.
      const sinFoto = dto.publicado
        ? await tx.producto.count({
            where: { ...chosen, suspendidoAt: null, ProductoFoto: { none: {} } },
          })
        : 0;
      if (products.length === 0) return { actualizados: 0, suspendidos, sinFoto };
      // D-PLT-03: all of them fit in the plan, or none is published.
      if (dto.publicado) await assertCanPublish(tx, companyId, products.length);
      await tx.producto.updateMany({
        where: { id: { in: products.map((p) => p.id) } },
        data: dto.publicado ? { publicado: true } : { publicado: false, destacado: false },
      });
      await recordAuditMany(
        tx,
        companyId,
        user.id,
        products.map((product) => ({
          accion: dto.publicado ? 'PRODUCTO_PUBLICADO' : 'PRODUCTO_DESPUBLICADO',
          entidad: 'Producto',
          entidadId: product.id,
          antes: { nombre: product.nombre, publicado: !dto.publicado },
          despues: { nombre: product.nombre, publicado: dto.publicado },
        })),
      );
      return { actualizados: products.length, suspendidos, sinFoto };
    });
  }

  /**
   * D10 (OR-B4-046 stage C1) — after a new cost, Wapsell suggests the price that keeps the markup;
   * a person applies it (the price changes, recorded like any price change) or keeps the current
   * price (the suggestion is dropped, and that is recorded too).
   */
  @CanonicalPermission('PRICING_CHANGE')
  @Post(':id/precio-sugerido')
  @HttpCode(200)
  async reviewSuggestedPrice(
    @Param('id') id: string,
    @Body() dto: ReviewSuggestedPriceDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    const db = this.prismaFactory.forCompany(companyId);
    return db.$transaction(async (tx) => {
      const existing = await tx.producto.findUnique({ where: { id } });
      if (!existing) throw new NotFoundException('Producto no encontrado');
      if (existing.precioSugerido === null) {
        throw new ConflictException('Este producto no tiene un precio sugerido para revisar.');
      }
      const updated = await tx.producto.update({
        where: { id },
        data: dto.aplicar
          ? { precioMinorista: existing.precioSugerido, precioSugerido: null }
          : { precioSugerido: null },
      });
      const entry = dto.aplicar
        ? productAuditEntry(existing, updated)
        : {
            accion: 'PRODUCTO_PRECIO_SUGERIDO_DESCARTADO' as const,
            entidad: 'Producto',
            entidadId: id,
            antes: {
              nombre: existing.nombre,
              precioMinorista: existing.precioMinorista.toNumber(),
              precioSugerido: existing.precioSugerido.toNumber(),
            },
            despues: {
              nombre: existing.nombre,
              precioMinorista: existing.precioMinorista.toNumber(),
            },
          };
      if (entry) await recordAudit(tx, companyId, user.id, entry);
      return updated;
    });
  }

  /** OR-B4-046 rule 12 — the photos of a product, in order (the first is the store's photo). */
  @CanonicalPermission('CATALOG_VIEW')
  @Get(':id/fotos')
  async listPhotos(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.photos.list(await this.resolveCompanyIdFromContext(user), id);
  }

  /** Adds a photo (JPG, PNG or WebP, up to 5 MB, up to 5 per product). */
  @CanonicalPermission('CATALOG_MANAGE')
  @Post(':id/fotos')
  // A little above the limit, so a slightly bigger photo gets the Business's own message.
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: PHOTO_MAX_BYTES + 1024 * 1024 } }),
  )
  async addPhoto(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.photos.add(await this.resolveCompanyIdFromContext(user), user.id, id, file);
  }

  /** Puts the given photos first, in that order. */
  @CanonicalPermission('CATALOG_MANAGE')
  @Patch(':id/fotos/orden')
  async reorderPhotos(
    @Param('id') id: string,
    @Body() dto: ReorderPhotosDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.photos.reorder(await this.resolveCompanyIdFromContext(user), user.id, id, dto.ids);
  }

  /** SSD-CAT-FOTO-001 PR-FOTO-02: the tags and the alternative text of a photo. */
  @CanonicalPermission('CATALOG_MANAGE')
  @Patch(':id/fotos/:fotoId')
  async updatePhoto(
    @Param('id') id: string,
    @Param('fotoId') photoId: string,
    @Body() dto: UpdatePhotoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.photos.update(
      await this.resolveCompanyIdFromContext(user),
      user.id,
      id,
      photoId,
      dto,
    );
  }

  /** SSD-CAT-FOTO-001 PR-FOTO-03: the version without background (PNG up to 5 MB). */
  @CanonicalPermission('CATALOG_MANAGE')
  @Put(':id/fotos/:fotoId/sin-fondo')
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: PHOTO_MAX_BYTES + 1024 * 1024 } }),
  )
  async saveCutout(
    @Param('id') id: string,
    @Param('fotoId') photoId: string,
    @UploadedFile() file: Express.Multer.File,
    @Body() dto: CutoutDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    return this.photos.saveCutout(companyId, user.id, id, photoId, file, dto.updatedAt);
  }

  /** PR-FOTO-03: drops the version without background; the store shows the original again. */
  @CanonicalPermission('CATALOG_MANAGE')
  @Delete(':id/fotos/:fotoId/sin-fondo')
  async removeCutout(
    @Param('id') id: string,
    @Param('fotoId') photoId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    return this.photos.removeCutout(companyId, user.id, id, photoId);
  }

  @CanonicalPermission('CATALOG_MANAGE')
  @Delete(':id/fotos/:fotoId')
  async removePhoto(
    @Param('id') id: string,
    @Param('fotoId') photoId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.photos.remove(await this.resolveCompanyIdFromContext(user), user.id, id, photoId);
  }

  /** The file of a photo, for the panel (any product of the Business, published or not). */
  @CanonicalPermission('CATALOG_VIEW')
  @Get(':id/fotos/:fotoId')
  async photoFile(
    @Param('id') id: string,
    @Param('fotoId') photoId: string,
    @Query('version') version: string | undefined,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ) {
    const companyId = await this.resolveCompanyIdFromContext(user);
    sendPhoto(
      res,
      await this.photos.file(companyId, id, photoId, {
        publishedOnly: false,
        version: photoVersionOf(version),
      }),
      'private',
    );
  }

  /**
   * Verifies that the 4 levels exist, belong to this company AND chain
   * together (Subtype→Type→Subfamily→Family) — none of the 4 can inherit the
   * scope automatically from a simple FK, and nothing prevents the database
   * from holding a real Subtype that belongs to a different Subfamily than the
   * one indicated.
   */
  /**
   * D-CAT-08 A: inside the writing transaction, with the code locked, no presentation of the
   * business may hold it (the unique index covers the products).
   */
  private async barcodeFreeOfPresentations(
    tx: CompanyScopedTx,
    companyId: string,
    gtin: string | null | undefined,
  ) {
    if (!gtin) return;
    await lockBarcode(tx, companyId, gtin);
    const presentation = await tx.presentacion.findFirst({
      where: { codigoBarras: gtin },
      select: { id: true },
    });
    if (presentation) {
      throw new ConflictException('Ese código de barras ya lo usa una presentación.');
    }
  }

  /**
   * Mercadería F1 (D5): a barcode is a valid GTIN, stored as digits, and not taken by another
   * product or presentation of the business. Empty clears it.
   */
  private async checkedBarcode(
    db: ReturnType<CompanyScopedPrismaService['forCompany']>,
    value: string | undefined,
    selfId?: string,
  ): Promise<string | null> {
    const text = value?.trim() ?? '';
    if (!text) return null;
    const problem = gtinProblem(text);
    if (problem) throw new BadRequestException(problem);
    const gtin = normalizeGtin(text) as string;
    const [product, presentation] = await Promise.all([
      db.producto.findFirst({
        where: { codigoBarras: gtin, ...(selfId ? { NOT: { id: selfId } } : {}) },
        select: { nombre: true },
      }),
      db.presentacion.findFirst({ where: { codigoBarras: gtin }, select: { id: true } }),
    ]);
    if (product) {
      throw new ConflictException(
        `Ese código de barras ya lo usa el producto «${product.nombre}».`,
      );
    }
    if (presentation)
      throw new ConflictException('Ese código de barras ya lo usa una presentación.');
    return gtin;
  }

  private async validateHierarchy(
    db: ReturnType<CompanyScopedPrismaService['forCompany']>,
    ids: { familiaId: string; subfamiliaId: string; tipoId: string; subtipoId: string },
  ) {
    const subtype = await db.subtipo.findUnique({
      where: { id: ids.subtipoId },
      include: { Tipo: { include: { Subfamilia: true } } },
    });
    if (!subtype) {
      throw new NotFoundException('Subtipo no encontrado');
    }
    if (subtype.tipoId !== ids.tipoId) {
      throw new NotFoundException('El Subtipo indicado no pertenece al Tipo indicado');
    }
    if (subtype.Tipo.subfamiliaId !== ids.subfamiliaId) {
      throw new NotFoundException('El Tipo indicado no pertenece a la Subfamilia indicada');
    }
    if (subtype.Tipo.Subfamilia.familiaId !== ids.familiaId) {
      throw new NotFoundException('La Subfamilia indicada no pertenece a la Familia indicada');
    }
  }
}

/** The store description as typed, without surrounding blanks; empty means none. */
function descriptionOf(value: string | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}
