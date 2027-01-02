import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { AttributionCodesService } from './attribution-codes.service';
import { AttributionQueryService } from './attribution-query.service';
import {
  AttributedSalesDto,
  AttributionPeriodDto,
  CheckCodeDto,
  ProposeCodeDto,
} from './attribution.dto';

enum BusinessMove {
  pausar = 'pausar',
  activar = 'activar',
  baja = 'baja',
}

/**
 * SSD-ATR-001 §24.3 — the business side (panel, staff session). The business comes from the user's
 * active Membership, never from the request.
 *   GET  /red/atribucion/codigos · /codigos/:id/historial          ATTRIBUTION_VIEW
 *   GET  /red/atribucion/resumen?desde&hasta                       ATTRIBUTION_VIEW
 *   GET  /red/atribucion/alertas  (§28.D, last 30 days)            ATTRIBUTION_VIEW
 *   GET  /red/atribucion/ventas?codigo&desde&hasta&page            ATTRIBUTION_VIEW
 *   GET  /red/atribucion/consulta?codigo  (counter, D-ADS-01 A)    SALES_CREATE
 *   POST /red/atribucion/codigos · /codigos/:id/{pausar,activar,baja}   ATTRIBUTION_MANAGE
 */
@ApiTags('red-atribucion-panel')
@ApiBearerAuth()
@Controller('red/atribucion')
export class AttributionController {
  constructor(
    private readonly codes: AttributionCodesService,
    private readonly query: AttributionQueryService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async businessOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('ATTRIBUTION_VIEW')
  @Get('codigos')
  async list(@CurrentUser() user: AuthenticatedUser) {
    return this.query.codes(await this.businessOf(user));
  }

  @CanonicalPermission('ATTRIBUTION_MANAGE')
  @Post('codigos')
  async propose(@CurrentUser() user: AuthenticatedUser, @Body() dto: ProposeCodeDto) {
    return this.codes.propose(await this.businessOf(user), user.id, dto);
  }

  @CanonicalPermission('ATTRIBUTION_VIEW')
  @Get('codigos/:id/historial')
  async history(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.query.history(await this.businessOf(user), id);
  }

  @CanonicalPermission('ATTRIBUTION_MANAGE')
  @Post('codigos/:id/:accion')
  @HttpCode(HttpStatus.OK)
  async move(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('accion', new ParseEnumPipe(BusinessMove, { errorHttpStatusCode: HttpStatus.NOT_FOUND }))
    accion: BusinessMove,
  ) {
    return this.codes.move(await this.businessOf(user), user.id, id, accion);
  }

  @CanonicalPermission('SALES_CREATE')
  @Get('consulta')
  async check(@CurrentUser() user: AuthenticatedUser, @Query() dto: CheckCodeDto) {
    return this.query.check(await this.businessOf(user), dto.codigo);
  }

  @CanonicalPermission('ATTRIBUTION_VIEW')
  @Get('resumen')
  async summary(@CurrentUser() user: AuthenticatedUser, @Query() dto: AttributionPeriodDto) {
    return this.query.summary(await this.businessOf(user), dto);
  }

  @CanonicalPermission('ATTRIBUTION_VIEW')
  @Get('alertas')
  async alerts(@CurrentUser() user: AuthenticatedUser) {
    return this.query.alerts(await this.businessOf(user));
  }

  @CanonicalPermission('ATTRIBUTION_VIEW')
  @Get('ventas')
  async sales(@CurrentUser() user: AuthenticatedUser, @Query() dto: AttributedSalesDto) {
    return this.query.sales(await this.businessOf(user), dto);
  }
}
