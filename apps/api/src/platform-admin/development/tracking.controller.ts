import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../../auth/decorators/current-user.decorator';
import type { AuthenticatedUser } from '../../auth/auth.types';
import { CanonicalPermission } from '../../authorization/canonical-permission.decorator';
import { PlatformAdminGuard } from '../platform-admin.guard';
import {
  CreateDevDecisionDto,
  CreateDevDependenciaDto,
  CreateDevRiesgoDto,
  ENTIDADES,
  MoveDevDecisionDto,
  UpdateDevDecisionDto,
  UpdateDevRiesgoDto,
  type TipoEntidad,
} from './tracking.dto';
import { TrackingService } from './tracking.service';

const uuid = () => new ParseUUIDPipe();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GESTION-DESARROLLO-SPEC v0.1, corte 3 — decisions, risks and blockers, dependencies and the
 * dashboard. Same guard and permissions as the rest of Gestión de Desarrollo.
 */
@Controller('platform-admin/desarrollo')
@UseGuards(PlatformAdminGuard)
export class TrackingController {
  constructor(private readonly tracking: TrackingService) {}

  private actor(user: AuthenticatedUser) {
    return { id: user.id, nombre: user.nombre ?? user.email ?? 'Wapsell' };
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('tablero')
  dashboard() {
    return this.tracking.dashboard();
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('seguimiento')
  forElement(@Query('tipo') tipo?: string, @Query('id') id?: string) {
    if (!ENTIDADES.includes(tipo as TipoEntidad) || !id || !UUID.test(id)) {
      throw new BadRequestException('Indicá el tipo y el id del elemento');
    }
    return this.tracking.forElement({ tipoEntidad: tipo as TipoEntidad, entidadId: id });
  }

  // decisions
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('decisiones')
  listDecisiones(@Query('estado') estado?: string) {
    return this.tracking.listDecisiones(estado || undefined);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('decisiones')
  createDecision(@Body() dto: CreateDevDecisionDto, @CurrentUser() user: AuthenticatedUser) {
    return this.tracking.createDecision(dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Patch('decisiones/:id')
  updateDecision(
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateDevDecisionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tracking.updateDecision(id, dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('decisiones/:id/estado')
  moveDecision(
    @Param('id', uuid()) id: string,
    @Body() dto: MoveDevDecisionDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tracking.moveDecision(id, dto, this.actor(user));
  }

  // risks and blockers
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('riesgos')
  listRiesgos(@Query('estado') estado?: string, @Query('tipo') tipo?: string) {
    return this.tracking.listRiesgos({ estado: estado || undefined, tipo: tipo || undefined });
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('riesgos')
  createRiesgo(@Body() dto: CreateDevRiesgoDto, @CurrentUser() user: AuthenticatedUser) {
    return this.tracking.createRiesgo(dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Patch('riesgos/:id')
  updateRiesgo(
    @Param('id', uuid()) id: string,
    @Body() dto: UpdateDevRiesgoDto,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.tracking.updateRiesgo(id, dto, this.actor(user));
  }

  // dependencies
  @CanonicalPermission('PLATFORM_BUSINESSES_VIEW')
  @Get('dependencias')
  listDependencias(@Query('estado') estado?: string) {
    return this.tracking.listDependencias(estado || undefined);
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('dependencias')
  createDependencia(@Body() dto: CreateDevDependenciaDto, @CurrentUser() user: AuthenticatedUser) {
    return this.tracking.createDependencia(dto, this.actor(user));
  }

  @CanonicalPermission('PLATFORM_BUSINESSES_MANAGE')
  @Post('dependencias/:id/resolver')
  resolveDependencia(@Param('id', uuid()) id: string, @CurrentUser() user: AuthenticatedUser) {
    return this.tracking.resolveDependencia(id, this.actor(user));
  }
}
