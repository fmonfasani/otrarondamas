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
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { AdjustDto, ListSettlementsDto, PaymentDto, PriceDto } from './settlements.dto';
import { SettlementsService } from './settlements.service';

/**
 * SSD-STL-001 §24 — the business side (panel, staff session). The business comes from the user's
 * active Membership, never from the request.
 *   GET  /red/liquidaciones?anio&mes&estado · /:id                        SETTLEMENTS_VIEW
 *   POST /red/liquidaciones/:id/{ajustes,pagos}                           SETTLEMENTS_MANAGE
 *   POST /red/liquidaciones/:id/lineas/:lineId/{anular,monto}             SETTLEMENTS_MANAGE
 */
@ApiTags('red-liquidaciones-panel')
@ApiBearerAuth()
@Controller('red/liquidaciones')
export class SettlementsController {
  constructor(
    private readonly settlements: SettlementsService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async businessOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('SETTLEMENTS_VIEW')
  @Get()
  async list(@CurrentUser() user: AuthenticatedUser, @Query() dto: ListSettlementsDto) {
    return this.settlements.list(await this.businessOf(user), dto);
  }

  @CanonicalPermission('SETTLEMENTS_VIEW')
  @Get(':id')
  async detail(@CurrentUser() user: AuthenticatedUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.settlements.detail(await this.businessOf(user), id);
  }

  @CanonicalPermission('SETTLEMENTS_MANAGE')
  @Post(':id/ajustes')
  async adjust(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AdjustDto,
  ) {
    return this.settlements.adjust(await this.businessOf(user), user.id, id, dto);
  }

  @CanonicalPermission('SETTLEMENTS_MANAGE')
  @Post(':id/lineas/:lineId/anular')
  @HttpCode(HttpStatus.OK)
  async annul(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
  ) {
    return this.settlements.annul(await this.businessOf(user), user.id, id, lineId);
  }

  @CanonicalPermission('SETTLEMENTS_MANAGE')
  @Post(':id/lineas/:lineId/monto')
  @HttpCode(HttpStatus.OK)
  async price(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('lineId', ParseUUIDPipe) lineId: string,
    @Body() dto: PriceDto,
  ) {
    return this.settlements.price(await this.businessOf(user), user.id, id, lineId, dto.monto);
  }

  @CanonicalPermission('SETTLEMENTS_MANAGE')
  @Post(':id/pagos')
  async pay(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PaymentDto,
  ) {
    return this.settlements.pay(await this.businessOf(user), user.id, id, dto);
  }
}
