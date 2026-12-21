import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RequirePermission } from '../auth/decorators/require-permission.decorator';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import {
  AddIdentifierDto,
  CreatePrintJobDto,
  PrintResultDto,
  ResolveCodeDto,
} from './dto/identification.dto';
import { LabelPrintService } from './label-print.service';
import { ProductIdentificationService } from './product-identification.service';

const page = (value?: string) => (value && /^\d+$/.test(value) ? Number(value) : 1);

/**
 * SSD-INV-QR-001 §10.2 — identification and labels, inside the catalog. Reading follows
 * CATALOG_VIEW; generating a QR, attaching a code and printing labels change the catalog
 * (CATALOG_MANAGE), like any other product data. The business comes from the actor's membership.
 */
@ApiTags('catalogo')
@ApiBearerAuth()
@Controller('catalogo')
@UseGuards(ApprovedDossierGuard)
export class ProductIdentificationController {
  constructor(
    private readonly businessContext: BusinessContextService,
    private readonly identification: ProductIdentificationService,
    private readonly labels: LabelPrintService,
  ) {}

  private async companyOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('CATALOG_VIEW')
  @Get('identificacion')
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('search') search?: string,
    @Query('filtro') filtro?: string,
    @Query('familiaId') familiaId?: string,
    @Query('pagina') pagina?: string,
  ) {
    return this.identification.list(await this.companyOf(user), {
      search,
      filtro,
      familiaId,
      pagina: page(pagina),
    });
  }

  @CanonicalPermission('CATALOG_VIEW')
  @Get('identificacion/:productoId')
  async detail(
    @Param('productoId', ParseUUIDPipe) productoId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.identification.detail(await this.companyOf(user), productoId);
  }

  @RequirePermission('productos.gestionar')
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('productos/:productoId/qr')
  @HttpCode(HttpStatus.OK)
  async generateQr(
    @Param('productoId', ParseUUIDPipe) productoId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.identification.generateQr(await this.companyOf(user), productoId, user.id);
  }

  @RequirePermission('productos.gestionar')
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('productos/:productoId/identificadores')
  @HttpCode(HttpStatus.CREATED)
  async addIdentifier(
    @Param('productoId', ParseUUIDPipe) productoId: string,
    @Body() dto: AddIdentifierDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.identification.addIdentifier(await this.companyOf(user), productoId, dto, user.id);
  }

  @RequirePermission('productos.gestionar')
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('productos/:productoId/identificadores/:identificadorId/desactivar')
  @HttpCode(HttpStatus.OK)
  async deactivate(
    @Param('productoId', ParseUUIDPipe) productoId: string,
    @Param('identificadorId', ParseUUIDPipe) identificadorId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.identification.deactivateIdentifier(
      await this.companyOf(user),
      productoId,
      identificadorId,
      user.id,
    );
  }

  @CanonicalPermission('CATALOG_VIEW')
  @Post('identificadores/resolver')
  @HttpCode(HttpStatus.OK)
  async resolve(@Body() dto: ResolveCodeDto, @CurrentUser() user: AuthenticatedUser) {
    return this.identification.resolve(await this.companyOf(user), dto.codigo);
  }

  @RequirePermission('productos.gestionar')
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('etiquetas/impresiones')
  @HttpCode(HttpStatus.CREATED)
  async createPrintJob(@Body() dto: CreatePrintJobDto, @CurrentUser() user: AuthenticatedUser) {
    return this.labels.create(await this.companyOf(user), user.id, dto);
  }

  @CanonicalPermission('CATALOG_VIEW')
  @Get('etiquetas/impresiones')
  async printJobs(
    @CurrentUser() user: AuthenticatedUser,
    @Query('estado') estado?: string,
    @Query('pagina') pagina?: string,
  ) {
    return this.labels.list(await this.companyOf(user), { estado, pagina: page(pagina) });
  }

  @CanonicalPermission('CATALOG_VIEW')
  @Get('etiquetas/impresiones/:trabajoId')
  async printJob(
    @Param('trabajoId', ParseUUIDPipe) trabajoId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labels.get(await this.companyOf(user), trabajoId);
  }

  @RequirePermission('productos.gestionar')
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('etiquetas/impresiones/:trabajoId/resultado')
  @HttpCode(HttpStatus.OK)
  async printResult(
    @Param('trabajoId', ParseUUIDPipe) trabajoId: string,
    @Body() dto: PrintResultDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labels.report(await this.companyOf(user), trabajoId, dto);
  }

  @RequirePermission('productos.gestionar')
  @CanonicalPermission('CATALOG_MANAGE')
  @Post('etiquetas/impresiones/:trabajoId/reintentar')
  @HttpCode(HttpStatus.OK)
  async retry(
    @Param('trabajoId', ParseUUIDPipe) trabajoId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.labels.retry(await this.companyOf(user), trabajoId);
  }
}
