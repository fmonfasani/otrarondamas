import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { BusinessRolesDesignService } from './business-roles-design.service';
import { CreateBusinessRoleDto, UpdateBusinessRoleDto } from './dto/business-role.dto';
import { AnswerPedidoWapsellDto } from '../pedidos-wapsell/dto/pedido-wapsell.dto';
import { ChangeBusinessPlanDto, SetGratificationDto } from './dto/business-plan.dto';
import { PLANES } from '../negocio/planes';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../auth/auth.types';
import { PlatformAdminGuard } from './platform-admin.guard';
import { CanonicalPermission } from '../authorization/canonical-permission.decorator';
import { PlatformAdminService } from './platform-admin.service';
import { PlatformInsightsService } from './platform-insights.service';
import { PlatformUsageService } from './usage/platform-usage.service';
import { WapsellInvoicesService } from '../suscripcion/wapsell-invoices.service';
import { businessCreationStatus } from './business-creation-gate';
import { PerformanceReportService } from '../performance/performance-report.service';
import { rangeOf } from '../performance/performance-math';

/* eslint-disable indent */
/** OR-B4-075: free, or one of the plans with a price (Holding is «a consultar»). */
const COBROS = ['GRATIS', ...PLANES.filter((p) => p.precioMensual !== null).map((p) => p.id)];

/* eslint-disable indent -- known false positive of the base `indent` rule with decorators */
export class CreatePlatformBusinessDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nombre: string;

  @IsString()
  @MinLength(3)
  @MaxLength(40)
  slug: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  ownerNombre: string;

  @IsEmail()
  @MaxLength(200)
  ownerEmail: string;

  /**
   * OR-B4-075 (Owner 2026-12-30): Wapsell leaves the Business free (default) or gives it a plan it
   * pays, card first, like a Business that registers itself.
   */
  @IsOptional()
  @IsIn(COBROS)
  cobro?: (typeof COBROS)[number];
}
/* eslint-enable indent */
/** DSM Stage 3 — values are checked one by one against the registry by the service. */
export class DesignDraftDto {
  @IsObject()
  changes: Record<string, string>;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

/** DSM — what to load into the draft: a version number or a preset id. */
export class DesignLoadDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  version?: number;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  preset?: string;
}

/** DSM Stage 3 (D-19) — the phone code, when the last one is older than 10 minutes. */
export class DesignStepUpDto {
  @IsOptional()
  @Matches(/^\d{6}$/)
  codigo?: string;
}
/* eslint-enable indent */

/**
 * Wapsell platform administration (OR-B4-020, first stage OR-B4-038: read-only, aggregates).
 * Reads need PLATFORM_BUSINESSES_VIEW and creating a Business PLATFORM_BUSINESSES_MANAGE
 * (OR-B4-039); both held only by the emails in
 * PLATFORM_ADMIN_EMAILS (PlatformAdminGuard; empty list = nobody). Never a Business role.
 */
@Controller('platform-admin')
@UseGuards(PlatformAdminGuard)
export class PlatformAdminController {
  constructor(
    private readonly platform: PlatformAdminService,
    private readonly insights: PlatformInsightsService,
    private readonly performance: PerformanceReportService,
    private readonly roles: BusinessRolesDesignService,
    private readonly usage: PlatformUsageService,
    private readonly invoices: WapsellInvoicesService,
  ) {}

  /**
   * Rendimiento (Owner, 2026-11-26) — how the platform answers: now, and the last hour, day,
   * week or month (`rango` 1h | 24h | 7d | 30d). Aggregates only.
   */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('performance')
  getPerformance(@Query('rango') rango?: string) {
    return this.performance.report(rangeOf(rango));
  }

  /** OR-B4-040 — Businesses that need attention, most urgent first. */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('health')
  getHealth() {
    return this.insights.health();
  }

  /** OR-B4-040 — month by month: new and active Businesses, sold, orders, messages. */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('activity')
  getActivity(@Query('months') months?: string) {
    return this.insights.activity(Number(months) || 6);
  }

  /** SSD-RNT-001 — Wapsell's recurring revenue: MRR, ARR, ARPA, churn and NRR by month. */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('revenue')
  getRevenue(@Query('months') months?: string) {
    return this.insights.revenue(Number(months) || 6);
  }

  /** OR-B4-040 — how many Businesses use each part of Wapsell. */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('adoption')
  getAdoption() {
    return this.insights.adoption();
  }

  /** OR-B4-040 — what the Wapsell team did in the platform. */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('audit')
  getAudit(@Query('page') page?: string) {
    return this.insights.audit(Number(page) || 1);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('overview')
  getOverview() {
    return this.platform.overview();
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('businesses')
  listBusinesses(@Query('search') search?: string, @Query('page') page?: string) {
    return this.platform.listBusinesses({ search, page: Number(page) || 1 });
  }

  /** OR-B4-042 — whether creating Businesses is open (closed until MFA, OR-B4-009). */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('businesses/creation-status')
  async getCreationStatus(@CurrentUser() user: AuthenticatedUser) {
    return businessCreationStatus(await this.platform.viewerHasMfa(user.id));
  }

  /** OR-B4-039 — create a Business with its Owner (welcome email with the password link). */
  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('businesses')
  createBusiness(@Body() dto: CreatePlatformBusinessDto, @CurrentUser() user: AuthenticatedUser) {
    return this.platform.createBusiness(dto, user.id);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('businesses/:id')
  async businessDetail(@Param('id') id: string, @CurrentUser() user: AuthenticatedUser) {
    // The detail writes the PLATFORM_VIEW entry; its usage profile (PLAN-PLT-USO-002) rides along.
    const detail = await this.platform.businessDetail(id, user.id);
    const [uso, facturas] = await Promise.all([
      this.usage.businessProfile(id, 30),
      this.invoices.list(id),
    ]);
    return { ...detail, uso, facturas };
  }

  /** D-PLT-03 — the Wapsell plan of a Business (audited in that Business's log). */
  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Patch('businesses/:id/plan')
  changePlan(
    @Param('id') id: string,
    @Body() dto: ChangeBusinessPlanDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.platform.changePlan(id, dto.plan, user.id);
  }

  /** OR-B4-076 — the gratificaciones in force, the ended and about-to-end ones first. */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('gratificaciones')
  listGratifications() {
    return this.platform.listGratifications();
  }

  /** OR-B4-076 — give, renew, change or remove (0 %) a Business's gratificación. */
  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('businesses/:id/gratificacion')
  @HttpCode(200)
  setGratification(
    @Param('id') id: string,
    @Body() dto: SetGratificationDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.platform.setGratification(id, dto, user.id);
  }

  /** DSM-WAPSELL-001 Stage 2 — design tokens: definitions + published/draft values. */
  @CanonicalPermission('PLATFORM_DESIGN_MANAGE')
  @Get('design-system/registry')
  designRegistry() {
    return this.platform.designRegistry();
  }

  /** DSM-WAPSELL-001 Stage 2 — design token version history. */
  @CanonicalPermission('PLATFORM_DESIGN_MANAGE')
  @Get('design-system/versions')
  designVersions() {
    return this.platform.designVersions();
  }

  /** DSM Stage 3 — contrast and distance report for some changes, without saving. */
  @CanonicalPermission('PLATFORM_DESIGN_MANAGE')
  @Post('design-system/draft/validate')
  @HttpCode(200)
  designValidate(@Body() dto: DesignDraftDto) {
    return this.platform.designValidate(dto.changes);
  }

  /** DSM Stage 3 — create or update the single open draft. */
  @CanonicalPermission('PLATFORM_DESIGN_MANAGE')
  @Put('design-system/draft')
  designSaveDraft(@Body() dto: DesignDraftDto, @CurrentUser() user: AuthenticatedUser) {
    return this.platform.designSaveDraft(dto.changes, dto.note, user.id);
  }

  @CanonicalPermission('PLATFORM_DESIGN_MANAGE')
  @Delete('design-system/draft')
  designDiscardDraft(@CurrentUser() user: AuthenticatedUser) {
    return this.platform.designDiscardDraft(user.id);
  }

  /** DSM — load a version or a preset into the draft (never publishes). */
  @CanonicalPermission('PLATFORM_DESIGN_MANAGE')
  @Post('design-system/draft/load')
  @HttpCode(200)
  designLoadDraft(@Body() dto: DesignLoadDto, @CurrentUser() user: AuthenticatedUser) {
    return this.platform.designLoadDraft(dto, user.id);
  }

  /** DSM Stage 3 — publish the draft (blocking checks + recent phone code, D-19). */
  @CanonicalPermission('PLATFORM_DESIGN_MANAGE')
  @Post('design-system/draft/publish')
  @HttpCode(200)
  designPublish(@Body() dto: DesignStepUpDto, @CurrentUser() user: AuthenticatedUser) {
    return this.platform.designPublish(user.id, dto.codigo);
  }

  /** DSM Stage 3 — rollback as a new published version. */
  @CanonicalPermission('PLATFORM_DESIGN_MANAGE')
  @Post('design-system/versions/:number/restore')
  @HttpCode(200)
  designRestore(
    @Param('number', ParseIntPipe) number: number,
    @Body() dto: DesignStepUpDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.platform.designRestore(number, user.id, dto.codigo);
  }

  /** OR-B4-060 C3 — «Pedidos a Wapsell» of every Business (`estado` filters). */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('pedidos')
  listPedidos(@Query('estado') estado?: string) {
    return this.platform.listPedidos(estado || undefined);
  }

  /** OR-B4-060 C3 — move a request on and answer it (closing needs an answer). */
  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Patch('pedidos/:id')
  answerPedido(
    @Param('id') id: string,
    @Body() dto: AnswerPedidoWapsellDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.platform.answerPedido(id, dto.estado, dto.respuesta, {
      id: user.id,
      nombre: user.nombre,
    });
  }

  /** OR-B4-060 C3b — a Business's roles and the permission catalogue, for designing them. */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('businesses/:id/roles')
  businessRoles(@Param('id') id: string) {
    return this.roles.list(id);
  }

  /** OR-B4-060 C3b — a new role for that Business (copied from another or a given set). */
  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('businesses/:id/roles')
  createBusinessRole(
    @Param('id') id: string,
    @Body() dto: CreateBusinessRoleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.roles.create(id, dto, { id: user.id, nombre: user.nombre });
  }

  /** OR-B4-060 C3b — rename a role and replace its permissions (never the Owner's). */
  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Put('businesses/:id/roles/:rolId')
  updateBusinessRole(
    @Param('id') id: string,
    @Param('rolId') rolId: string,
    @Body() dto: UpdateBusinessRoleDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.roles.update(id, rolId, dto, { id: user.id, nombre: user.nombre });
  }

  /** OR-B4-060 C3b — logical removal of a role designed on request. */
  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('businesses/:id/roles/:rolId/baja')
  @HttpCode(200)
  removeBusinessRole(
    @Param('id') id: string,
    @Param('rolId') rolId: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.roles.remove(id, rolId, { id: user.id, nombre: user.nombre });
  }
}
