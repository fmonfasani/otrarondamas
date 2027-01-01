import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { hasCanonicalRole } from '../authorization/canonical-permissions';
import { BusinessContextService } from '../business-context/business-context.service';
import { CreateExpenseDto, VoidExpenseDto } from './dto/money.dto';
import { MoneyService } from './money.service';

/**
 * Ingresos y gastos (OR-B4-083): what came in and went out, and the expenses written by hand. It is
 * the Owner's alone (D-FIN-16 C: no new permission), so besides REPORTS_VIEW the role itself is
 * checked: an Admin reads Reportes and not this.
 */
@ApiTags('reportes')
@ApiBearerAuth()
@Controller('reportes/ingresos-y-gastos')
export class MoneyController {
  constructor(
    private readonly money: MoneyService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async companyIdOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    if (!hasCanonicalRole(context.role, ['OWNER'])) {
      throw new ForbiddenException('Los ingresos y gastos son solo para el Owner del negocio');
    }
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('REPORTS_VIEW')
  @Get()
  @ApiOperation({ summary: 'Money in and out in a period (OR-B4-083)' })
  async flow(
    @CurrentUser() user: AuthenticatedUser,
    @Query('desde') desde: string,
    @Query('hasta') hasta: string,
  ) {
    return this.money.flow(await this.companyIdOf(user), String(desde ?? ''), String(hasta ?? ''));
  }

  @CanonicalPermission('REPORTS_VIEW')
  @Post('gastos')
  async addExpense(@Body() dto: CreateExpenseDto, @CurrentUser() user: AuthenticatedUser) {
    return this.money.addExpense(await this.companyIdOf(user), dto, user.id);
  }

  @CanonicalPermission('REPORTS_VIEW')
  @Post('gastos/:id/anular')
  @HttpCode(200)
  async voidExpense(
    @Param('id') id: string,
    @Body() dto: VoidExpenseDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.money.voidExpense(await this.companyIdOf(user), id, dto.motivo.trim(), user.id);
  }
}
