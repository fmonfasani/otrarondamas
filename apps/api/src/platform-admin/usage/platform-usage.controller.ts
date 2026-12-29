import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { CanonicalPermission } from '../../authorization/canonical-permission.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { PlatformAdminGuard } from '../platform-admin.guard';
import { PlatformUsageService } from './platform-usage.service';

/**
 * PLAN-PLT-USO-002 — the use of Wapsell by módulo, función and subfunción. Read-only and
 * aggregates only (OR-B4-038, OR-B4-040, BR-PLT-003). `dias` is 7, 30 or 90.
 */
@Controller('platform-admin')
@UseGuards(PlatformAdminGuard)
export class PlatformUsageController {
  constructor(
    private readonly usage: PlatformUsageService,
    private readonly prisma: PrismaService,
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
  async businessProfile(
    @Param('id') id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Query('dias') dias?: string,
  ) {
    const profile = await this.usage.businessProfile(id, Number(dias) || 30);
    await this.prisma.auditLog.create({
      data: {
        businessId: id,
        usuarioId: user.id,
        accion: 'PLATFORM_VIEW',
        entidadAfectada: 'Empresa',
        entidadId: id,
      },
    });
    return profile;
  }
}
