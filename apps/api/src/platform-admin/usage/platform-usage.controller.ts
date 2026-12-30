import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { CanonicalPermission } from '../../authorization/canonical-permission.decorator';
import { PlatformAdminGuard } from '../platform-admin.guard';
import { PlatformFlowsService } from './platform-flows.service';
import { PlatformUsageService } from './platform-usage.service';
import { UsageGuideService } from './usage-guide.service';

/** Which guide to prepare, and from which of the administrator's mailboxes (optional). */
class PrepareGuideDto {
  @IsString()
  @MaxLength(80)
  funcion!: string;

  @IsOptional()
  @IsUUID()
  buzonId?: string;
}

/**
 * PLAN-PLT-USO-002 — the use of Wapsell by módulo, función and subfunción. Read-only and
 * aggregates only (OR-B4-038, OR-B4-040, BR-PLT-003). `dias` is 7, 30 or 90.
 */
@Controller('platform-admin')
@UseGuards(PlatformAdminGuard)
export class PlatformUsageController {
  constructor(
    private readonly usage: PlatformUsageService,
    private readonly flows: PlatformFlowsService,
    private readonly guides: UsageGuideService,
  ) {}

  /** The whole tree, optionally for one plan. */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('usage')
  tree(@Query('dias') dias?: string, @Query('plan') plan?: string) {
    return this.usage.tree(Number(dias) || 30, plan || undefined);
  }

  /** Businesses × módulos. */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('usage/negocios')
  matrix(@Query('dias') dias?: string) {
    return this.usage.matrix(Number(dias) || 30);
  }

  /** How far the Businesses' cases go in sales, orders, cash and purchases. */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('usage/flujos')
  flowsReport(@Query('dias') dias?: string) {
    return this.flows.flows(Number(dias) || 30);
  }

  /** One node (`nivel` modulo | funcion | subfuncion): who uses it, its parts, its trend. */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('usage/detalle')
  detail(
    @Query('nivel') nivel: string,
    @Query('clave') clave: string,
    @Query('dias') dias?: string,
  ) {
    return this.usage.detail(nivel ?? '', clave ?? '', Number(dias) || 30);
  }

  /**
   * The usage profile of one Business. Like its detail, looking at one Business is written to
   * that Business's own audit log (`PLATFORM_VIEW`, OR-B4-038).
   */
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('businesses/:id/usage')
  businessProfile(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query('dias') dias?: string,
  ) {
    return this.usage.businessProfile(id, Number(dias) || 30, user.id);
  }

  /**
   * PLAN-PLT-USO-002 fase 5 (D-PLT-USO-01 B): prepares the fixed guide of a función the Business
   * did not use, for its Owner, as a draft in the administrator's mailbox. Sends nothing.
   */
  @CanonicalPermission('PLATFORM_MAIL')
  @Post('businesses/:id/usage/guia')
  prepareGuide(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: PrepareGuideDto,
  ) {
    return this.guides.prepare(user.id, id, body.funcion, body.buzonId);
  }
}
