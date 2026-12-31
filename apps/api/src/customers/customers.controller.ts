import {
  BadRequestException,
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import {
  CUSTOMER_LEVEL_FILTERS,
  type CustomerLevelFilter,
  CustomersService,
} from './customers.service';
import { CreateCustomerDto } from './dto/create-customer.dto';
import { UpdateCustomerDto } from './dto/update-customer.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { ApprovedDossierGuard } from '../dossier/guards/approved-dossier.guard';
import { BusinessContextService } from '../business-context/business-context.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  CanonicalPermission,
  CUSTOMER_WRITE,
} from '../authorization/canonical-permission.decorator';
import { hasCanonicalPermission } from '../authorization/canonical-permissions';

/**
 * Phase 1 of the Loyalty roadmap: minimal Cliente CRUD.
 *
 * GET without a staff permission — same criterion as catalog.controller.ts
 * and purchases.controller.ts (listSuppliers): any logged-in seller can
 * search/view a customer to associate them to a sale (Phase 2 of the
 * roadmap), just as they can already search products. Mutations
 * (create/edit customer data) do require clientes.gestionar — a permission
 * that already existed in the seed since the initial scaffolding, with no
 * real use until this module.
 *
 * S-V1-03: BusinessContext enters through THE ENTRY BOUNDARY of this
 * surface. The controller resolves the context of the authenticated actor
 * (User → ACTIVE Membership → businessId) and hands the derived empresaId
 * to CustomersService, which remains the legacy service with
 * `forCompany(empresaId)`.
 *
 * Deliberate behavior change: the four handlers NO LONGER read
 * `user.empresaId` from the JWT. That field still exists (the JWT is not
 * touched in this slice, the debt is accepted during the transition) but
 * for Clientes the effective tenant comes from the actor's Membership. If
 * the token said one company and the Membership another, the Membership
 * wins: it is impossible to change the effective tenant from the caller.
 *
 * It is NOT a second isolation or authorization mechanism: the global
 * guards (JwtAuthGuard + PermissionsGuard) and ApprovedDossierGuard remain
 * the same, and the final tenancy enforcement is still
 * CompanyScopedPrismaService + companyScopeExtension.
 */
@ApiTags('clientes')
@ApiBearerAuth()
@Controller('clientes')
@UseGuards(ApprovedDossierGuard) // RF-17: real business operation, see cash-register.controller.ts
export class CustomersController {
  constructor(
    private readonly customersService: CustomersService,
    private readonly businessContext: BusinessContextService,
  ) {}

  /**
   * Single context → empresaId translation point for this surface. Fails
   * closed (Forbidden/NotFound/Conflict) without a valid ACTIVE Membership,
   * before touching the domain: the error comes from BusinessContextService,
   * not from a comparison here.
   */
  private async contextCompanyId(user: AuthenticatedUser): Promise<string> {
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    return this.businessContext.resolveCompanyId(context.businessId);
  }

  /**
   * Without `pagina`, the whole list (the sale screens read it). With `pagina` (from 1) and
   * optional `porPagina` (1 to 100, 25 by default), one page and the total (SSD-CUS-001 D-CUS-09 A).
   */
  @CanonicalPermission('CUSTOMERS_VIEW')
  @Get()
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query('search') search?: string,
    @Query('pagina') page?: string,
    @Query('porPagina') pageSize?: string,
    @Query('nivel') level?: string,
  ) {
    const companyId = await this.contextCompanyId(user);
    if (page === undefined) return this.customersService.list(companyId, search);
    if (level && !CUSTOMER_LEVEL_FILTERS.includes(level as CustomerLevelFilter)) {
      throw new BadRequestException(`nivel tiene que ser ${CUSTOMER_LEVEL_FILTERS.join(', ')}`);
    }
    return this.customersService.listPage(
      companyId,
      search,
      wholeNumber(page, 1, 100000, 'pagina'),
      pageSize === undefined ? 25 : wholeNumber(pageSize, 1, 100, 'porPagina'),
      (level || undefined) as CustomerLevelFilter | undefined,
    );
  }

  /** The cards of the Clientes screen (SSD-CUS-001 D-CUS-09 A). Declared before `:id`. */
  @CanonicalPermission('CUSTOMERS_VIEW')
  @Get('resumen')
  async summary(@CurrentUser() user: AuthenticatedUser) {
    return this.customersService.summary(await this.contextCompanyId(user));
  }

  /** SPEC-ACC-001 D-ACC-04 A: what the customer owes, from their sales with a balance. */
  @CanonicalPermission('RECEIVABLES_VIEW')
  @Get(':id/deuda')
  async debt(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    // Checked here too, so the rule holds in every authorization mode (OR-B4-027 pattern).
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    if (!context.role || !hasCanonicalPermission(context.role, 'RECEIVABLES_VIEW')) {
      throw new ForbiddenException('Tu rol no ve lo que deben los clientes');
    }
    return this.customersService.debtOf(
      await this.businessContext.resolveCompanyId(context.businessId),
      id,
    );
  }

  @CanonicalPermission('CUSTOMERS_VIEW')
  @Get(':id')
  async get(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.customersService.get(await this.contextCompanyId(user), id);
  }

  /** OR-B4-051: the wholesale mark is a price decision; checked here so it holds in every mode. */
  private async assertCanSetWholesale(user: AuthenticatedUser, dto: { esMayorista?: boolean }) {
    if (dto.esMayorista === undefined) return;
    const context = await this.businessContext.resolveForAuthenticatedUser(user);
    if (!context.role || !hasCanonicalPermission(context.role, 'PRICING_CHANGE')) {
      throw new ForbiddenException('Solo el Owner o un Administrador marcan clientes mayoristas');
    }
  }

  @CanonicalPermission(CUSTOMER_WRITE)
  @Post()
  async create(@Body() dto: CreateCustomerDto, @CurrentUser() user: AuthenticatedUser) {
    await this.assertCanSetWholesale(user, dto);
    return this.customersService.create(await this.contextCompanyId(user), dto, user.id);
  }

  @CanonicalPermission(CUSTOMER_WRITE)
  @Patch(':id')
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateCustomerDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    await this.assertCanSetWholesale(user, dto);
    return this.customersService.update(await this.contextCompanyId(user), id, dto, user.id);
  }
}

/** A whole number between min and max, or a 400 that names the parameter. */
function wholeNumber(raw: string, min: number, max: number, name: string): number {
  const value = Number(raw);
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new BadRequestException(`${name} tiene que ser un número entero entre ${min} y ${max}`);
  }
  return value;
}
