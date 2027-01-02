import { parse } from 'node:querystring';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import type { RoleHolder } from '../authorization/canonical-permissions';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Prisma } from '@prisma/client';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { BusinessContextService } from '../business-context/business-context.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { productAuditEntry, recordAuditMany } from '../auditoria/product-audit';
import type { AuditEntry } from '../auditoria/audit-catalog';
import { ApplyBulkPriceDto, BULK_PRICE_MAX, BulkPriceDto } from './dto/bulk-price.dto';
import { ProductSearchService } from './product-search.service';
import { markupOf } from './product-search';
import { describeRule, priceUnder, type PriceRule } from './bulk-pricing';

type Candidate = {
  id: string;
  nombre: string;
  codigoInterno: string;
  marca: string | null;
  costo: Prisma.Decimal;
  precioMinorista: Prisma.Decimal;
};

/**
 * OR-B4-046 §4.3, stage C2 — bulk price update, under PRICING_CHANGE (Owner and Admin). First a
 * preview (nothing changes), then the person applies it to the products they saw: if a price
 * changed in between, nothing is applied. Each product that changes is a price change in the
 * audit trail, with the rule as the reason, and its pending suggestion (stage C1) is answered.
 */
@ApiTags('catalogo')
@ApiBearerAuth()
@Controller('catalogo/precios')
@UseGuards(ApprovedDossierGuard)
export class CatalogPricesController {
  constructor(
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly businessContext: BusinessContextService,
    private readonly productSearch: ProductSearchService,
  ) {}

  private async actorOf(user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    const companyId = await this.businessContext.resolveCompanyId(context.businessId);
    return { companyId, holder: context };
  }

  private ruleOf(dto: BulkPriceDto): PriceRule {
    if (dto.modo === 'margen' && dto.valor < 0) {
      throw new BadRequestException('La ganancia sobre el costo no puede ser negativa.');
    }
    return { modo: dto.modo, valor: dto.valor, redondeo: dto.redondeo };
  }

  /** The active products asked: the ones the search finds, or the category, brand and supplier. */
  private async whereOf(
    dto: BulkPriceDto,
    { companyId, holder }: { companyId: string; holder: RoleHolder },
  ): Promise<Prisma.ProductoWhereInput> {
    if (dto.filtros !== undefined) {
      const query = parse(dto.filtros);
      const { ids } = await this.productSearch.view(companyId, holder, query, 'precios');
      if (ids.length > BULK_PRICE_MAX) throw this.tooMany();
      return { activo: true, id: { in: ids } };
    }
    const marca = dto.marca?.trim();
    return {
      activo: true,
      ...(dto.familiaId ? { familiaId: dto.familiaId } : {}),
      ...(marca ? { marca: { equals: marca, mode: 'insensitive' } } : {}),
      // A supplier's products: the ones linked to it, or ever bought from it.
      ...(dto.proveedorId
        ? {
            OR: [
              { ProductoProveedor: { some: { proveedorId: dto.proveedorId } } },
              { CompraItem: { some: { Compra: { proveedorId: dto.proveedorId } } } },
            ],
          }
        : {}),
    };
  }

  private tooMany() {
    return new BadRequestException(
      `Son más de ${BULK_PRICE_MAX} productos: elegí una categoría, una marca o un proveedor.`,
    );
  }

  private static readonly SELECT = {
    id: true,
    nombre: true,
    codigoInterno: true,
    marca: true,
    costo: true,
    precioMinorista: true,
  } as const;

  /** SSD-SRC-001 stage 2: the products of the Precios screen, with their cost and what they earn. */
  @CanonicalPermission('PRICING_CHANGE')
  @Get('productos')
  async products(@CurrentUser() user: AuthenticatedUser, @Query() query: Record<string, unknown>) {
    const { companyId, holder } = await this.actorOf(user);
    const { filas, resultados } = await this.productSearch.view(
      companyId,
      holder,
      query,
      'precios',
    );
    return {
      ...resultados,
      filas: filas.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        codigoInterno: p.codigoInterno,
        marca: p.marca,
        costo: p.costo ?? 0,
        precio: p.precio,
        ganancia: markupOf(p),
        precioARevisar: p.precioARevisar,
      })),
    };
  }

  @CanonicalPermission('PRICING_CHANGE')
  @Post('vista-previa')
  @HttpCode(200)
  async preview(@Body() dto: BulkPriceDto, @CurrentUser() user: AuthenticatedUser) {
    const rule = this.ruleOf(dto);
    const actor = await this.actorOf(user);
    const db = this.prismaFactory.forCompany(actor.companyId);
    const products: Candidate[] = await db.producto.findMany({
      where: await this.whereOf(dto, actor),
      select: CatalogPricesController.SELECT,
      orderBy: { nombre: 'asc' },
      take: BULK_PRICE_MAX + 1,
    });
    if (products.length > BULK_PRICE_MAX) {
      throw this.tooMany();
    }
    const rows = products.map((p) => {
      const next = priceUnder(p, rule);
      return {
        productoId: p.id,
        nombre: p.nombre,
        codigoInterno: p.codigoInterno,
        marca: p.marca,
        costo: p.costo.toNumber(),
        precioActual: p.precioMinorista.toNumber(),
        precioNuevo: next?.toNumber() ?? null,
        cambia: next !== null && !next.equals(p.precioMinorista),
      };
    });
    return {
      regla: describeRule(rule),
      productos: rows,
      cambian: rows.filter((r) => r.cambia).length,
    };
  }

  @CanonicalPermission('PRICING_CHANGE')
  @Post('actualizacion')
  @HttpCode(200)
  async apply(@Body() dto: ApplyBulkPriceDto, @CurrentUser() user: AuthenticatedUser) {
    const rule = this.ruleOf(dto);
    const actor = await this.actorOf(user);
    const { companyId } = actor;
    const where = await this.whereOf(dto, actor);
    const db = this.prismaFactory.forCompany(companyId);
    const seen = new Map(dto.items.map((item) => [item.productoId, item.precioActual]));
    try {
      return await db.$transaction(
        async (tx) => {
          const products = await tx.producto.findMany({
            where: { AND: [where, { id: { in: [...seen.keys()] } }] },
          });
          // A product that left the selection, or whose price moved since the preview.
          const moved = [...seen.entries()].filter(([id, price]) => {
            const current = products.find((p) => p.id === id);
            return !current || !current.precioMinorista.equals(price);
          });
          if (moved.length > 0) {
            throw new ConflictException(
              'Algunos precios cambiaron mientras revisabas. Volvé a ver los cambios antes de aplicarlos.',
            );
          }
          const reason = `Actualización masiva: ${describeRule(rule)}`;
          const audit: AuditEntry[] = [];
          for (const product of products) {
            const next = priceUnder(product, rule);
            if (next === null || next.equals(product.precioMinorista)) continue;
            const updated = await tx.producto.update({
              where: { id: product.id },
              data: { precioMinorista: next, precioSugerido: null },
            });
            const entry = productAuditEntry(product, updated);
            if (entry) audit.push({ ...entry, motivo: reason });
          }
          if (audit.length > 0) await recordAuditMany(tx, companyId, user.id, audit);
          return { actualizados: audit.length, regla: describeRule(rule) };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
        throw new ConflictException(
          'Otra persona cambió precios al mismo tiempo. Volvé a ver los cambios antes de aplicarlos.',
        );
      }
      throw error;
    }
  }
}
