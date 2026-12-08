import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { CanonicalPermission } from '../../authorization/canonical-permission.decorator';
import { PlatformAdminGuard } from '../platform-admin.guard';
import { PlanningService } from './planning.service';

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 5 — read-only planning views over the stored data. Same
 * guard and read permission as the rest of Gestión de Desarrollo.
 */
@Controller('platform-admin/desarrollo/planificacion')
@UseGuards(PlatformAdminGuard)
export class PlanningController {
  constructor(private readonly planning: PlanningService) {}

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('gantt')
  gantt(@Query('cerrados') cerrados?: string) {
    return this.planning.gantt({ incluirCerrados: cerrados === '1' });
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('calendario')
  calendario(@Query('mes') mes = '') {
    return this.planning.calendario(mes);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('timeline')
  timeline(@Query('entidad') entidad?: string) {
    return this.planning.timeline(entidad || undefined);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('carga')
  carga() {
    return this.planning.carga();
  }
}
