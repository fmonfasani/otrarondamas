import {
  Body,
  ForbiddenException,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { BusinessContextService } from '../business-context/business-context.service';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { SalesService } from './sales.service';
import { CreateSaleDto } from './dto/create-sale.dto';
import { AnnulSaleDto } from './dto/annul-sale.dto';
import { QuoteSaleDto } from './dto/quote-sale.dto';
import { ListSalesDto } from './dto/list-sales.dto';
import { UpdateSalesSettingsDto } from './dto/update-sales-settings.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { hasCanonicalPermission } from '../authorization/canonical-permissions';

/**
 * RF-05: in-person sales. No DELETE — INV-02 forbids physically deleting
 * a confirmed sale; cancellations/returns are separate linked operations
 * (RF-05, RF-12), not implemented yet.
 */
@ApiTags('ventas')
@ApiBearerAuth()
@Controller('ventas')
@UseGuards(ApprovedDossierGuard) // RF-17: real business operation, see cash-register.controller.ts
export class SalesController {
  constructor(
    private readonly salesService: SalesService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async resolveCompanyIdFromContext(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  // Inc-1: product search for the New sale screen (RF-VTA-02). Route before
  // ':id' so that Express does not interpret 'productos' as an ID.
  @CanonicalPermission('CATALOG_VIEW')
  @Get('productos')
  async searchProducts(@Query('search') search: string, @CurrentUser() user: AuthenticatedUser) {
    return this.salesService.searchProducts(
      await this.resolveCompanyIdFromContext(user),
      search ?? '',
    );
  }

  // Inc-2 (RF-VTA-09, RF-VTA-10): preliminary quote without creating the
  // sale. The frontend calls it 300 ms after the last change in the cart to
  // show the exact total computed with Prisma.Decimal on the server.
  @RequirePermission('ventas.crear')
  @CanonicalPermission('SALES_CREATE')
  @Post('cotizacion')
  @HttpCode(HttpStatus.OK)
  async quote(@Body() dto: QuoteSaleDto, @CurrentUser() user: AuthenticatedUser) {
    return this.salesService.quote(dto, await this.resolveCompanyIdFromContext(user));
  }

  @RequirePermission('ventas.crear')
  @CanonicalPermission('SALES_CREATE')
  @Post()
  async create(@Body() dto: CreateSaleDto, @CurrentUser() user: AuthenticatedUser) {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    // D-SAL-04: charging with the sale also needs the permission of POST /ventas/:id/pagos.
    if (dto.pagos?.length && !hasCanonicalPermission(context.role, 'PAYMENTS_REGISTER')) {
      throw new ForbiddenException('PERMISO_COBRO_REQUERIDO');
    }
    const companyId = await this.businessContext.resolveCompanyId(context.businessId);
    // D-SAL-06: whoever holds SALES_ADJUST may discount over the cap without anyone else.
    return this.salesService.create(
      dto,
      companyId,
      user.id,
      hasCanonicalPermission(context.role, 'SALES_ADJUST'),
    );
  }

  // D-SAL-06: the business's sales settings (the manual-discount cap). Routes before ':id'.
  @RequirePermission('ventas.ver')
  @CanonicalPermission('SALES_VIEW')
  @Get('configuracion')
  async getSettings(@CurrentUser() user: AuthenticatedUser) {
    return this.salesService.getSettings(await this.resolveCompanyIdFromContext(user));
  }

  @CanonicalPermission('SALES_ADJUST')
  @Put('configuracion')
  async updateSettings(
    @Body() dto: UpdateSalesSettingsDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.salesService.updateSettings(
      await this.resolveCompanyIdFromContext(user),
      user.id,
      dto,
    );
  }

  // D-SAL-02: void a counter sale the same day, with a reason.
  @RequirePermission('ventas.anular')
  @CanonicalPermission('SALES_CANCEL')
  @Post(':id/anular')
  @HttpCode(HttpStatus.OK)
  async annul(
    @Param('id') id: string,
    @Body() dto: AnnulSaleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.salesService.annul(
      id,
      dto.motivo.trim(),
      await this.resolveCompanyIdFromContext(user),
      user.id,
    );
  }

  @RequirePermission('ventas.ver')
  @CanonicalPermission('SALES_VIEW')
  @Get()
  async findAll(@Query() dto: ListSalesDto, @CurrentUser() user: AuthenticatedUser) {
    return this.salesService.findAll(await this.resolveCompanyIdFromContext(user), dto);
  }

  @RequirePermission('ventas.ver')
  @CanonicalPermission('SALES_VIEW')
  @Get(':id')
  async findOne(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.salesService.findOne(id, await this.resolveCompanyIdFromContext(user));
  }

  @RequirePermission('ventas.ver')
  @CanonicalPermission('SALES_VIEW')
  @Get(':id/comprobante')
  async getReceipt(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.salesService.getReceipt(id, await this.resolveCompanyIdFromContext(user));
  }
}
