import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CompanyScopedPrismaService } from '../prisma/company-scoped-prisma.service';
import { BusinessContextService } from '../business-context/business-context.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import { InventoryService } from './inventory.service';
import { RegisterAdjustmentDto } from './dto/register-adjustment.dto';
import { OpeningStockDto } from './dto/opening-stock.dto';
import { StockCountDto } from './dto/stock-count.dto';
import { UpdateInventorySettingsDto } from './dto/update-inventory-settings.dto';
import { StockEntriesService } from './stock-entries.service';
import { StockExportService } from './stock-export.service';
import { ProductSearchService } from '../catalog/product-search.service';
import { stockLevel } from '../catalog/product-search';
import { variantOf } from '../catalog/product-variant';
import { canSeeCost, hideCost } from '../catalog/cost-visibility';
import { XLSX_TYPE } from '../catalog/import/xlsx';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';

/**
 * Phase 1 of the inventory roadmap (RF-11 / INV-CONS-*): read-only
 * queries. Phase 2 (INV-AJ-*): manual adjustments. Phase 3 (batch intake)
 * redefined — receiving a purchase (apps/api/src/purchases) already covers
 * that case, no separate endpoint was added here. Phase 4 (INV-AL-*):
 * low stock and expiry alerts. OR-B4-046 D8: the opening stock and the physical count, stock that
 * does not come from a purchase (stock-entries.service.ts).
 */
@ApiTags('inventario')
@ApiBearerAuth()
@Controller('inventario')
@UseGuards(ApprovedDossierGuard) // RF-17: real business operation, see cash-register.controller.ts
export class InventoryController {
  constructor(
    private readonly inventoryService: InventoryService,
    private readonly prismaFactory: CompanyScopedPrismaService,
    private readonly businessContext: BusinessContextService,
    private readonly stockEntries: StockEntriesService,
    private readonly productSearch: ProductSearchService,
    private readonly stockExport: StockExportService,
  ) {}

  private async resolveCompanyIdFromContext(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  // INV-CONS-01 / INV-CONS-04: consolidated stock per product, with the same
  // search/pagination contract as GET /catalogo/productos (see
  // catalog.controller.ts) so as not to introduce a second filtering
  // criterion in the same frontend.
  @CanonicalPermission('INVENTORY_VIEW')
  @Get('stock')
  async stock(
    @CurrentUser() user: AuthenticatedUser,
    @Query('search') search?: string,
    @Query('soloConStockBajo') onlyLowStock?: string,
  ) {
    return this.inventoryService.consolidatedStock(
      await this.resolveCompanyIdFromContext(user),
      search,
      onlyLowStock === 'true',
    );
  }

  /**
   * SSD-SRC-001 stage 2: the Stock screen, with the same search as Productos plus the expiry and
   * the last inventory of each product. The whole query string is read by productSearchParams.
   */
  @CanonicalPermission('INVENTORY_VIEW')
  @Get('stock/buscar')
  async searchStock(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: Record<string, unknown>,
  ) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    const companyId = await this.businessContext.resolveCompanyId(context.businessId);
    const { rows, filas, resultados, noticeDays } = await this.productSearch.view(
      companyId,
      context,
      query,
      'stock',
    );
    return {
      ...resultados,
      diasAnticipacion: noticeDays,
      porModelo: rows.some((p) => p.activo && variantOf(p.atributos)),
      filas: filas.map((p) => ({
        productoId: p.id,
        nombre: p.nombre,
        codigoInterno: p.codigoInterno,
        marca: p.marca,
        unidadBase: p.unidadBase,
        stockTotal: p.stock,
        reservado: p.reservado,
        disponible: p.disponible,
        stockMinimo: p.stockMinimo,
        nivel: stockLevel(p),
        vencimiento: p.vencimientos?.length
          ? new Date(Math.min(...p.vencimientos)).toISOString()
          : null,
      })),
    };
  }

  /** SSD-PINV-001 INV-V07: what the spreadsheet will have with these filters, its first rows. */
  @CanonicalPermission('INVENTORY_VIEW')
  @Get('stock/exportar/vista-previa')
  async previewExport(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: Record<string, unknown>,
  ) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    const companyId = await this.businessContext.resolveCompanyId(context.businessId);
    return this.stockExport.preview(companyId, context, query);
  }

  /** SSD-PINV-001 INV-V07: the stock in a spreadsheet, with the filters of GET stock/buscar. */
  @CanonicalPermission('INVENTORY_VIEW')
  @Get('stock/exportar')
  async exportStock(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: Record<string, unknown>,
    @Res() res: Response,
  ) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    const companyId = await this.businessContext.resolveCompanyId(context.businessId);
    const { buffer, nombre } = await this.stockExport.file(companyId, context, user.id, query);
    res.setHeader('Content-Type', XLSX_TYPE);
    res.setHeader('Content-Disposition', `attachment; filename="${nombre}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(buffer);
  }

  // INV-CONS-02: batch detail of a product — where the total shown by
  // GET /inventario/stock comes from.
  @CanonicalPermission('INVENTORY_VIEW')
  @Get('productos/:id/lotes')
  async batchesForProduct(@Param('id') productId: string, @CurrentUser() user: AuthenticatedUser) {
    const db = this.prismaFactory.forCompany(await this.resolveCompanyIdFromContext(user));
    const product = await db.producto.findUnique({ where: { id: productId } });
    if (!product) {
      throw new NotFoundException('Producto no encontrado');
    }
    return db.lote.findMany({
      where: { productoId: productId },
      // Lots with a date first, expiring first; lots without one in arrival order.
      orderBy: [{ vencimiento: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
    });
  }

  // INV-CONS-03: MovimientoStock history of a product — they are already
  // generated from SalesService.deductStock() on every sale, this endpoint
  // only exposes them, it does not create any new one.
  @CanonicalPermission('INVENTORY_VIEW')
  @Get('productos/:id/movimientos')
  async movementsForProduct(
    @Param('id') productId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    const db = this.prismaFactory.forCompany(
      await this.businessContext.resolveCompanyId(context.businessId),
    );
    const product = await db.producto.findUnique({ where: { id: productId } });
    if (!product) {
      throw new NotFoundException('Producto no encontrado');
    }
    const movements = await db.movimientoStock.findMany({
      where: { productoId: productId },
      orderBy: { createdAt: 'desc' },
      take: 100, // evita traer un historial ilimitado en un solo request
    });
    // SSD-SRC-001 D-SRC-05 A: the cost of each movement, only for who sees the purchases.
    const costs = canSeeCost(context);
    return movements.map((m) => hideCost(m, costs));
  }

  // INV-AJ-01/02/03/04: manual adjustment on a specific batch. Protected
  // with the inventario.ajustes permission, which already existed in the seed
  // before this phase (see docs/scaffolding-notas.md section 16).
  @CanonicalPermission('INVENTORY_ADJUST')
  @Post('ajustes')
  @HttpCode(HttpStatus.CREATED)
  async registerAdjustment(
    @Body() dto: RegisterAdjustmentDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.inventoryService.registerAdjustment(
      await this.resolveCompanyIdFromContext(user),
      dto,
      user.id,
    );
  }

  // OR-B4-046 D8: the opening stock. The sheet lists the active products that can still take one
  // (no sale, purchase, adjustment or count yet), with their cost.
  @CanonicalPermission('INVENTORY_ADJUST')
  @Get('carga-inicial')
  async openingSheet(@CurrentUser() user: AuthenticatedUser, @Query('search') search?: string) {
    return this.stockEntries.openingSheet(await this.resolveCompanyIdFromContext(user), search);
  }

  @CanonicalPermission('INVENTORY_ADJUST')
  @Post('carga-inicial')
  @HttpCode(HttpStatus.CREATED)
  async openingStock(@Body() dto: OpeningStockDto, @CurrentUser() user: AuthenticatedUser) {
    return this.stockEntries.openingStock(
      await this.resolveCompanyIdFromContext(user),
      dto,
      user.id,
    );
  }

  // OR-B4-046 D8: the physical count. The sheet shows the stock to count against (lot by lot for
  // products that control expiry); the count sets the stock to what was counted.
  @CanonicalPermission('INVENTORY_ADJUST')
  @Get('conteo')
  async countSheet(
    @CurrentUser() user: AuthenticatedUser,
    @Query('search') search?: string,
    @Query('familiaId') familyId?: string,
  ) {
    return this.stockEntries.countSheet(
      await this.resolveCompanyIdFromContext(user),
      search,
      familyId,
    );
  }

  /** Plan v2 stage H: today's suggested count, 5 products with why each one. */
  @CanonicalPermission('INVENTORY_ADJUST')
  @Get('conteo/sugerido')
  async dailyCount(@CurrentUser() user: AuthenticatedUser) {
    return this.stockEntries.dailyCount(await this.resolveCompanyIdFromContext(user));
  }

  @CanonicalPermission('INVENTORY_ADJUST')
  @Post('conteos')
  @HttpCode(HttpStatus.CREATED)
  async count(@Body() dto: StockCountDto, @CurrentUser() user: AuthenticatedUser) {
    return this.stockEntries.count(await this.resolveCompanyIdFromContext(user), dto, user.id);
  }

  // INV-AL-01/02/03: low-stock products and batches about to expire, in a
  // single endpoint (both feed the same alerts badge in the frontend).
  // Read-only, no additional permission — same criterion as
  // GET /inventario/stock.
  @CanonicalPermission('INVENTORY_VIEW')
  @Get('alertas')
  async alerts(@CurrentUser() user: AuthenticatedUser) {
    return this.inventoryService.alerts(await this.resolveCompanyIdFromContext(user));
  }

  // SSD-INV-001 D-INV-06 A: the business's inventory settings (how many days ahead the expiry
  // alert looks). Reading follows the alerts; changing it asks the same as adjusting stock.
  @CanonicalPermission('INVENTORY_VIEW')
  @Get('configuracion')
  async getSettings(@CurrentUser() user: AuthenticatedUser) {
    return this.inventoryService.settingsOf(await this.resolveCompanyIdFromContext(user));
  }

  @CanonicalPermission('INVENTORY_ADJUST')
  @Put('configuracion')
  async updateSettings(
    @Body() dto: UpdateInventorySettingsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.inventoryService.updateSettings(
      await this.resolveCompanyIdFromContext(user),
      user.id,
      dto,
    );
  }
}
