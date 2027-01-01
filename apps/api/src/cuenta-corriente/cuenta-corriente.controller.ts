import { Body, Controller, Get, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/auth.types';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { BusinessContextService } from '../business-context/business-context.service';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { CuentaCorrienteService } from './cuenta-corriente.service';
import {
  CollectDebtDto,
  CreatePlanDto,
  CreatePriorDebtDto,
  CreditSettingsDto,
  SetCreditDto,
  VoidPriorDebtDto,
} from './dto/cuenta-corriente.dto';

/**
 * OR-B4-081: who owes, collecting it and the debts from before Wapsell. The detail of one customer
 * is GET /clientes/:id/deuda. The seller sees and collects; only Owner and Admin write a prior debt
 * or void it (RECEIVABLES_MANAGE), because it makes a debt without a sale behind it.
 */
@ApiTags('cuenta-corriente')
@ApiBearerAuth()
@Controller('cuenta-corriente')
@UseGuards(ApprovedDossierGuard)
export class CuentaCorrienteController {
  constructor(
    private readonly accounts: CuentaCorrienteService,
    private readonly businessContext: BusinessContextService,
  ) {}

  private async companyIdOf(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  @CanonicalPermission('RECEIVABLES_VIEW')
  @Get()
  async debtors(@CurrentUser() user: AuthenticatedUser) {
    return this.accounts.debtors(await this.companyIdOf(user));
  }

  // OR-B4-082. Declared before ':clienteId'.
  @CanonicalPermission('RECEIVABLES_VIEW')
  @Get('configuracion')
  async settings(@CurrentUser() user: AuthenticatedUser) {
    return this.accounts.settings(await this.companyIdOf(user));
  }

  @CanonicalPermission('RECEIVABLES_MANAGE')
  @Put('configuracion')
  async updateSettings(@Body() dto: CreditSettingsDto, @CurrentUser() user: AuthenticatedUser) {
    return this.accounts.updateSettings(await this.companyIdOf(user), dto, user.id);
  }

  @CanonicalPermission('RECEIVABLES_VIEW')
  @Get(':clienteId')
  async account(@Param('clienteId') customerId: string, @CurrentUser() user: AuthenticatedUser) {
    return this.accounts.account(await this.companyIdOf(user), customerId);
  }

  @CanonicalPermission('RECEIVABLES_MANAGE')
  @Put(':clienteId/credito')
  async setCredit(
    @Param('clienteId') customerId: string,
    @Body() dto: SetCreditDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.accounts.setCredit(await this.companyIdOf(user), customerId, dto, user.id);
  }

  @CanonicalPermission('RECEIVABLES_MANAGE')
  @Post(':clienteId/acuerdos')
  async addPlan(
    @Param('clienteId') customerId: string,
    @Body() dto: CreatePlanDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.accounts.addPlan(await this.companyIdOf(user), customerId, dto, user.id);
  }

  @CanonicalPermission('RECEIVABLES_MANAGE')
  @Post(':clienteId/acuerdos/:acuerdoId/anular')
  @HttpCode(200)
  async voidPlan(
    @Param('clienteId') customerId: string,
    @Param('acuerdoId') planId: string,
    @Body() dto: VoidPriorDebtDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.accounts.voidPlan(await this.companyIdOf(user), customerId, planId, dto, user.id);
  }

  @CanonicalPermission('PAYMENTS_REGISTER')
  @Post(':clienteId/cobros')
  async collect(
    @Param('clienteId') customerId: string,
    @Body() dto: CollectDebtDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.accounts.collect(await this.companyIdOf(user), customerId, dto, user.id);
  }

  @CanonicalPermission('RECEIVABLES_MANAGE')
  @Post(':clienteId/deudas')
  async addPriorDebt(
    @Param('clienteId') customerId: string,
    @Body() dto: CreatePriorDebtDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.accounts.addPriorDebt(await this.companyIdOf(user), customerId, dto, user.id);
  }

  @CanonicalPermission('RECEIVABLES_MANAGE')
  @Post(':clienteId/deudas/:deudaId/anular')
  @HttpCode(200)
  async voidPriorDebt(
    @Param('clienteId') customerId: string,
    @Param('deudaId') debtId: string,
    @Body() dto: VoidPriorDebtDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.accounts.voidPriorDebt(
      await this.companyIdOf(user),
      customerId,
      debtId,
      dto,
      user.id,
    );
  }
}
